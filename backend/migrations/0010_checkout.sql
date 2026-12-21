-- Keep existing combined fees and manual UPI orders intact.
CREATE TABLE IF NOT EXISTS portal_rate_parts (
 pin TEXT PRIMARY KEY REFERENCES portal_rates(id) ON DELETE CASCADE,
 packing INTEGER NOT NULL CHECK(packing BETWEEN 0 AND 10000000),
 courier INTEGER NOT NULL CHECK(courier BETWEEN 0 AND 10000000)
);
CREATE TABLE IF NOT EXISTS portal_checkout_config (
 id INTEGER PRIMARY KEY CHECK(id=1), cod INTEGER NOT NULL CHECK(cod IN (0,1)),
 bank TEXT, version INTEGER NOT NULL CHECK(version>0), actor TEXT NOT NULL REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS portal_order_options (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 method TEXT NOT NULL CHECK(method IN ('upi','cod','bank')),
 packing INTEGER, courier INTEGER, bank TEXT,
 CHECK(method!='bank' OR bank IS NOT NULL)
);
