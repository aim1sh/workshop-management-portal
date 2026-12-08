-- Migration 017: Expenses and Invoices Enhancements
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_status_valid;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS vendor TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS account_name TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS department_code TEXT DEFAULT 'DEP-ACC';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS receipt_attachment TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS reversal_of_id UUID REFERENCES expenses(id);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE expenses ADD CONSTRAINT expenses_status_valid CHECK (
  status IN ('pending_approval', 'approved', 'paid', 'partially_paid', 'rejected', 'voided', 'recorded')
);

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS void_reason TEXT;

