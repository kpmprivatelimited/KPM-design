-- Rolling 24-hour cap for Brevo OTP sends, independent of short-lived OTP rows.
CREATE TABLE IF NOT EXISTS auth_email_quota (
 id TEXT PRIMARY KEY,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_email_quota_time ON auth_email_quota(created_at);
