-- Isolated, passwordless customer authentication. No privileged role grants.
CREATE TABLE IF NOT EXISTS auth_challenges (
 id TEXT PRIMARY KEY,
 channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
 destination TEXT NOT NULL,
 identity_key TEXT NOT NULL,
 ip_key TEXT NOT NULL,
 otp_mac TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 status TEXT NOT NULL CHECK(status IN ('pending','sent','failed','consumed'))
);
CREATE INDEX IF NOT EXISTS idx_auth_challenge_identity ON auth_challenges(identity_key,created_at);
CREATE INDEX IF NOT EXISTS idx_auth_challenge_ip ON auth_challenges(ip_key,created_at);
CREATE TABLE IF NOT EXISTS auth_sessions (
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_session_user ON auth_sessions(user_id,expires_at);
