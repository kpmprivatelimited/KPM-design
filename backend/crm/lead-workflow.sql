-- Additive on the dedicated KPM CRM D1 database only; no existing rows changed.
CREATE TABLE IF NOT EXISTS crm_lead_activities(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 lead_id TEXT NOT NULL,
 actor TEXT NOT NULL,
 kind TEXT NOT NULL,
 summary TEXT NOT NULL,
 followup TEXT,
 created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS crm_lead_activities_lead ON crm_lead_activities(lead_id,seq DESC);
CREATE TABLE IF NOT EXISTS crm_lead_conversions(
 lead_id TEXT PRIMARY KEY,
 operation_id TEXT UNIQUE NOT NULL,
 contact_id TEXT NOT NULL,
 company_id TEXT,
 deal_id TEXT,
 actor TEXT NOT NULL,
 created TEXT NOT NULL
);
