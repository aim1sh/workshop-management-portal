-- Migration 026: Phase 4 ERP Finance (Chart of Accounts, Double-Entry GL, P&L)
-- Direction: UP
-- Rollback: see 026_erp_finance_and_reports.down.sql

-- 1. Chart of Accounts
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  code          TEXT NOT NULL,
  name          TEXT NOT NULL,
  account_type  TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT coa_dealership_code_unique UNIQUE (dealership_id, code),
  CONSTRAINT coa_type_valid CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense'))
);

CREATE INDEX IF NOT EXISTS idx_coa_dealership ON chart_of_accounts (dealership_id, account_type);

-- 2. Double-Entry Journal Entries
CREATE TABLE IF NOT EXISTS journal_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  entry_number    TEXT NOT NULL,
  entry_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  department_code TEXT DEFAULT 'DEP-ACC',
  description     TEXT NOT NULL,
  reference_type  TEXT,
  reference_id    UUID,
  posted_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT je_dealership_num_unique UNIQUE (dealership_id, entry_number)
);

CREATE INDEX IF NOT EXISTS idx_je_dealership ON journal_entries (dealership_id, entry_date DESC);

-- 3. Journal Lines
CREATE TABLE IF NOT EXISTS journal_lines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id       UUID NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
  debit            NUMERIC(14, 2) NOT NULL DEFAULT 0,
  credit           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  memo             TEXT,
  CONSTRAINT jl_non_negative CHECK (debit >= 0 AND credit >= 0),
  CONSTRAINT jl_not_both CHECK (NOT (debit > 0 AND credit > 0))
);

CREATE INDEX IF NOT EXISTS idx_jl_entry ON journal_lines (journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_jl_account ON journal_lines (account_id);

-- 4. Seed Standard 3S Automotive Chart of Accounts for existing dealerships
WITH coa_seed(code, name, account_type) AS (
  VALUES
    ('1000', 'Cash & Bank Accounts',         'asset'),
    ('1200', 'Accounts Receivable',          'asset'),
    ('1400', 'Spare Parts Inventory',        'asset'),
    ('1450', 'Showroom Vehicle Inventory',   'asset'),
    ('2000', 'Accounts Payable',             'liability'),
    ('2100', 'Customer Booking Advances',    'liability'),
    ('3000', 'Owner Equity',                 'equity'),
    ('4000', 'Workshop Service Revenue',     'revenue'),
    ('4100', 'Spare Parts Counter Revenue',  'revenue'),
    ('4200', 'Vehicle Sales Revenue',        'revenue'),
    ('5000', 'Cost of Goods Sold - Parts',   'expense'),
    ('5100', 'Cost of Vehicles Sold',        'expense'),
    ('6000', 'Operational Expenses',         'expense')
)
INSERT INTO chart_of_accounts (dealership_id, code, name, account_type)
SELECT d.id, s.code, s.name, s.account_type
FROM dealerships d
CROSS JOIN coa_seed s
ON CONFLICT (dealership_id, code) DO NOTHING;

-- 5. Mark gl_accounting implemented & register canonical page
UPDATE platform_modules
SET is_implemented = TRUE, updated_at = NOW()
WHERE key = 'gl_accounting';

INSERT INTO platform_pages (key, module_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
SELECT 'accounting.gl', id, '/accounting', 'Accounts & General Ledger', 'FINANCE', 'Wallet', 225, 'reports', 'view', TRUE
FROM platform_modules
WHERE key = 'gl_accounting'
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  route_path = EXCLUDED.route_path,
  default_label = EXCLUDED.default_label,
  default_group = EXCLUDED.default_group;
