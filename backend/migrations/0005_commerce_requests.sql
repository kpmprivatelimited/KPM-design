-- Order requests only: no payment, shipping or automatic confirmation.
CREATE TABLE IF NOT EXISTS commerce_staff_sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 role TEXT NOT NULL CHECK(role IN ('admin','partner')), mfa_verified_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS commerce_order_requests (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 customer_id TEXT NOT NULL REFERENCES users(id),
 request_key TEXT NOT NULL, request_fingerprint TEXT NOT NULL,
 UNIQUE(customer_id,request_key)
);
CREATE TABLE IF NOT EXISTS commerce_inventory_changes (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id),
 variant_id TEXT NOT NULL REFERENCES product_variants(id),
 old_quantity INTEGER NOT NULL CHECK(old_quantity>=0),
 new_quantity INTEGER NOT NULL CHECK(new_quantity>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_commerce_item_partner ON order_items(partner_id,order_id);
CREATE INDEX IF NOT EXISTS idx_commerce_staff_expiry ON commerce_staff_sessions(expires_at);
-- A single D1 batch inserts the request and items. Any invalid line aborts the whole batch.
CREATE TRIGGER IF NOT EXISTS commerce_reserve_stock BEFORE INSERT ON order_items
WHEN EXISTS (SELECT 1 FROM commerce_order_requests WHERE order_id=NEW.order_id)
BEGIN
 SELECT CASE WHEN NEW.quantity NOT BETWEEN 1 AND 100 OR NOT EXISTS(
  SELECT 1 FROM product_variants v JOIN products p ON p.id=v.product_id
  JOIN inventory i ON i.variant_id=v.id
  LEFT JOIN categories c ON c.id=p.category_id
  LEFT JOIN partner_profiles pp ON pp.id=p.partner_id
  WHERE v.id=NEW.variant_id AND v.is_active=1 AND p.status='published'
    AND (p.category_id IS NULL OR c.is_active=1)
    AND v.currency='INR' AND v.price_minor BETWEEN 0 AND 1000000000
    AND v.price_minor=NEW.unit_price_minor AND NEW.partner_id IS p.partner_id
    AND ((p.ownership_type='kpm' AND p.partner_id IS NULL)
      OR (p.ownership_type='partner' AND pp.approval_status='approved'))
    AND i.quantity>=NEW.quantity
 ) THEN RAISE(ABORT,'COMMERCE_STOCK_OR_PRODUCT_UNAVAILABLE') END;
 UPDATE inventory SET quantity=quantity-NEW.quantity,updated_at=CURRENT_TIMESTAMP WHERE variant_id=NEW.variant_id;
 UPDATE orders SET total_minor=total_minor+NEW.quantity*NEW.unit_price_minor WHERE id=NEW.order_id;
END;
CREATE TRIGGER IF NOT EXISTS commerce_release_stock AFTER UPDATE OF status ON orders
WHEN OLD.status IN ('requested','accepted') AND NEW.status IN ('rejected','cancelled')
 AND EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=NEW.id)
BEGIN
 UPDATE inventory SET quantity=quantity+(SELECT SUM(quantity) FROM order_items WHERE order_id=NEW.id AND variant_id=inventory.variant_id),
 updated_at=CURRENT_TIMESTAMP WHERE variant_id IN (SELECT variant_id FROM order_items WHERE order_id=NEW.id);
END;
-- All manual inventory edits use an optimistic check and record a change atomically.
CREATE TRIGGER IF NOT EXISTS commerce_inventory_adjust AFTER INSERT ON commerce_inventory_changes
BEGIN
 INSERT OR IGNORE INTO inventory(variant_id,quantity) VALUES(NEW.variant_id,0);
 SELECT CASE WHEN (SELECT quantity FROM inventory WHERE variant_id=NEW.variant_id)<>NEW.old_quantity
 THEN RAISE(ABORT,'COMMERCE_INVENTORY_CONFLICT') END;
 UPDATE inventory SET quantity=NEW.new_quantity,updated_at=CURRENT_TIMESTAMP WHERE variant_id=NEW.variant_id;
END;
CREATE TRIGGER IF NOT EXISTS commerce_limit_open_requests BEFORE INSERT ON commerce_order_requests
BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM commerce_order_requests r JOIN orders o ON o.id=r.order_id WHERE r.customer_id=NEW.customer_id AND o.status IN ('requested','accepted'))>=3
 THEN RAISE(ABORT,'COMMERCE_ORDER_LIMIT') END;
END;
CREATE TABLE IF NOT EXISTS commerce_order_reviews (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), actor_id TEXT NOT NULL REFERENCES users(id),
 from_status TEXT NOT NULL, to_status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER IF NOT EXISTS commerce_apply_review AFTER INSERT ON commerce_order_reviews
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND status=NEW.from_status)
 THEN RAISE(ABORT,'COMMERCE_REVIEW_CONFLICT') END;
 UPDATE orders SET status=NEW.to_status WHERE id=NEW.order_id;
END;
