-- No rates or sample records are provisioned. Existing orders remain unchanged.
CREATE TABLE IF NOT EXISTS portal_discounts (
 id TEXT PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
 percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 99), actor TEXT NOT NULL
);
CREATE VIEW IF NOT EXISTS portal_prices AS
 SELECT v.id, v.price_minor AS original,
 v.price_minor - MIN(MAX(0,v.price_minor-1), (v.price_minor*COALESCE(d.percent,0)+50)/100) AS net
 FROM product_variants v LEFT JOIN portal_discounts d ON d.id=v.id;
CREATE TABLE IF NOT EXISTS portal_rates (
 id TEXT PRIMARY KEY, fee INTEGER NOT NULL CHECK(fee BETWEEN 0 AND 10000000), actor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portal_order_fees (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), fee INTEGER NOT NULL CHECK(fee>=0)
);
CREATE TABLE IF NOT EXISTS portal_commission_rules (
 id TEXT PRIMARY KEY REFERENCES partner_profiles(id), percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100), actor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portal_line_prices (
 item_id TEXT PRIMARY KEY REFERENCES order_items(id), original INTEGER NOT NULL,
 net INTEGER NOT NULL CHECK(net>0), commission_percent INTEGER
);
CREATE TABLE IF NOT EXISTS portal_partner_images (
 id TEXT PRIMARY KEY REFERENCES partner_documents(id) ON DELETE CASCADE, jpeg TEXT NOT NULL
);
