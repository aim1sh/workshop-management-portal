-- Migration 005: Estimates, invoices, payments

CREATE TABLE estimates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  work_order_id   UUID NOT NULL REFERENCES work_orders(id),
  customer_id     UUID NOT NULL REFERENCES customers(id),
  reference       TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'draft',
  version_number  INT NOT NULL DEFAULT 1,
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes           TEXT,
  sent_at         TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT estimates_status_valid CHECK (
    status IN ('draft','sent','awaiting_approval','approved','partially_approved','declined','expired')
  ),
  CONSTRAINT estimates_amounts_nonneg CHECK (
    subtotal >= 0 AND tax_amount >= 0 AND discount_amount >= 0 AND total >= 0
  ),
  CONSTRAINT estimates_reference_workshop UNIQUE (workshop_id, reference)
);

CREATE INDEX idx_estimates_workshop ON estimates (workshop_id);
CREATE INDEX idx_estimates_work_order ON estimates (work_order_id);

CREATE TABLE estimate_line_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id  UUID NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  service_id   UUID REFERENCES services(id),
  part_id      UUID,  -- FK added in migration 006
  item_type    TEXT NOT NULL DEFAULT 'labor',
  description  TEXT NOT NULL,
  quantity     NUMERIC(10,3) NOT NULL DEFAULT 1,
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total   NUMERIC(12,2) NOT NULL DEFAULT 0,
  sort_order   INT NOT NULL DEFAULT 0,
  CONSTRAINT estimate_lines_type_valid CHECK (item_type IN ('labor','part','other')),
  CONSTRAINT estimate_lines_qty_pos CHECK (quantity > 0),
  CONSTRAINT estimate_lines_price_nonneg CHECK (unit_price >= 0),
  CONSTRAINT estimate_lines_discount_range CHECK (discount_pct >= 0 AND discount_pct <= 100)
);

CREATE INDEX idx_estimate_lines ON estimate_line_items (estimate_id);

-- Customer authorizations on estimates
CREATE TABLE estimate_authorizations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id  UUID NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  decision     TEXT NOT NULL,
  authorized_by TEXT,
  method       TEXT NOT NULL DEFAULT 'in_person',
  notes        TEXT,
  authorized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by  UUID REFERENCES users(id),
  CONSTRAINT estimate_auth_decision_valid CHECK (decision IN ('approved','declined','partial'))
);

CREATE INDEX idx_estimate_auth ON estimate_authorizations (estimate_id);

-- Invoices
CREATE TABLE invoices (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  work_order_id   UUID REFERENCES work_orders(id),
  customer_id     UUID NOT NULL REFERENCES customers(id),
  estimate_id     UUID REFERENCES estimates(id),
  reference       TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'draft',
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount_paid     NUMERIC(12,2) NOT NULL DEFAULT 0,
  issued_at       TIMESTAMPTZ,
  due_at          TIMESTAMPTZ,
  voided_at       TIMESTAMPTZ,
  notes           TEXT,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT invoices_status_valid CHECK (
    status IN ('draft','issued','voided')
  ),
  CONSTRAINT invoices_amounts_nonneg CHECK (
    subtotal >= 0 AND tax_amount >= 0 AND discount_amount >= 0 AND total >= 0 AND amount_paid >= 0
  ),
  CONSTRAINT invoices_reference_workshop UNIQUE (workshop_id, reference)
);

CREATE INDEX idx_invoices_workshop ON invoices (workshop_id);
CREATE INDEX idx_invoices_customer ON invoices (customer_id);
CREATE INDEX idx_invoices_status ON invoices (workshop_id, status);

CREATE TABLE invoice_line_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id   UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  item_type    TEXT NOT NULL DEFAULT 'labor',
  description  TEXT NOT NULL,
  quantity     NUMERIC(10,3) NOT NULL DEFAULT 1,
  unit_price   NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total   NUMERIC(12,2) NOT NULL DEFAULT 0,
  sort_order   INT NOT NULL DEFAULT 0,
  CONSTRAINT invoice_lines_type_valid CHECK (item_type IN ('labor','part','other')),
  CONSTRAINT invoice_lines_qty_pos CHECK (quantity > 0),
  CONSTRAINT invoice_lines_price_nonneg CHECK (unit_price >= 0)
);

CREATE INDEX idx_invoice_lines ON invoice_line_items (invoice_id);

-- Payments (append-only payment events)
CREATE TABLE payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  invoice_id      UUID NOT NULL REFERENCES invoices(id),
  amount          NUMERIC(12,2) NOT NULL,
  payment_method  TEXT NOT NULL DEFAULT 'cash',
  reference_num   TEXT,
  notes           TEXT,
  idempotency_key TEXT,
  recorded_by     UUID REFERENCES users(id),
  paid_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payments_amount_positive CHECK (amount > 0),
  CONSTRAINT payments_method_valid CHECK (
    payment_method IN ('cash','card','bank_transfer','cheque','other')
  ),
  CONSTRAINT payments_idempotency_unique UNIQUE (workshop_id, idempotency_key)
);

CREATE INDEX idx_payments_invoice ON payments (invoice_id);
CREATE INDEX idx_payments_workshop ON payments (workshop_id, paid_at DESC);
