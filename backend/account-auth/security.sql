CREATE TABLE IF NOT EXISTS account_verified_email (
 user_id TEXT PRIMARY KEY REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 email TEXT NOT NULL, verified_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS account_factor_requests (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 target_id TEXT NOT NULL REFERENCES account_credentials(user_id) ON DELETE CASCADE,
 actor_version INTEGER NOT NULL, target_version INTEGER NOT NULL,
 session_hash TEXT NOT NULL, action TEXT NOT NULL, cipher TEXT, mac TEXT NOT NULL,
 expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0
);

-- A missing row preserves permissions for previously provisioned admins.
CREATE TABLE IF NOT EXISTS admin_module_access (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 rights TEXT NOT NULL CHECK(json_valid(rights))
);
