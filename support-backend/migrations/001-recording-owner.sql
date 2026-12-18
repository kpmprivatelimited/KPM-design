CREATE TABLE IF NOT EXISTS support_recording_owners (
  call_id TEXT PRIMARY KEY
    REFERENCES support_calls(id),
  user_id TEXT NOT NULL
    REFERENCES support_users(id),
  created_at TEXT NOT NULL
    DEFAULT CURRENT_TIMESTAMP
);
