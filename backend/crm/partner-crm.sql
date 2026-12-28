-- Dedicated CRM D1 only. Additive, no link or backfill from global CRM/marketplace records.
CREATE TABLE IF NOT EXISTS crm_partner_access(
 partner_id TEXT PRIMARY KEY, username TEXT NOT NULL, label TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','enabled','revoked')), revision INTEGER NOT NULL,
 requested TEXT NOT NULL, updated TEXT NOT NULL, reviewed_by TEXT
);
CREATE TABLE IF NOT EXISTS crm_partner_records(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, partner_id TEXT NOT NULL,
 module TEXT NOT NULL CHECK(module IN ('leads','customers','deals')),
 values_json TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS crm_partner_records_scope ON crm_partner_records(partner_id,module,seq DESC);
CREATE TABLE IF NOT EXISTS crm_partner_activities(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, partner_id TEXT NOT NULL, lead_id TEXT NOT NULL,
 kind TEXT NOT NULL, summary TEXT NOT NULL, followup TEXT, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS crm_partner_activities_scope ON crm_partner_activities(partner_id,lead_id,seq DESC);
CREATE TABLE IF NOT EXISTS crm_partner_conversions(
 partner_id TEXT NOT NULL, lead_id TEXT NOT NULL, operation_id TEXT UNIQUE NOT NULL,
 customer_id TEXT NOT NULL, deal_id TEXT, created TEXT NOT NULL,
 PRIMARY KEY(partner_id,lead_id)
);
