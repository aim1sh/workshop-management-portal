-- Migration 020: Purchasing, Goods Receipt Notes (GRN), Transfers, Counter Sales, Returns & Adjustments (Phase 2)

-- 1. Upgrade purchase_order_lines and invoices for retail counter sales
ALTER TABLE purchase_order_lines
  ALTER COLUMN qty_ordered TYPE NUMERIC(10,3) USING qty_ordered::numeric(10,3),
  ALTER COLUMN qty_received TYPE NUMERIC(10,3) USING qty_received::numeric(10,3);

ALTER TABLE invoices
  ALTER COLUMN customer_id DROP NOT NULL;

-- 2. Goods Receipt Notes (GRN) table
CREATE TABLE IF NOT EXISTS goods_receipt_notes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  workshop_id         UUID REFERENCES workshops(id) ON DELETE SET NULL,
  grn_number          TEXT NOT NULL,
  purchase_order_id   UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
  supplier_id         UUID NOT NULL REFERENCES suppliers(id),
  location_id         UUID NOT NULL REFERENCES inventory_locations(id),
  delivery_challan    TEXT NOT NULL,
  supplier_invoice    TEXT,
  total_amount        NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes               TEXT,
  received_by         UUID REFERENCES users(id),
  received_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT grn_dealership_number_unique UNIQUE (dealership_id, grn_number),
  -- Prevent duplicate challan posting from the same supplier for the dealership
  CONSTRAINT grn_challan_supplier_unique UNIQUE (dealership_id, delivery_challan, supplier_id)
);

CREATE INDEX IF NOT EXISTS idx_grn_dealership ON goods_receipt_notes(dealership_id, grn_number);
CREATE INDEX IF NOT EXISTS idx_grn_po ON goods_receipt_notes(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_grn_supplier ON goods_receipt_notes(supplier_id);
CREATE INDEX IF NOT EXISTS idx_grn_location ON goods_receipt_notes(location_id);

-- 3. Goods Receipt Lines table
CREATE TABLE IF NOT EXISTS goods_receipt_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id              UUID NOT NULL REFERENCES goods_receipt_notes(id) ON DELETE CASCADE,
  part_id             UUID NOT NULL REFERENCES parts(id),
  po_line_id          UUID REFERENCES purchase_order_lines(id) ON DELETE SET NULL,
  quantity_received   NUMERIC(10,3) NOT NULL CHECK (quantity_received > 0),
  unit_cost           NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
  total_cost          NUMERIC(12,2) NOT NULL CHECK (total_cost >= 0),
  bin_location        TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grn_lines_grn ON goods_receipt_lines(grn_id);
CREATE INDEX IF NOT EXISTS idx_grn_lines_part ON goods_receipt_lines(part_id);

-- 4. Inter-Store Transfers table
CREATE TABLE IF NOT EXISTS stock_transfers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  transfer_number     TEXT NOT NULL,
  from_location_id    UUID NOT NULL REFERENCES inventory_locations(id),
  to_location_id      UUID NOT NULL REFERENCES inventory_locations(id),
  part_id             UUID NOT NULL REFERENCES parts(id),
  quantity            NUMERIC(10,3) NOT NULL CHECK (quantity > 0),
  unit_cost           NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
  transferred_by      UUID REFERENCES users(id),
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stock_transfers_number_unique UNIQUE (dealership_id, transfer_number),
  CONSTRAINT stock_transfers_locations_diff CHECK (from_location_id <> to_location_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_dl ON stock_transfers(dealership_id, transfer_number);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_part ON stock_transfers(part_id);

-- 5. Physical Stock Count Adjustments table
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  adjustment_number   TEXT NOT NULL,
  location_id         UUID NOT NULL REFERENCES inventory_locations(id),
  part_id             UUID NOT NULL REFERENCES parts(id),
  system_qty          NUMERIC(10,3) NOT NULL CHECK (system_qty >= 0),
  counted_qty         NUMERIC(10,3) NOT NULL CHECK (counted_qty >= 0),
  variance            NUMERIC(10,3) NOT NULL,
  unit_cost           NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_variance_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  reason              TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'rejected', 'applied')),
  approval_id         UUID REFERENCES approval_requests(id) ON DELETE SET NULL,
  requested_by        UUID REFERENCES users(id),
  approved_by         UUID REFERENCES users(id),
  decided_at          TIMESTAMPTZ,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stock_adjustments_number_unique UNIQUE (dealership_id, adjustment_number)
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_dl ON stock_adjustments(dealership_id, adjustment_number);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_status ON stock_adjustments(dealership_id, status);

-- 6. Part Returns table (Job return, Supplier return, Customer return)
CREATE TABLE IF NOT EXISTS part_returns (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  return_number       TEXT NOT NULL,
  return_type         TEXT NOT NULL CHECK (return_type IN ('job_return', 'supplier_return', 'customer_return')),
  location_id         UUID NOT NULL REFERENCES inventory_locations(id),
  part_id             UUID NOT NULL REFERENCES parts(id),
  quantity            NUMERIC(10,3) NOT NULL CHECK (quantity > 0),
  unit_cost           NUMERIC(12,2) NOT NULL DEFAULT 0,
  work_order_id       UUID REFERENCES work_orders(id) ON DELETE SET NULL,
  grn_id              UUID REFERENCES goods_receipt_notes(id) ON DELETE SET NULL,
  invoice_id          UUID REFERENCES invoices(id) ON DELETE SET NULL,
  reason              TEXT NOT NULL,
  returned_by         UUID REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT part_returns_number_unique UNIQUE (dealership_id, return_number)
);

CREATE INDEX IF NOT EXISTS idx_part_returns_dl ON part_returns(dealership_id, return_number);
CREATE INDEX IF NOT EXISTS idx_part_returns_type ON part_returns(dealership_id, return_type);

-- 7. Counter Sales tables
CREATE TABLE IF NOT EXISTS counter_sales (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  workshop_id         UUID REFERENCES workshops(id) ON DELETE SET NULL,
  sale_number         TEXT NOT NULL,
  customer_name       TEXT NOT NULL,
  customer_phone      TEXT,
  location_id         UUID NOT NULL REFERENCES inventory_locations(id),
  subtotal            NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount          NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount        NUMERIC(12,2) NOT NULL DEFAULT 0,
  invoice_id          UUID REFERENCES invoices(id) ON DELETE SET NULL,
  sold_by             UUID REFERENCES users(id),
  status              TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'cancelled')),
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT counter_sales_number_unique UNIQUE (dealership_id, sale_number)
);

CREATE INDEX IF NOT EXISTS idx_counter_sales_dl ON counter_sales(dealership_id, sale_number);

CREATE TABLE IF NOT EXISTS counter_sale_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  counter_sale_id     UUID NOT NULL REFERENCES counter_sales(id) ON DELETE CASCADE,
  part_id             UUID NOT NULL REFERENCES parts(id),
  quantity            NUMERIC(10,3) NOT NULL CHECK (quantity > 0),
  unit_price          NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost           NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total          NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_counter_sale_lines ON counter_sale_lines(counter_sale_id);

-- 8. Enhance stock_movements with links to Phase 2 operational entities
ALTER TABLE stock_movements
  ALTER COLUMN workshop_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS stock_movements_type_valid,
  ADD CONSTRAINT stock_movements_type_valid CHECK (
    movement_type IN (
      'receive', 'issue', 'return', 'adjust', 'reserve', 'unreserve',
      'transfer_in', 'transfer_out', 'job_issue', 'counter_sale',
      'job_return', 'supplier_return', 'customer_return',
      'adjustment_gain', 'adjustment_loss'
    )
  );

ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS grn_id UUID REFERENCES goods_receipt_notes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transfer_id UUID REFERENCES stock_transfers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS adjustment_id UUID REFERENCES stock_adjustments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS return_id UUID REFERENCES part_returns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS counter_sale_id UUID REFERENCES counter_sales(id) ON DELETE SET NULL;

-- 9. Seed document sequences for 2026 across existing dealerships (PP-01 Flagship and PP-02 Apex Motors)
INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
SELECT d.id, s.department_code, s.document_type, s.fiscal_year, s.last_number, s.prefix
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'grn', 2026, 0, 'PP-GRN'),
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'transfer', 2026, 0, 'PP-TRF'),
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'issue', 2026, 0, 'PP-ISS'),
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'counter_sale', 2026, 0, 'PP-CS'),
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'adjustment', 2026, 0, 'PP-ADJ'),
  ('00000000-0000-0000-0000-000000000001'::uuid, 'DEP-PRT', 'return', 2026, 0, 'PP-RET'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'grn', 2026, 0, 'AP-GRN'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'transfer', 2026, 0, 'AP-TRF'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'issue', 2026, 0, 'AP-ISS'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'counter_sale', 2026, 0, 'AP-CS'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'adjustment', 2026, 0, 'AP-ADJ'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'DEP-PRT', 'return', 2026, 0, 'AP-RET')
) AS s(dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
JOIN dealerships d ON d.id = s.dealership_id
ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING;
