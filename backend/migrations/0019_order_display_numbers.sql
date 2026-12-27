-- New marketplace requests only; never rewrite existing order identifiers.
-- Eleven digits: YYMMDD (IST creation date) and five daily sequence digits.
CREATE TABLE IF NOT EXISTS commerce_order_numbers(
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 day TEXT NOT NULL CHECK(length(day)=8 AND day NOT GLOB '*[^0-9]*'),
 sequence INTEGER NOT NULL CHECK(sequence BETWEEN 1 AND 99999),
 UNIQUE(day,sequence)
);
CREATE VIEW IF NOT EXISTS commerce_order_display_numbers AS
 SELECT order_id,substr(day,3)||printf('%05d',sequence) order_number FROM commerce_order_numbers;
CREATE TRIGGER IF NOT EXISTS commerce_allocate_order_number AFTER INSERT ON commerce_order_requests
BEGIN
 INSERT INTO commerce_order_numbers(order_id,day,sequence)
 SELECT NEW.order_id,local_day,COALESCE((SELECT MAX(sequence) FROM commerce_order_numbers WHERE day=local_day),0)+1
 FROM (SELECT strftime('%Y%m%d',created_at,'+330 minutes') local_day FROM orders WHERE id=NEW.order_id);
END;
CREATE TRIGGER IF NOT EXISTS commerce_order_number_immutable_update BEFORE UPDATE ON commerce_order_numbers
BEGIN SELECT RAISE(ABORT,'ORDER_NUMBER_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS commerce_order_number_immutable_delete BEFORE DELETE ON commerce_order_numbers
BEGIN SELECT RAISE(ABORT,'ORDER_NUMBER_IMMUTABLE'); END;
