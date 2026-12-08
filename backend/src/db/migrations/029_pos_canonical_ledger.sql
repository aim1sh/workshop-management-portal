-- POS journal references are operational metadata, not a second GL.
-- Historic team-only entries require reviewed reconciliation before migration.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM finance_cashier_journal) THEN
    RAISE EXCEPTION 'Existing POS journal history requires reconciliation into the canonical ledger before migration 029';
  END IF;
END $$;

INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, department_code)
SELECT d.id, a.code, a.name, 'asset', 'DEP-ACC'
FROM dealerships d
CROSS JOIN (VALUES
  ('1020', 'Bank Transfer Clearing'),
  ('1021', 'Card Settlement Clearing'),
  ('1022', 'Other Tender Clearing')
) AS a(code, name)
ON CONFLICT (dealership_id, account_code) DO NOTHING;

ALTER TABLE finance_cashier_journal
  ADD COLUMN journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  ADD CONSTRAINT uq_pos_canonical_journal UNIQUE (journal_entry_id);
