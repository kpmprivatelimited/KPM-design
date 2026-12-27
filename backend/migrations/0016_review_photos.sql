CREATE TABLE IF NOT EXISTS review_photos (
 review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 2),
 jpeg TEXT NOT NULL CHECK(length(jpeg) BETWEEN 4 AND 320000),
 PRIMARY KEY(review_id,position)
);
CREATE INDEX IF NOT EXISTS reviews_visibility_item ON reviews(moderation_status,order_item_id);
