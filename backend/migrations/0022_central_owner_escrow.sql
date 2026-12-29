-- New isolated ephemeral tables only; no business/account rows changed.
CREATE TABLE IF NOT EXISTS central_owner_used_state (
 state_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS central_owner_native_code (
 code_hash TEXT PRIMARY KEY, state_hash TEXT UNIQUE NOT NULL,
 nonce_hash TEXT NOT NULL, challenge TEXT NOT NULL,
 product TEXT NOT NULL CHECK(product IN ('commerce','crm')),
 subject TEXT NOT NULL, native_session_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS central_owner_native_code_expiry ON central_owner_native_code(expires_at);
CREATE INDEX IF NOT EXISTS central_owner_used_state_expiry ON central_owner_used_state(expires_at);
