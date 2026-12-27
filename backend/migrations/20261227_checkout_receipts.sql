CREATE TABLE IF NOT EXISTS checkout_receipts(
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 reference TEXT NOT NULL,
 jpeg BLOB NOT NULL CHECK(length(jpeg) BETWEEN 4 AND 524288)
);
