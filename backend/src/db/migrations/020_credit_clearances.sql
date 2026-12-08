-- Migration 020: Credit Sales & Post-Dated Release Clearance Engine (Phase 1 WP-6)

CREATE TABLE IF NOT EXISTS credit_clearances (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id           UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  customer_id             UUID NOT NULL REFERENCES customers(id),
  work_order_id           UUID NOT NULL REFERENCES work_orders(id),
  invoice_id              UUID NOT NULL REFERENCES invoices(id),
  credit_amount           NUMERIC(12,2) NOT NULL CHECK (credit_amount > 0.00),
  post_dated_cheque_ref   VARCHAR(100),
  cheque_due_date         DATE,
  justification           TEXT NOT NULL,
  status                  VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  authorized_by           UUID REFERENCES users(id),
  authorized_at           TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_clearances_wo ON credit_clearances(dealership_id, work_order_id);
CREATE INDEX IF NOT EXISTS idx_credit_clearances_invoice ON credit_clearances(dealership_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_credit_clearances_status ON credit_clearances(dealership_id, status);

