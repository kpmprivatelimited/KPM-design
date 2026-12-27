CREATE TABLE IF NOT EXISTS kpm_category_images(
 category_id TEXT PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
 revision TEXT NOT NULL,
 jpeg TEXT NOT NULL CHECK(length(jpeg) BETWEEN 4 AND 320000)
);
