CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,phone TEXT UNIQUE,password_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','closed')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE roles(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT NOT NULL UNIQUE CHECK(code IN ('customer','partner','admin','support')));
CREATE TABLE user_roles(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,role_id INTEGER NOT NULL REFERENCES roles(id),PRIMARY KEY(user_id,role_id));
CREATE TABLE partner_profiles(id TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE REFERENCES users(id),legal_name TEXT NOT NULL,display_name TEXT NOT NULL,business_type TEXT,tax_id_encrypted TEXT,address_json TEXT,approval_status TEXT NOT NULL DEFAULT 'submitted' CHECK(approval_status IN ('draft','submitted','under_review','approved','rejected','suspended')),reviewed_by TEXT REFERENCES users(id),reviewed_at TEXT,review_note TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_user_id TEXT REFERENCES users(id),action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id TEXT,metadata_json TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE auth_sessions (
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE TABLE auth_email_quota (
 id TEXT PRIMARY KEY,
 created_at INTEGER NOT NULL
);
CREATE TABLE commerce_staff_sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 role TEXT NOT NULL CHECK(role IN ('admin','partner')), mfa_verified_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE TABLE staff_credentials (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 invite_hash TEXT UNIQUE, invite_expires_at INTEGER,
 seed_cipher TEXT, last_step INTEGER NOT NULL DEFAULT -1
);
CREATE TABLE account_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE account_challenges (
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
CREATE TABLE account_rate (
  id TEXT PRIMARY KEY,
  identity_key TEXT NOT NULL,
  ip_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE account_email_tfa (
 user_id TEXT PRIMARY KEY REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
);
CREATE TABLE account_tfa_changes (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL, version INTEGER NOT NULL, enabled INTEGER NOT NULL, otp_mac TEXT NOT NULL,
 expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE account_super_admin (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT
);