CREATE TABLE IF NOT EXISTS kpm_product_photos(
 product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 5),
 jpeg TEXT NOT NULL, PRIMARY KEY(product_id,position)
);
