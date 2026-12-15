-- Privileged accounts are provisioned by operators, never self-registered.
CREATE TABLE IF NOT EXISTS staff_credentials (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 invite_hash TEXT UNIQUE, invite_expires_at INTEGER,
 seed_cipher TEXT, last_step INTEGER NOT NULL DEFAULT -1
);
CREATE TABLE IF NOT EXISTS staff_challenges (
 id TEXT PRIMARY KEY, channel TEXT NOT NULL CHECK(channel='email'), destination TEXT NOT NULL,
 identity_key TEXT NOT NULL, ip_key TEXT NOT NULL, otp_mac TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 status TEXT NOT NULL CHECK(status IN ('pending','sent','failed','consumed'))
);
CREATE INDEX IF NOT EXISTS idx_staff_challenge_identity ON staff_challenges(identity_key,created_at);
CREATE INDEX IF NOT EXISTS idx_staff_challenge_ip ON staff_challenges(ip_key,created_at);
