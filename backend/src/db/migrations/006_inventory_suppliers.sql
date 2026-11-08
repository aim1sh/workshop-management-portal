-- Migration 006: Inventory, suppliers, purchase orders

CREATE TABLE suppliers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  contact_name TEXT,
  phone        TEXT,
  email        TEXT,
  category     TEXT,
  address      TEXT,
  status       TEXT NOT NULL DEFAULT 'active',
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT suppliers_status_valid CHECK (status IN ('active','inactive'))
);

CREATE INDEX idx_suppliers_workshop ON suppliers (workshop_id);

CREATE TABLE parts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id      UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  supplier_id      UUID REFERENCES suppliers(id),
  name             TEXT NOT NULL,
  sku              TEXT,
  description      TEXT,
  unit             TEXT NOT NULL DEFAULT 'piece',
  unit_cost        NUMERIC(12,2) NOT NULL DEFAULT 0,
  selling_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
  qty_on_hand      INT NOT NULL DEFAULT 0,
  qty_reserved     INT NOT NULL DEFAULT 0,
  reorder_at       INT NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'active',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT parts_sku_workshop UNIQUE (workshop_id, sku),
  CONSTRAINT parts_qty_nonneg CHECK (qty_on_hand >= 0 AND qty_reserved >= 0),
  CONSTRAINT parts_prices_nonneg CHECK (unit_cost >= 0 AND selling_price >= 0),
  CONSTRAINT parts_status_valid CHECK (status IN ('active','discontinued'))
);

CREATE INDEX idx_parts_workshop ON parts (workshop_id);

-- Add FK from estimate_line_items to parts
ALTER TABLE estimate_line_items
  ADD CONSTRAINT estimate_lines_part_fk
  FOREIGN KEY (part_id) REFERENCES parts(id);

-- Stock movements (append-only ledger)
CREATE TABLE stock_movements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  part_id         UUID NOT NULL REFERENCES parts(id),
  work_order_id   UUID REFERENCES work_orders(id),
  purchase_order_id UUID,  -- FK added below
  movement_type   TEXT NOT NULL,
  quantity        INT NOT NULL,
  unit_cost       NUMERIC(12,2),
  reference       TEXT,
  notes           TEXT,
  idempotency_key TEXT,
  recorded_by     UUID REFERENCES users(id),
  moved_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stock_movements_type_valid CHECK (
    movement_type IN ('receive','issue','return','adjust','reserve','unreserve')
  ),
  CONSTRAINT stock_movements_idempotency UNIQUE (workshop_id, idempotency_key)
);

CREATE INDEX idx_stock_movements_part ON stock_movements (part_id, moved_at DESC);
CREATE INDEX idx_stock_movements_workshop ON stock_movements (workshop_id, moved_at DESC);

-- Purchase orders
CREATE TABLE purchase_orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  supplier_id     UUID NOT NULL REFERENCES suppliers(id),
  reference       TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'draft',
  order_date      DATE,
  expected_date   DATE,
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes           TEXT,
  submitted_at    TIMESTAMPTZ,
  received_at     TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT purchase_orders_status_valid CHECK (
    status IN ('draft','submitted','partially_received','received','cancelled')
  ),
  CONSTRAINT purchase_orders_reference_workshop UNIQUE (workshop_id, reference)
);

CREATE INDEX idx_purchase_orders_workshop ON purchase_orders (workshop_id);
CREATE INDEX idx_purchase_orders_supplier ON purchase_orders (supplier_id);

CREATE TABLE purchase_order_lines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  part_id           UUID NOT NULL REFERENCES parts(id),
  qty_ordered       INT NOT NULL,
  qty_received      INT NOT NULL DEFAULT 0,
  unit_cost         NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total        NUMERIC(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT po_lines_qty_pos CHECK (qty_ordered > 0),
  CONSTRAINT po_lines_received_nonneg CHECK (qty_received >= 0)
);

CREATE INDEX idx_po_lines ON purchase_order_lines (purchase_order_id);

-- Add FK from stock_movements to purchase_orders
ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_po_fk
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id);
