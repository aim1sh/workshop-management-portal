-- This migration extends the canonical financial schema. Automatic rollback is
-- intentionally blocked to protect both historic and new operational records.
DO $$ BEGIN
  RAISE EXCEPTION 'Combined cashier schema requires a reviewed forward migration; automatic rollback refused';
END $$;
