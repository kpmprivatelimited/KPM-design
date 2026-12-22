-- Optional hosted manual UPI. No bank credentials or customer addresses are stored here.
CREATE TABLE IF NOT EXISTS portal_youpi_sessions (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 payment_id TEXT NOT NULL UNIQUE,
 amount INTEGER NOT NULL CHECK(amount>0),
 delivery_id TEXT UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
