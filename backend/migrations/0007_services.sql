-- Additive staging migration: payment claims, moderated offers/reviews, private support.
-- No payment provider is activated by this migration.
CREATE TABLE IF NOT EXISTS payment_claims(
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 customer_id TEXT NOT NULL REFERENCES users(id), reference TEXT NOT NULL UNIQUE,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0), status TEXT NOT NULL CHECK(status IN('pending','verified','rejected')),
 verified_by TEXT REFERENCES users(id), note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_claim_decisions(
 id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES payment_claims(id), admin_id TEXT NOT NULL REFERENCES users(id),
 decision TEXT NOT NULL CHECK(decision IN('verified','rejected')), note TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS payment_claim_decide AFTER INSERT ON payment_claim_decisions BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payment_claims c JOIN orders o ON o.id=c.order_id WHERE c.id=NEW.claim_id AND c.status='pending' AND o.status='accepted' AND o.total_minor=c.amount_minor) THEN RAISE(ABORT,'PAYMENT_CONFLICT') END;
 UPDATE payment_claims SET status=NEW.decision,verified_by=NEW.admin_id,note=NEW.note,updated_at=NEW.created_at WHERE id=NEW.claim_id;
 INSERT INTO payments(id,order_id,provider,provider_reference,amount_minor,status,verified_at)
 SELECT NEW.id,order_id,'manual_upi',reference,amount_minor,'verified',CURRENT_TIMESTAMP FROM payment_claims WHERE id=NEW.claim_id AND NEW.decision='verified';
END;
-- Do not release paid or unresolved claimed stock through the ordinary cancellation route.
CREATE TRIGGER IF NOT EXISTS prevent_paid_cancellation BEFORE UPDATE OF status ON orders
WHEN NEW.status IN('cancelled','rejected') AND EXISTS(SELECT 1 FROM payment_claims c WHERE c.order_id=OLD.id AND c.status IN('pending','verified'))
BEGIN SELECT RAISE(ABORT,'PAYMENT_REVIEW_REQUIRED'); END;
CREATE TABLE IF NOT EXISTS offer_details(
 offer_id TEXT PRIMARY KEY REFERENCES offers(id), product_id TEXT NOT NULL REFERENCES products(id),
 discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 90), created_by TEXT NOT NULL REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS service_moderation(
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN('offer','review')),
 target_id TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN('approved','rejected')), created_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS service_moderate AFTER INSERT ON service_moderation BEGIN
 UPDATE offers SET status=NEW.decision WHERE id=NEW.target_id AND NEW.kind='offer' AND status='pending_review';
 UPDATE reviews SET moderation_status=NEW.decision WHERE id=NEW.target_id AND NEW.kind='review' AND moderation_status='pending';
END;
CREATE INDEX IF NOT EXISTS offer_product ON offer_details(product_id);
CREATE INDEX IF NOT EXISTS review_item ON reviews(order_item_id,customer_id);
CREATE TABLE IF NOT EXISTS support_threads(
 id TEXT PRIMARY KEY, customer_id TEXT NOT NULL UNIQUE REFERENCES users(id), created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS support_messages(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, thread_id TEXT NOT NULL REFERENCES support_threads(id),
 sender_id TEXT NOT NULL REFERENCES users(id), sender_role TEXT NOT NULL CHECK(sender_role IN('customer','admin')),
 text TEXT NOT NULL, attachment_name TEXT, attachment_type TEXT, attachment_base64 TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS support_message_thread ON support_messages(thread_id,seq);
CREATE INDEX IF NOT EXISTS support_attachment_quota ON support_messages(sender_id,created_at) WHERE attachment_base64 IS NOT NULL;
CREATE TABLE IF NOT EXISTS support_calls(
 id TEXT PRIMARY KEY,thread_id TEXT NOT NULL REFERENCES support_threads(id), caller_id TEXT NOT NULL REFERENCES users(id),
 caller_role TEXT NOT NULL CHECK(caller_role IN('admin','customer')), admin_id TEXT REFERENCES users(id),
 status TEXT NOT NULL CHECK(status IN('ringing','accepted','ended','declined','expired')), created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS support_call_single ON support_calls(thread_id) WHERE status IN('ringing','accepted');
CREATE TABLE IF NOT EXISTS support_signals(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,call_id TEXT NOT NULL REFERENCES support_calls(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN('offer','answer','ice')),payload TEXT NOT NULL,created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS support_signal_call ON support_signals(call_id,seq);
CREATE TABLE IF NOT EXISTS service_rate(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS service_rate_actor ON service_rate(user_id,created_at);
-- Apply the highest currently approved product discount, without stacking.
-- Base price is still checked by the original stock-reservation trigger.
CREATE VIEW IF NOT EXISTS active_offers AS
 SELECT o.id,o.title,o.partner_id,o.starts_at,o.ends_at,d.product_id,d.discount_percent
 FROM offers o JOIN offer_details d ON d.offer_id=o.id JOIN products p ON p.id=d.product_id
 LEFT JOIN partner_profiles pp ON pp.id=p.partner_id
 WHERE o.status='approved' AND p.status='published' AND o.partner_id IS p.partner_id
 AND (p.ownership_type='kpm' OR pp.approval_status='approved')
 AND datetime(o.starts_at)<=CURRENT_TIMESTAMP AND datetime(o.ends_at)>CURRENT_TIMESTAMP;
CREATE TRIGGER IF NOT EXISTS apply_approved_offer AFTER INSERT ON order_items
WHEN EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=NEW.order_id)
BEGIN
 UPDATE order_items SET unit_price_minor=NEW.unit_price_minor-CAST(NEW.unit_price_minor*COALESCE(
  (SELECT MAX(a.discount_percent) FROM active_offers a JOIN product_variants v ON v.product_id=a.product_id WHERE v.id=NEW.variant_id),0)/100 AS INTEGER)
 WHERE id=NEW.id;
 UPDATE orders SET total_minor=total_minor-(NEW.unit_price_minor-(SELECT unit_price_minor FROM order_items WHERE id=NEW.id))*NEW.quantity WHERE id=NEW.order_id;
END;
