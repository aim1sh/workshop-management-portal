-- Migration 026: register ERP accounting against the canonical Phase 1 ledger.
-- Existing installations where 026 is already recorded require a separate schema
-- reconciliation before using the combined application. Do not replay 026 there.
-- The canonical chart, journal and opening account definitions belong to 017.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'chart_of_accounts'
      AND column_name = 'account_code') THEN
    RAISE EXCEPTION 'Canonical Phase 1 ledger is required before registering ERP accounting';
  END IF;
END $$;

-- 5. Mark gl_accounting implemented & register canonical page
UPDATE platform_modules
SET is_implemented = TRUE, updated_at = NOW()
WHERE key = 'gl_accounting';

INSERT INTO platform_pages (key, module_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
SELECT 'accounting.gl', id, '/accounting', 'Accounts & General Ledger', 'FINANCE', 'Wallet', 225, 'accounts', 'view', TRUE
FROM platform_modules
WHERE key = 'gl_accounting'
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  route_path = EXCLUDED.route_path,
  default_label = EXCLUDED.default_label,
  default_group = EXCLUDED.default_group,
  required_resource = EXCLUDED.required_resource;
