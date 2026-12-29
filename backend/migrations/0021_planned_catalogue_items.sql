-- Separate discovery-only catalogue. Never inserts or references an orderable variant.
CREATE TABLE IF NOT EXISTS planned_catalogue_items (
 id TEXT PRIMARY KEY CHECK(id GLOB 'planned-*'),
 category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=2000),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','listed','hidden')),
 jpeg TEXT CHECK(jpeg IS NULL OR length(jpeg)<=320000),
 revision TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(category_id,name COLLATE NOCASE)
);
CREATE INDEX IF NOT EXISTS idx_planned_listing ON planned_catalogue_items(status,category_id,name);
