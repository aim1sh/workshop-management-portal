-- Rollback Migration 018: Expenses and Vendor Payables Subledger

DROP TABLE IF EXISTS vendor_payables CASCADE;

ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_amount_paid_valid;
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_payment_status_valid;
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_status_valid;

DROP INDEX IF EXISTS idx_expenses_journal;
DROP INDEX IF EXISTS idx_expenses_vendor;
DROP INDEX IF EXISTS idx_expenses_dealership;

ALTER TABLE expenses
  DROP COLUMN IF EXISTS amount_paid,
  DROP COLUMN IF EXISTS payment_status,
  DROP COLUMN IF EXISTS account_id,
  DROP COLUMN IF EXISTS journal_entry_id,
  DROP COLUMN IF EXISTS approval_id,
  DROP COLUMN IF EXISTS vendor_id,
  DROP COLUMN IF EXISTS department_code,
  DROP COLUMN IF EXISTS dealership_id;

ALTER TABLE expenses ADD CONSTRAINT expenses_status_valid
  CHECK (status IN ('recorded', 'approved', 'rejected'));

