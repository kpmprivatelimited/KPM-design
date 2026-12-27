-- Allocate a stable invoice draft reference on first actual delivery.
-- Indian financial year (April to March, IST); no historical issuance/backfill.
CREATE TABLE IF NOT EXISTS order_invoice_numbers (
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 fiscal_year INTEGER NOT NULL,
 sequence INTEGER NOT NULL CHECK(sequence>0 AND sequence<=999999),
 assigned_date TEXT NOT NULL,
 UNIQUE(fiscal_year,sequence)
);
CREATE TRIGGER IF NOT EXISTS assign_order_invoice_number AFTER UPDATE OF status ON orders
WHEN OLD.status='shipped' AND NEW.status='delivered'
 AND EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=NEW.id)
 AND NOT EXISTS(SELECT 1 FROM order_invoice_numbers WHERE order_id=NEW.id)
BEGIN
 INSERT INTO order_invoice_numbers(order_id,fiscal_year,sequence,assigned_date)
 SELECT NEW.id,fy,COALESCE((SELECT MAX(sequence) FROM order_invoice_numbers WHERE fiscal_year=fy),0)+1,local_date
 FROM (SELECT CAST(strftime('%Y','now','+330 minutes','-3 months') AS INTEGER) fy,date('now','+330 minutes') local_date);
END;
CREATE TRIGGER IF NOT EXISTS order_invoice_number_immutable_update BEFORE UPDATE ON order_invoice_numbers
BEGIN SELECT RAISE(ABORT,'ORDER_INVOICE_NUMBER_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS order_invoice_number_immutable_delete BEFORE DELETE ON order_invoice_numbers
BEGIN SELECT RAISE(ABORT,'ORDER_INVOICE_NUMBER_IMMUTABLE'); END;
