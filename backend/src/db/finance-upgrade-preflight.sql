-- Executed before any pending migration, including installations that already
-- recorded the team versions of 021 and 026. Never replay those filenames.
DO $$
DECLARE
  legacy_ledger boolean;
  legacy_cashier boolean;
  unlinked_pos_history boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT FROM information_schema.columns
    WHERE table_schema = current_schema() AND (
      (table_name = 'chart_of_accounts' AND column_name = 'code') OR
      (table_name = 'journal_lines' AND column_name = 'journal_entry_id') OR
      (table_name = 'journal_entries' AND column_name = 'posted_by')
    )
  ) INTO legacy_ledger;

  SELECT EXISTS (
    SELECT FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'cashier_receipts' AND column_name = 'remaining_balance'
  ) INTO legacy_cashier;

  IF to_regclass('finance_cashier_journal') IS NOT NULL AND NOT EXISTS (
    SELECT FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'finance_cashier_journal' AND column_name = 'journal_entry_id'
  ) THEN
    SELECT EXISTS (SELECT FROM finance_cashier_journal) INTO unlinked_pos_history;
  END IF;

  IF legacy_ledger OR legacy_cashier OR unlinked_pos_history THEN
    RAISE EXCEPTION 'Legacy finance reconciliation required before applying migrations'
      USING DETAIL = format('Team ledger schema: %s. Team receipt schema: %s. Unlinked POS history: %s.',
                            legacy_ledger, legacy_cashier, unlinked_pos_history),
            HINT = 'Review historic invoice recognition, drawer and bank balances, and source-to-journal mappings on an isolated clone.';
  END IF;
END $$;
