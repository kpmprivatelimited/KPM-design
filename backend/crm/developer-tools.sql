-- CRM only: additive migration, no existing data or permissions changed.
CREATE TABLE IF NOT EXISTS crm_custom_functions(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, module TEXT NOT NULL, revision INTEGER NOT NULL,
 definition TEXT NOT NULL, actor TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL,
 archived INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_custom_functions_active ON crm_custom_functions(module,name COLLATE NOCASE) WHERE archived=0;
CREATE TABLE IF NOT EXISTS crm_function_runs(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, function_id TEXT NOT NULL, module TEXT NOT NULL,
 record_id TEXT NOT NULL, actor TEXT NOT NULL, changes INTEGER NOT NULL, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS crm_function_runs_lookup ON crm_function_runs(function_id,seq DESC);
CREATE TABLE IF NOT EXISTS crm_api_credentials(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, module TEXT NOT NULL, method TEXT NOT NULL CHECK(method='POST'),
 fields TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, actor TEXT NOT NULL, created TEXT NOT NULL,
 expires INTEGER NOT NULL, revoked TEXT, last_used TEXT,
 minute_window INTEGER NOT NULL DEFAULT -1, minute_count INTEGER NOT NULL DEFAULT 0,
 day_window INTEGER NOT NULL DEFAULT -1, day_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS crm_api_receipts(
 credential_id TEXT NOT NULL, idempotency_hash TEXT NOT NULL, request_hash TEXT NOT NULL,
 record_id TEXT NOT NULL, PRIMARY KEY(credential_id,idempotency_hash)
);
