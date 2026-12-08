-- Do not drop shared financial records. Migration 026 only registers the UI.
-- Refuse rollback on an installation that still has the old team ledger schema.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'chart_of_accounts'
      AND column_name = 'account_code') THEN
    RAISE EXCEPTION 'Legacy accounting data requires manual reconciliation; rollback refused';
  END IF;
END $$;
DELETE FROM platform_pages WHERE key = 'accounting.gl';
UPDATE platform_modules SET is_implemented = FALSE WHERE key = 'gl_accounting';
