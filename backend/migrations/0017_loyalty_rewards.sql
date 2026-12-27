-- Automatic rewards are separate from existing staff adjustments.
-- Every two completed orders earn five points. Return requests retain their
-- milestone until a return is confirmed; cancelled/rejected/returned do not count.
CREATE TABLE IF NOT EXISTS loyalty_order_earnings (
 customer_id TEXT PRIMARY KEY REFERENCES users(id),
 earned_points INTEGER NOT NULL CHECK(earned_points>=0)
);
CREATE TABLE IF NOT EXISTS loyalty_redemptions (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 customer_id TEXT NOT NULL REFERENCES users(id),
 points INTEGER NOT NULL CHECK(points=20),
 discount_minor INTEGER NOT NULL CHECK(discount_minor=2000),
 released INTEGER NOT NULL DEFAULT 0 CHECK(released IN (0,1))
);
CREATE TRIGGER IF NOT EXISTS loyalty_initial_award AFTER INSERT ON loyalty_order_earnings
WHEN NEW.earned_points>0 BEGIN
 INSERT INTO loyalty_transactions(id,customer_id,points_delta,reason,reference_id)
 VALUES(lower(hex(randomblob(16))),NEW.customer_id,NEW.earned_points,'Delivered order milestone','automatic-milestone');
 INSERT INTO loyalty_accounts(customer_id,points_balance) VALUES(NEW.customer_id,NEW.earned_points)
 ON CONFLICT(customer_id) DO UPDATE SET points_balance=points_balance+excluded.points_balance;
END;
CREATE TRIGGER IF NOT EXISTS loyalty_adjust_milestone AFTER UPDATE OF earned_points ON loyalty_order_earnings
WHEN NEW.earned_points<>OLD.earned_points BEGIN
 INSERT INTO loyalty_transactions(id,customer_id,points_delta,reason,reference_id)
 VALUES(lower(hex(randomblob(16))),NEW.customer_id,NEW.earned_points-OLD.earned_points,
 CASE WHEN NEW.earned_points>OLD.earned_points THEN 'Delivered order milestone' ELSE 'Returned or cancelled order milestone reversal' END,'automatic-milestone');
 -- A reversal after redemption can create a points debt. New earnings offset
 -- that debt; it never permits another coupon until the balance reaches 20.
 INSERT INTO loyalty_accounts(customer_id,points_balance) VALUES(NEW.customer_id,NEW.earned_points-OLD.earned_points)
 ON CONFLICT(customer_id) DO UPDATE SET points_balance=points_balance+excluded.points_balance;
END;
CREATE TRIGGER IF NOT EXISTS loyalty_recalculate_orders AFTER UPDATE OF status ON orders
WHEN NEW.status<>OLD.status AND (
 OLD.status IN ('delivered','return_requested') OR NEW.status IN ('delivered','return_requested')
) AND EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=NEW.id) BEGIN
 INSERT INTO loyalty_order_earnings(customer_id,earned_points)
 SELECT NEW.customer_id,5*(COUNT(*)/2) FROM orders o
 JOIN commerce_order_requests r ON r.order_id=o.id
 WHERE o.customer_id=NEW.customer_id AND o.status IN ('delivered','return_requested')
 ON CONFLICT(customer_id) DO UPDATE SET earned_points=excluded.earned_points;
END;
-- Reserve the coupon together with the order and its server-calculated amount.
-- The write transaction serializes concurrent checkouts; rejected inserts roll
-- back stock, order, payment amount and coupon as a unit.
CREATE TRIGGER IF NOT EXISTS loyalty_validate_redemption BEFORE INSERT ON loyalty_redemptions BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id
 WHERE o.id=NEW.order_id AND o.customer_id=NEW.customer_id AND o.status='requested'
 AND o.total_minor>NEW.discount_minor AND o.currency='INR'
 AND (SELECT SUM(quantity*unit_price_minor) FROM order_items WHERE order_id=o.id)>=NEW.discount_minor)
 OR COALESCE((SELECT points_balance FROM loyalty_accounts WHERE customer_id=NEW.customer_id),0)<NEW.points
 THEN RAISE(ABORT,'LOYALTY_COUPON_UNAVAILABLE') END;
END;
CREATE TRIGGER IF NOT EXISTS loyalty_redeem_points AFTER INSERT ON loyalty_redemptions BEGIN
 UPDATE loyalty_accounts SET points_balance=points_balance-NEW.points WHERE customer_id=NEW.customer_id;
 INSERT INTO loyalty_transactions(id,customer_id,points_delta,reason,reference_id)
 VALUES(lower(hex(randomblob(16))),NEW.customer_id,-NEW.points,'KPM Rewards coupon redeemed',NEW.order_id);
 UPDATE orders SET total_minor=total_minor-NEW.discount_minor WHERE id=NEW.order_id;
END;
CREATE TRIGGER IF NOT EXISTS loyalty_restore_coupon AFTER UPDATE OF released ON loyalty_redemptions
WHEN OLD.released=0 AND NEW.released=1 BEGIN
 UPDATE loyalty_accounts SET points_balance=points_balance+NEW.points WHERE customer_id=NEW.customer_id;
 INSERT INTO loyalty_transactions(id,customer_id,points_delta,reason,reference_id)
 VALUES(lower(hex(randomblob(16))),NEW.customer_id,NEW.points,'KPM Rewards coupon restored',NEW.order_id);
END;
CREATE TRIGGER IF NOT EXISTS loyalty_release_cancelled_coupon AFTER UPDATE OF status ON orders
WHEN NEW.status IN ('cancelled','rejected','returned','refunded') AND NEW.status<>OLD.status BEGIN
 UPDATE loyalty_redemptions SET released=1 WHERE order_id=NEW.id AND released=0;
END;
-- Include real historical commerce orders once; preserve all manual balances.
INSERT INTO loyalty_order_earnings(customer_id,earned_points)
 SELECT o.customer_id,5*(COUNT(*)/2) FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id
 WHERE o.status IN ('delivered','return_requested') GROUP BY o.customer_id
 ON CONFLICT(customer_id) DO NOTHING;
