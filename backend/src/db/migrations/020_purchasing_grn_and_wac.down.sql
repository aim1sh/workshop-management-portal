-- Rollback Migration 020

DELETE FROM document_sequences
WHERE document_type IN ('grn', 'transfer', 'issue', 'counter_sale', 'adjustment', 'return')
  AND department_code = 'DEP-PRT';

ALTER TABLE stock_movements
  ALTER COLUMN workshop_id SET NOT NULL,
  DROP COLUMN IF EXISTS counter_sale_id,
  DROP COLUMN IF EXISTS return_id,
  DROP COLUMN IF EXISTS adjustment_id,
  DROP COLUMN IF EXISTS transfer_id,
  DROP COLUMN IF EXISTS grn_id;

DROP TABLE IF EXISTS counter_sale_lines CASCADE;
DROP TABLE IF EXISTS counter_sales CASCADE;
DROP TABLE IF EXISTS part_returns CASCADE;
DROP TABLE IF EXISTS stock_adjustments CASCADE;
DROP TABLE IF EXISTS stock_transfers CASCADE;
DROP TABLE IF EXISTS goods_receipt_lines CASCADE;
DROP TABLE IF EXISTS goods_receipt_notes CASCADE;

ALTER TABLE purchase_order_lines
  ALTER COLUMN qty_ordered TYPE INT USING qty_ordered::integer,
  ALTER COLUMN qty_received TYPE INT USING qty_received::integer;

ALTER TABLE invoices
  ALTER COLUMN customer_id SET NOT NULL;
