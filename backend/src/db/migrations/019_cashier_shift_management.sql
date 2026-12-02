-- Migration 019: Cashier Shift Sessions, Multi-Instrument Receipts, Payouts & Bank Registers (Phase 1 WP-3, 4, 5)

-- 1. Bank Accounts Table
CREATE TABLE IF NOT EXISTS bank_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  bank_name       VARCHAR(100) NOT NULL,
  account_title   VARCHAR(100) NOT NULL,
  account_number  VARCHAR(50) NOT NULL,
  iban            VARCHAR(50),
  gl_account_id   UUID NOT NULL REFERENCES chart_of_accounts(id),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_bank_accounts_dealership_num UNIQUE (dealership_id, account_number)
);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_dealership ON bank_accounts(dealership_id);

-- 2. Bank Transactions Table
CREATE TABLE IF NOT EXISTS bank_transactions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id         UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  bank_account_id       UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  transaction_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  instrument_type       VARCHAR(32) NOT NULL,
  instrument_reference  VARCHAR(100),
  source_type           VARCHAR(32),
  source_id             UUID,
  debit_amount          NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  credit_amount         NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  reconciled            BOOLEAN NOT NULL DEFAULT FALSE,
  reconciled_at         TIMESTAMPTZ,
  reconciled_by         UUID REFERENCES users(id),
  journal_entry_id      UUID REFERENCES journal_entries(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bank_tx_account ON bank_transactions(bank_account_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_bank_tx_reconciled ON bank_transactions(dealership_id, reconciled);

-- 3. Cashier Sessions Table
CREATE TABLE IF NOT EXISTS cashier_sessions (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id               UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  session_number              VARCHAR(32) NOT NULL,
  cashier_id                  UUID NOT NULL REFERENCES users(id),
  terminal_id                 VARCHAR(32) NOT NULL DEFAULT 'TERM-01',
  opened_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at                   TIMESTAMPTZ,
  opening_cash                NUMERIC(12,2) NOT NULL CHECK (opening_cash >= 0.00),
  expected_cash               NUMERIC(12,2) DEFAULT 0.00,
  actual_cash                 NUMERIC(12,2),
  discrepancy                 NUMERIC(12,2),
  discrepancy_reason          TEXT,
  denomination_breakdown      JSONB,
  status                      VARCHAR(32) NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending_approval','closed')),
  reconciled_by               UUID REFERENCES users(id),
  reconciled_at               TIMESTAMPTZ,
  variance_journal_entry_id   UUID REFERENCES journal_entries(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cashier_sessions_number UNIQUE (dealership_id, session_number)
);

CREATE INDEX IF NOT EXISTS idx_cashier_sessions_dealership ON cashier_sessions(dealership_id, opened_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_active_cashier_shift ON cashier_sessions (cashier_id) WHERE status = 'open';

-- 4. Cashier Payouts Table
CREATE TABLE IF NOT EXISTS cashier_payouts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id         UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  session_id            UUID NOT NULL REFERENCES cashier_sessions(id) ON DELETE CASCADE,
  payout_number         VARCHAR(32) NOT NULL,
  payout_type           VARCHAR(32) NOT NULL CHECK (payout_type IN ('expense_settlement','cash_refund','safe_drop')),
  reference_type        VARCHAR(32),
  reference_id          UUID,
  amount                NUMERIC(12,2) NOT NULL CHECK (amount > 0.00),
  recipient_name        VARCHAR(100) NOT NULL,
  approval_request_id   UUID REFERENCES approval_requests(id),
  journal_entry_id      UUID NOT NULL REFERENCES journal_entries(id),
  created_by            UUID NOT NULL REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cashier_payouts_number UNIQUE (dealership_id, payout_number)
);

CREATE INDEX IF NOT EXISTS idx_cashier_payouts_session ON cashier_payouts(session_id);

-- 5. Cashier Receipts Table
CREATE TABLE IF NOT EXISTS cashier_receipts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id         UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  session_id            UUID NOT NULL REFERENCES cashier_sessions(id) ON DELETE CASCADE,
  receipt_number        VARCHAR(32) NOT NULL,
  receipt_date          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payer_id              UUID REFERENCES customers(id),
  customer_name         VARCHAR(100),
  department_code       VARCHAR(32) NOT NULL DEFAULT 'DEP-ACC',
  source_type           VARCHAR(32) NOT NULL CHECK (source_type IN ('mechanical_invoice','bnp_invoice','parts_counter','sales_booking_deposit','general_advance')),
  source_id             UUID,
  amount                NUMERIC(12,2) NOT NULL CHECK (amount > 0.00),
  payment_method        VARCHAR(32) NOT NULL CHECK (payment_method IN ('cash','pay_order','bank_draft','ibft','card')),
  instrument_reference  VARCHAR(100),
  bank_account_id       UUID REFERENCES bank_accounts(id),
  bank_name             VARCHAR(100),
  bank_branch           VARCHAR(100),
  notes                 TEXT,
  status                VARCHAR(20) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','reversed')),
  created_by            UUID NOT NULL REFERENCES users(id),
  journal_entry_id      UUID NOT NULL REFERENCES journal_entries(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cashier_receipts_number UNIQUE (dealership_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_cashier_receipts_session ON cashier_receipts(session_id);
CREATE INDEX IF NOT EXISTS idx_cashier_receipts_source ON cashier_receipts(dealership_id, source_type, source_id);

-- 6. Cashier Reversals Table
CREATE TABLE IF NOT EXISTS cashier_reversals (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id               UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  receipt_id                  UUID NOT NULL REFERENCES cashier_receipts(id) ON DELETE CASCADE,
  reversal_type               VARCHAR(32) NOT NULL CHECK (reversal_type IN ('cash_refund','bank_reversal','deposit_return','misallocated_invoice')),
  payout_id                   UUID REFERENCES cashier_payouts(id),
  reason                      TEXT NOT NULL,
  status                      VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by                UUID NOT NULL REFERENCES users(id),
  approval_request_id         UUID REFERENCES approval_requests(id),
  approved_by                 UUID REFERENCES users(id),
  reversed_at                 TIMESTAMPTZ,
  reversing_journal_entry_id  UUID REFERENCES journal_entries(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cashier_reversals_receipt UNIQUE (receipt_id)
);

CREATE INDEX IF NOT EXISTS idx_cashier_reversals_dealership ON cashier_reversals(dealership_id, status);

-- 7. Idempotency Records Table
CREATE TABLE IF NOT EXISTS idempotency_records (
  key             VARCHAR(255) PRIMARY KEY,
  dealership_id   UUID NOT NULL,
  request_hash    VARCHAR(64) NOT NULL,
  response_code   INT NOT NULL,
  response_body   JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Immutability Trigger for Cashier Receipts
CREATE OR REPLACE FUNCTION prevent_cashier_receipt_tampering()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Financial Compliance Error: Cashier receipts are immutable and cannot be deleted (Receipt: %).', OLD.receipt_number;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.dealership_id <> OLD.dealership_id OR
       NEW.session_id <> OLD.session_id OR
       NEW.receipt_number <> OLD.receipt_number OR
       NEW.amount <> OLD.amount OR
       NEW.payment_method <> OLD.payment_method OR
       NEW.source_type <> OLD.source_type OR
       NEW.source_id <> OLD.source_id OR
       NEW.payer_id <> OLD.payer_id OR
       NEW.created_by <> OLD.created_by OR
       NEW.journal_entry_id <> OLD.journal_entry_id THEN
      RAISE EXCEPTION 'Financial Compliance Error: Critical financial fields of cashier receipt % cannot be modified.', OLD.receipt_number;
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cashier_receipts_immutable ON cashier_receipts;
CREATE TRIGGER trg_cashier_receipts_immutable
BEFORE UPDATE OR DELETE ON cashier_receipts
FOR EACH ROW
EXECUTE FUNCTION prevent_cashier_receipt_tampering();

-- 9. Seed Default Bank Account for Dealerships
INSERT INTO bank_accounts (dealership_id, bank_name, account_title, account_number, iban, gl_account_id, is_active)
SELECT 
  d.id, 
  'Habib Bank Limited (HBL)', 
  'PitPerks Operational Current A/C', 
  '00427901234503', 
  'PK36HABB0000427901234503', 
  coa.id, 
  TRUE
FROM dealerships d
JOIN chart_of_accounts coa ON coa.dealership_id = d.id AND coa.account_code = '1012'
ON CONFLICT (dealership_id, account_number) DO NOTHING;

-- 10. Seed Document Sequences for Cashier
INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
SELECT d.id, 'DEP-ACC', dt.type, 2026, 0, dt.prefix
FROM dealerships d
CROSS JOIN (
  VALUES
    ('cashier_session', 'PP-SESS'),
    ('cashier_payout', 'PP-PAY')
) AS dt(type, prefix)
ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING;

