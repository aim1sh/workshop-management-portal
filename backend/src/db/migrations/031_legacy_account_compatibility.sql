-- Compatibility accounts for the dealer and reporting surfaces that still
-- address the reviewed Phase 1 account codes. These are distinct accounts.
-- They are never aliases or silent repurposings of the canonical accounts.
INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, department_code)
SELECT d.id, a.code, a.name, a.type, 'DEP-ACC'
FROM dealerships d
CROSS JOIN (VALUES
  ('1000', 'Cash & Bank Accounts (legacy compatibility)', 'asset'),
  ('4000', 'Workshop Service Revenue (legacy compatibility)', 'revenue')
) AS a(code, name, type)
ON CONFLICT (dealership_id, account_code) DO NOTHING;
