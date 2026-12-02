-- Rollback Migration 019: Cashier Shift Sessions, Multi-Instrument Receipts, Payouts & Bank Registers

DROP TRIGGER IF EXISTS trg_cashier_receipts_immutable ON cashier_receipts;
DROP FUNCTION IF EXISTS prevent_cashier_receipt_tampering();

DROP TABLE IF EXISTS idempotency_records CASCADE;
DROP TABLE IF EXISTS cashier_reversals CASCADE;
DROP TABLE IF EXISTS cashier_receipts CASCADE;
DROP TABLE IF EXISTS cashier_payouts CASCADE;
DROP TABLE IF EXISTS cashier_sessions CASCADE;
DROP TABLE IF EXISTS bank_transactions CASCADE;
DROP TABLE IF EXISTS bank_accounts CASCADE;

DELETE FROM document_sequences WHERE document_type IN ('cashier_session', 'cashier_payout');

