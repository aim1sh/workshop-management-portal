-- Migration 018: Expenses and Vendor Payables Subledger (Phase 1 WP-2)

-- 1. Update expenses table to support multi-tenant dealership scoping, tiered approvals,
-- double-entry journal linkage, and accrual liability tracking.

ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_status_valid;

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS department_code VARCHAR(32) NOT NULL DEFAULT 'DEP-ACC',
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES suppliers(id),
  ADD COLUMN IF NOT EXISTS approval_id UUID REFERENCES approval_requests(id),
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID REFERENCES journal_entries(id),
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES chart_of_accounts(id),
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0.00;

-- Backfill dealership_id from workshops
UPDATE expenses e
SET dealership_id = w.dealership_id
FROM workshops w
WHERE e.workshop_id = w.id AND e.dealership_id IS NULL;

-- Default fallback if any remains
UPDATE expenses
SET dealership_id = '00000000-0000-0000-0000-000000000001'
WHERE dealership_id IS NULL;

ALTER TABLE expenses ALTER COLUMN dealership_id SET NOT NULL;

ALTER TABLE expenses ADD CONSTRAINT expenses_status_valid
  CHECK (status IN ('recorded', 'pending_approval', 'approved', 'rejected', 'partially_paid', 'paid', 'voided'));

ALTER TABLE expenses ADD CONSTRAINT expenses_payment_status_valid
  CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid'));

ALTER TABLE expenses ADD CONSTRAINT expenses_amount_paid_valid
  CHECK (amount_paid >= 0.00 AND amount_paid <= amount);

CREATE INDEX IF NOT EXISTS idx_expenses_dealership ON expenses(dealership_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_vendor ON expenses(dealership_id, vendor_id);
CREATE INDEX IF NOT EXISTS idx_expenses_journal ON expenses(journal_entry_id);

-- 2. Create vendor_payables subledger table
CREATE TABLE IF NOT EXISTS vendor_payables (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  vendor_id       UUID NOT NULL REFERENCES suppliers(id),
  expense_id      UUID REFERENCES expenses(id) ON DELETE CASCADE,
  bill_number     VARCHAR(100),
  bill_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date        DATE,
  total_amount    NUMERIC(12,2) NOT NULL CHECK (total_amount > 0.00),
  amount_paid     NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0.00),
  status          VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'paid')),
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vendor_payables_amounts CHECK (amount_paid <= total_amount)
);

CREATE INDEX IF NOT EXISTS idx_vendor_payables_vendor ON vendor_payables(dealership_id, vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_vendor_payables_expense ON vendor_payables(expense_id);

-- 3. Register 'suppliers' view and export permissions for accounts_manager and director
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'suppliers', TRUE, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE
FROM roles WHERE code IN ('accounts_manager', 'director')
ON CONFLICT (role_id, resource) DO UPDATE SET can_view = TRUE, can_export = TRUE;


