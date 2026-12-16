-- Additive migration. Existing user IDs, roles, and sessions are preserved.
CREATE TABLE IF NOT EXISTS account_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS account_challenges (
  id TEXT PRIMARY KEY,
  operation TEXT NOT NULL CHECK(operation IN ('signup','login','reset','setup')),
  role TEXT NOT NULL CHECK(role IN ('customer','partner','admin')),
  user_id TEXT,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  full_name TEXT,
  password_hash TEXT,
  credential_version INTEGER,
  otp_mac TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  status TEXT NOT NULL CHECK(status IN ('pending','sent','failed','consumed')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS account_rate (
  id TEXT PRIMARY KEY,
  identity_key TEXT NOT NULL,
  ip_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS account_rate_identity ON account_rate(identity_key,created_at);
CREATE INDEX IF NOT EXISTS account_rate_ip ON account_rate(ip_key,created_at);
CREATE INDEX IF NOT EXISTS account_challenges_expiry ON account_challenges(expires_at);
CREATE TABLE IF NOT EXISTS account_email_tfa (
 user_id TEXT PRIMARY KEY REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
);
CREATE TABLE IF NOT EXISTS account_tfa_changes (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL, version INTEGER NOT NULL, enabled INTEGER NOT NULL, otp_mac TEXT NOT NULL,
 expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS account_tfa_changes_expiry ON account_tfa_changes(expires_at);
CREATE TABLE IF NOT EXISTS admin_invitations (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL
);


-- Exactly one designated owner; preserve the existing account's password and role.
CREATE TABLE IF NOT EXISTS account_super_admin (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT
);
INSERT OR IGNORE INTO account_super_admin(singleton,user_id)
SELECT 1,u.id FROM users u JOIN account_credentials c ON c.user_id=u.id
 JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
WHERE c.username='kpm' COLLATE NOCASE AND u.status='active' AND r.code='admin'
 AND NOT EXISTS(SELECT 1 FROM user_roles z JOIN roles y ON y.id=z.role_id WHERE z.user_id=u.id AND y.code<>'admin');
