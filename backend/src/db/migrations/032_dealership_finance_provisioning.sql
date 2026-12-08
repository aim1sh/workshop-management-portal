CREATE FUNCTION provision_dealership_chart() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, department_code, is_active)
SELECT
  NEW.id, coa.code, coa.name, coa.type, coa.dept, TRUE
FROM (
  VALUES
    ('1020','Bank Transfer Clearing','asset','DEP-ACC'),
    ('1021','Card Settlement Clearing','asset','DEP-ACC'),
    ('1022','Other Tender Clearing','asset','DEP-ACC'),
    -- Assets (1xxx)
    ('1010', 'Safe Cash',                      'asset',     'DEP-ACC'),
    ('1011', 'Cash Drawer',                    'asset',     'DEP-ACC'),
    ('1012', 'Bank Current Account',           'asset',     'DEP-ACC'),
    ('1050', 'Accounts Receivable - Customers','asset',     'DEP-ACC'),
    ('1052', 'Insurance Receivables',          'asset',     'DEP-ACC'),
    ('1060', 'Vehicle Stock Asset',            'asset',     'DEP-SLS'),
    ('1070', 'Spare Parts Stock Asset',        'asset',     'DEP-PRT'),
    -- Liabilities (2xxx)
    ('2010', 'Accounts Payable - Vendors',     'liability', 'DEP-ACC'),
    ('2020', 'Customer Advance Deposits',      'liability', 'DEP-ACC'),
    ('2050', 'Sales Tax Payable',              'liability', 'DEP-ACC'),
    -- Equity (3xxx)
    ('3010', 'Owner Capital',                  'equity',    'DEP-ACC'),
    ('3020', 'Retained Earnings',              'equity',    'DEP-ACC'),
    -- Revenue (4xxx)
    ('4001', 'Vehicle Sales',                  'revenue',   'DEP-SLS'),
    ('4010', 'Labor Revenue',                  'revenue',   'DEP-MEC'),
    ('4020', 'Parts Sales',                    'revenue',   'DEP-PRT'),
    ('4030', 'Body & Paint Revenue',           'revenue',   'DEP-BOD'),
    -- COGS (5xxx)
    ('5010', 'COGS - Vehicles',                'cogs',      'DEP-SLS'),
    ('5020', 'COGS - Parts',                   'cogs',      'DEP-PRT'),
    ('5090', 'Cash Short / Over',              'cogs',      'DEP-ACC'),
    -- Expenses (6xxx)
    ('6010', 'Utilities',                      'expense',   'DEP-ACC'),
    ('6020', 'Workshop Supplies',              'expense',   'DEP-MEC'),
    ('6030', 'Marketing',                      'expense',   'DEP-SLS'),
    ('6040', 'Hospitality & Tea',              'expense',   'DEP-ACC')
) AS coa(code, name, type, dept)
ON CONFLICT (dealership_id, account_code) DO NOTHING;
RETURN NEW;
END $$;
CREATE TRIGGER dealership_chart AFTER INSERT ON dealerships FOR EACH ROW EXECUTE FUNCTION provision_dealership_chart();
INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, department_code, is_active)
SELECT
  d.id, coa.code, coa.name, coa.type, coa.dept, TRUE
FROM dealerships d CROSS JOIN (
  VALUES
    ('1020','Bank Transfer Clearing','asset','DEP-ACC'),
    ('1021','Card Settlement Clearing','asset','DEP-ACC'),
    ('1022','Other Tender Clearing','asset','DEP-ACC'),
    -- Assets (1xxx)
    ('1010', 'Safe Cash',                      'asset',     'DEP-ACC'),
    ('1011', 'Cash Drawer',                    'asset',     'DEP-ACC'),
    ('1012', 'Bank Current Account',           'asset',     'DEP-ACC'),
    ('1050', 'Accounts Receivable - Customers','asset',     'DEP-ACC'),
    ('1052', 'Insurance Receivables',          'asset',     'DEP-ACC'),
    ('1060', 'Vehicle Stock Asset',            'asset',     'DEP-SLS'),
    ('1070', 'Spare Parts Stock Asset',        'asset',     'DEP-PRT'),
    -- Liabilities (2xxx)
    ('2010', 'Accounts Payable - Vendors',     'liability', 'DEP-ACC'),
    ('2020', 'Customer Advance Deposits',      'liability', 'DEP-ACC'),
    ('2050', 'Sales Tax Payable',              'liability', 'DEP-ACC'),
    -- Equity (3xxx)
    ('3010', 'Owner Capital',                  'equity',    'DEP-ACC'),
    ('3020', 'Retained Earnings',              'equity',    'DEP-ACC'),
    -- Revenue (4xxx)
    ('4001', 'Vehicle Sales',                  'revenue',   'DEP-SLS'),
    ('4010', 'Labor Revenue',                  'revenue',   'DEP-MEC'),
    ('4020', 'Parts Sales',                    'revenue',   'DEP-PRT'),
    ('4030', 'Body & Paint Revenue',           'revenue',   'DEP-BOD'),
    -- COGS (5xxx)
    ('5010', 'COGS - Vehicles',                'cogs',      'DEP-SLS'),
    ('5020', 'COGS - Parts',                   'cogs',      'DEP-PRT'),
    ('5090', 'Cash Short / Over',              'cogs',      'DEP-ACC'),
    -- Expenses (6xxx)
    ('6010', 'Utilities',                      'expense',   'DEP-ACC'),
    ('6020', 'Workshop Supplies',              'expense',   'DEP-MEC'),
    ('6030', 'Marketing',                      'expense',   'DEP-SLS'),
    ('6040', 'Hospitality & Tea',              'expense',   'DEP-ACC')
) AS coa(code, name, type, dept)
ON CONFLICT (dealership_id, account_code) DO NOTHING;
