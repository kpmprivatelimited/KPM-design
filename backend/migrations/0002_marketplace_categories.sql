-- KPM marketplace taxonomy: stable category IDs are used by product.category_id.
-- Run this migration once against the preview D1 database before enabling catalogue reads.
ALTER TABLE categories ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

INSERT INTO categories (id, name, parent_id, is_active, sort_order) VALUES
('fashion', 'Fashion & Clothing', NULL, 1, 10),
('electronics', 'Electronics', NULL, 1, 20),
('home-kitchen', 'Home & Kitchen', NULL, 1, 30),
('grocery', 'Grocery & Food', NULL, 1, 40),
('beauty', 'Beauty & Personal Care', NULL, 1, 50),
('furniture', 'Furniture & Home Decor', NULL, 1, 60),
('accessories', 'Accessories', NULL, 1, 70),
('sports', 'Sports & Fitness', NULL, 1, 80),
('baby-kids', 'Baby & Kids', NULL, 1, 90),
('toys', 'Toys & Games', NULL, 1, 100),
('books', 'Books & Stationery', NULL, 1, 110),
('automotive', 'Automotive', NULL, 1, 120),
('hardware', 'Hardware & Electrical', NULL, 1, 130),
('cleaning', 'Home & Cleaning', NULL, 1, 140),
('jewellery', 'Jewellery', NULL, 1, 150),
('wellness', 'Health & Wellness', NULL, 1, 160),
('pets', 'Pet Supplies', NULL, 1, 170),
('garden', 'Garden & Outdoor', NULL, 1, 180),
('gifts', 'Gifts & Festival', NULL, 1, 190),
('naturals', 'KPM Naturals', NULL, 1, 200)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  sort_order = excluded.sort_order;
