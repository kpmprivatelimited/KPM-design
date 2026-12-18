PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS support_users(id TEXT PRIMARY KEY,portal_role TEXT NOT NULL CHECK(portal_role IN('customer','partner','agent','admin','super_admin')),display_name TEXT NOT NULL,email TEXT,phone TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS support_conversations(id TEXT PRIMARY KEY,created_by TEXT NOT NULL REFERENCES support_users(id),portal_role TEXT NOT NULL CHECK(portal_role IN('customer','partner')),subject TEXT NOT NULL DEFAULT 'KPM support enquiry',status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','pending','resolved','closed')),assigned_to TEXT REFERENCES support_users(id),last_message_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_support_conv_status ON support_conversations(status,last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_conv_assignee ON support_conversations(assigned_to,status);
CREATE TABLE IF NOT EXISTS support_participants(conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES support_users(id),participant_role TEXT NOT NULL,joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(conversation_id,user_id));
CREATE TABLE IF NOT EXISTS support_messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES support_users(id),body TEXT NOT NULL DEFAULT '',message_type TEXT NOT NULL DEFAULT 'text' CHECK(message_type IN('text','attachment','system')),attachment_key TEXT,attachment_name TEXT,attachment_type TEXT,attachment_size INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT);
CREATE INDEX IF NOT EXISTS idx_support_messages ON support_messages(conversation_id,created_at);
CREATE TABLE IF NOT EXISTS support_tickets(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL UNIQUE REFERENCES support_conversations(id),created_by TEXT NOT NULL REFERENCES support_users(id),assigned_to TEXT REFERENCES support_users(id),subject TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','in_progress','waiting','resolved','closed')),priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN('low','normal','high','urgent')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS support_calls(id TEXT PRIMARY KEY,conversation_id TEXT REFERENCES support_conversations(id),caller_id TEXT NOT NULL REFERENCES support_users(id),callee_id TEXT REFERENCES support_users(id),call_type TEXT NOT NULL CHECK(call_type IN('voice','video')),status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN('ringing','accepted','missed','declined','ended','failed')),recording_consent_caller INTEGER NOT NULL DEFAULT 0,recording_consent_callee INTEGER NOT NULL DEFAULT 0,recording_status TEXT NOT NULL DEFAULT 'not_requested',started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,ended_at TEXT);
CREATE TABLE IF NOT EXISTS support_call_events(id TEXT PRIMARY KEY,call_id TEXT NOT NULL REFERENCES support_calls(id) ON DELETE CASCADE,actor_id TEXT NOT NULL REFERENCES support_users(id),event_type TEXT NOT NULL,details_json TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS support_notification_outbox(id TEXT PRIMARY KEY,recipient TEXT NOT NULL,channel TEXT NOT NULL CHECK(channel IN('email','in_app')),template TEXT NOT NULL,payload_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,sent_at TEXT);
CREATE TABLE IF NOT EXISTS support_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_by TEXT REFERENCES support_users(id));
INSERT OR IGNORE INTO support_settings(setting_key,setting_value) VALUES('welcome_message','Welcome to KPM Private Limited. How can we assist you today?'),('support_phone',''),('recording_enabled','false'),('auto_assign_enabled','true');
CREATE TABLE IF NOT EXISTS support_audit_log(id TEXT PRIMARY KEY,actor_id TEXT REFERENCES support_users(id),action TEXT NOT NULL,resource_type TEXT NOT NULL,resource_id TEXT NOT NULL,details_json TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS support_access(user_id TEXT PRIMARY KEY REFERENCES support_users(id), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)));
CREATE TABLE IF NOT EXISTS support_reads(user_id TEXT NOT NULL, conversation_id TEXT NOT NULL, last_seq INTEGER NOT NULL, PRIMARY KEY(user_id,conversation_id));

CREATE TABLE IF NOT EXISTS support_files(
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES support_conversations(id),
  actor_id TEXT NOT NULL REFERENCES support_users(id),
  call_id TEXT UNIQUE REFERENCES support_calls(id),
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_file_parts(
  file_id TEXT NOT NULL REFERENCES support_files(id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY(file_id,part)
);

CREATE TABLE IF NOT EXISTS support_recording_access (
  user_id TEXT PRIMARY KEY REFERENCES support_users(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  updated_by TEXT REFERENCES support_users(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_recording_owners (
  call_id TEXT PRIMARY KEY
    REFERENCES support_calls(id),
  user_id TEXT NOT NULL
    REFERENCES support_users(id),
  created_at TEXT NOT NULL
    DEFAULT CURRENT_TIMESTAMP
);
