CREATE TABLE IF NOT EXISTS login_monitor_sessions (
 id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('customer','partner','admin')),
 name TEXT, username TEXT, ip TEXT, country TEXT, region TEXT, city TEXT, agent TEXT,
 started_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 ended_at INTEGER, end_reason TEXT, method TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lm_session_seen ON login_monitor_sessions(seen_at);
CREATE INDEX IF NOT EXISTS lm_session_user ON login_monitor_sessions(user_id);
CREATE TABLE IF NOT EXISTS login_monitor_events (
 id TEXT PRIMARY KEY, user_id TEXT, role TEXT, username TEXT, ip TEXT, country TEXT, region TEXT, city TEXT, agent TEXT,
 event TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lm_event_time ON login_monitor_events(created_at);
CREATE INDEX IF NOT EXISTS lm_event_ip ON login_monitor_events(ip,created_at);
CREATE TABLE IF NOT EXISTS login_monitor_access (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, permissions TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_monitor_blocks (
 ip TEXT PRIMARY KEY, created_at INTEGER NOT NULL, actor_id TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS lm_customer_revoke AFTER UPDATE OF revoked_at ON auth_sessions
WHEN NEW.revoked_at IS NOT NULL BEGIN
 UPDATE login_monitor_sessions SET ended_at=NEW.revoked_at,end_reason=COALESCE(end_reason,'revoked') WHERE token_hash=NEW.token_hash AND ended_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS lm_staff_revoke AFTER UPDATE OF revoked_at ON commerce_staff_sessions
WHEN NEW.revoked_at IS NOT NULL BEGIN
 UPDATE login_monitor_sessions SET ended_at=NEW.revoked_at,end_reason=COALESCE(end_reason,'revoked') WHERE token_hash=NEW.token_hash AND ended_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS lm_customer_delete AFTER DELETE ON auth_sessions BEGIN
 UPDATE login_monitor_sessions SET ended_at=COALESCE(OLD.revoked_at,MIN(OLD.expires_at,unixepoch())),end_reason=CASE WHEN OLD.revoked_at IS NOT NULL THEN 'revoked' ELSE 'expired' END WHERE token_hash=OLD.token_hash AND ended_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS lm_staff_delete AFTER DELETE ON commerce_staff_sessions BEGIN
 UPDATE login_monitor_sessions SET ended_at=COALESCE(OLD.revoked_at,MIN(OLD.expires_at,unixepoch())),end_reason=CASE WHEN OLD.revoked_at IS NOT NULL THEN 'revoked' ELSE 'expired' END WHERE token_hash=OLD.token_hash AND ended_at IS NULL;
END;

-- Browser-generated identifiers are optional and never used to authenticate a user.
CREATE TABLE IF NOT EXISTS login_monitor_session_devices (
 session_id TEXT PRIMARY KEY REFERENCES login_monitor_sessions(id) ON DELETE CASCADE,
 device_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_monitor_event_devices (
 event_id TEXT PRIMARY KEY REFERENCES login_monitor_events(id) ON DELETE CASCADE,
 device_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lm_browser_id ON login_monitor_session_devices(device_id);

-- Browser-reported model and optional user-supplied hostname; no unique identifiers.
CREATE TABLE IF NOT EXISTS login_monitor_session_details (
 session_id TEXT PRIMARY KEY REFERENCES login_monitor_sessions(id) ON DELETE CASCADE,
 device_model TEXT, hostname TEXT
);
CREATE TABLE IF NOT EXISTS login_monitor_event_details (
 event_id TEXT PRIMARY KEY REFERENCES login_monitor_events(id) ON DELETE CASCADE,
 device_model TEXT, hostname TEXT
);
