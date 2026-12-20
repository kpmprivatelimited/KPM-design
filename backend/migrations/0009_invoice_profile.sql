-- One shared set of seller defaults for KPM. No customer or partner records.
CREATE TABLE IF NOT EXISTS portal_invoice_profile (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 version INTEGER NOT NULL CHECK(version>=1),
 details TEXT NOT NULL,
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
