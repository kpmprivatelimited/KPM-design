-- Additive. Existing manual UPI tables and their decision guards stay intact.
CREATE TABLE IF NOT EXISTS portal_addresses (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), details TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS portal_address_owner ON portal_addresses(user_id);
CREATE TABLE IF NOT EXISTS portal_delivery (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), details TEXT NOT NULL
);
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
CREATE TRIGGER IF NOT EXISTS prevent_paid_cancellation BEFORE UPDATE OF status ON orders
WHEN NEW.status IN('cancelled','rejected') AND EXISTS(SELECT 1 FROM payment_claims c WHERE c.order_id=OLD.id AND c.status IN('pending','verified'))
BEGIN SELECT RAISE(ABORT,'PAYMENT_REVIEW_REQUIRED'); END;
CREATE TABLE IF NOT EXISTS portal_campaigns (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), partner_id TEXT REFERENCES partner_profiles(id),
 kind TEXT NOT NULL CHECK(kind IN ('offer','banner')), title TEXT NOT NULL, description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS portal_returns (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), reason TEXT NOT NULL, decision_note TEXT
);
