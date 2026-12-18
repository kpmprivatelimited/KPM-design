CREATE TABLE IF NOT EXISTS support_recording_access (
  user_id TEXT PRIMARY KEY REFERENCES support_users(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  updated_by TEXT REFERENCES support_users(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
