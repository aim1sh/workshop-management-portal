-- Exact, individual POS tender settlement against a verified bank statement.
CREATE TABLE pos_bank_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES dealerships(id),
  payment_id UUID NOT NULL UNIQUE REFERENCES payments(id),
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  statement_reference VARCHAR(100) NOT NULL CHECK (length(trim(statement_reference)) > 0),
  settlement_date DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  journal_entry_id UUID NOT NULL UNIQUE REFERENCES journal_entries(id),
  bank_transaction_id UUID NOT NULL UNIQUE REFERENCES bank_transactions(id),
  verified_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX pos_bank_statement_unique ON pos_bank_settlements(bank_account_id, lower(statement_reference));
CREATE TRIGGER pos_bank_settlement_immutable BEFORE UPDATE OR DELETE ON pos_bank_settlements
FOR EACH ROW EXECUTE FUNCTION protect_cashier_posted_record();
