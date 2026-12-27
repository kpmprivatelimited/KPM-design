-- No setting, or zero, means unlimited. Keep stock and request-key controls independent.
CREATE TABLE IF NOT EXISTS checkout_order_limit (
 id INTEGER PRIMARY KEY CHECK(id=1),
 max_open INTEGER NOT NULL CHECK(typeof(max_open)='integer' AND max_open BETWEEN 0 AND 2147483647)
);
DROP TRIGGER IF EXISTS commerce_limit_open_requests;
CREATE TRIGGER commerce_limit_open_requests BEFORE INSERT ON commerce_order_requests
WHEN COALESCE((SELECT max_open FROM checkout_order_limit WHERE id=1),0)>0
BEGIN
 SELECT CASE WHEN (
  SELECT COUNT(*) FROM commerce_order_requests r JOIN orders o ON o.id=r.order_id
  WHERE r.customer_id=NEW.customer_id AND o.status IN ('requested','accepted')
 ) >= (SELECT max_open FROM checkout_order_limit WHERE id=1)
 THEN RAISE(ABORT,'COMMERCE_ORDER_LIMIT') END;
END;
