-- Apply to the dedicated CRM database. Disconnecting keeps records and replay protection.
CREATE TABLE IF NOT EXISTS crm_forms(
 id TEXT PRIMARY KEY, form_id TEXT UNIQUE NOT NULL, name TEXT NOT NULL, module TEXT NOT NULL,
 mapping TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, expires INTEGER, connected TEXT,
 created TEXT NOT NULL, last_import TEXT, imported INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS crm_form_receipts(
 form_id TEXT NOT NULL, response_id TEXT NOT NULL, record_id TEXT NOT NULL,
 PRIMARY KEY(form_id,response_id)
);
