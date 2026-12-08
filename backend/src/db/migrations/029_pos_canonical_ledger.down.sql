-- Preserve posted history and any account referenced by it.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM finance_cashier_journal) THEN
    RAISE EXCEPTION 'Cannot remove canonical journal links while POS history exists';
  END IF;
END $$;
ALTER TABLE finance_cashier_journal DROP CONSTRAINT uq_pos_canonical_journal, DROP COLUMN journal_entry_id;
-- Clearing accounts remain available: they may be referenced by other GL entries.
