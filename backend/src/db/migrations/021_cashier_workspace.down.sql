-- Refuse to discard cashier operations and financial history.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cashier_sessions) OR EXISTS (SELECT 1 FROM cashier_requests)
    OR EXISTS (SELECT 1 FROM cashier_operations) THEN
    RAISE EXCEPTION 'Cashier sessions exist. Preserve the operational and finance history before rollback.';
  END IF;
END;
$$;
ALTER TABLE work_orders DROP COLUMN IF EXISTS job_reference;
DROP FUNCTION provision_cashier_workshop(UUID);
DROP TRIGGER cashier_payment_immutable ON payments;
ALTER TABLE payments DROP CONSTRAINT payment_receipt_tender_valid,
  DROP COLUMN receipt_id, DROP COLUMN cash_tendered, DROP COLUMN cash_change;
DROP INDEX payment_external_ref_lookup;
DROP TABLE finance_cashier_journal, finance_cashier_accounts, cashier_operations, cashier_effects, cashier_requests,
  cashier_pending_payments, cashier_receipts, cashier_closings, cashier_sessions, cash_registers;
DROP FUNCTION protect_cashier_posted_record();
-- Keep role assignments and grants intact across rollback and reinstallation.
