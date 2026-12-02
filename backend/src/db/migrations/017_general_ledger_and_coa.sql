-- Migration 017: Chart of Accounts, Double-Entry General Ledger, Accounting Periods & Tax Rules
-- Direction: UP
-- Rollback: see 017_general_ledger_and_coa.down.sql

-- ============================================================================
-- 1. RBAC Permissions for Accounts and Cashier Resources
-- ============================================================================

-- Register 'accounts' and 'cashier' permissions for Director roles (full 7 actions)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'accounts', TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE
FROM roles WHERE code = 'director'
ON CONFLICT (role_id, resource) DO NOTHING;

INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'cashier', TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE
FROM roles WHERE code = 'director'
ON CONFLICT (role_id, resource) DO NOTHING;

-- Register 'accounts' permissions for Accounts Manager roles (all actions except delete)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'accounts', TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, FALSE
FROM roles WHERE code = 'accounts_manager'
ON CONFLICT (role_id, resource) DO NOTHING;

-- Register 'cashier' permissions for Accounts Manager roles (oversight & approvals)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'cashier', TRUE, TRUE, TRUE, TRUE, TRUE, FALSE, FALSE
FROM roles WHERE code = 'accounts_manager'
ON CONFLICT (role_id, resource) DO NOTHING;

-- Register 'cashier' permissions for Cashier roles (shift operations & receipting)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT id, 'cashier', TRUE, TRUE, TRUE, FALSE, TRUE, FALSE, FALSE
FROM roles WHERE code = 'cashier'
ON CONFLICT (role_id, resource) DO NOTHING;

-- ============================================================================
-- 2. Chart of Accounts Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  account_code    VARCHAR(20) NOT NULL,
  account_name    VARCHAR(100) NOT NULL,
  account_type    VARCHAR(20) NOT NULL CHECK (account_type IN ('asset','liability','equity','revenue','cogs','expense')),
  department_code VARCHAR(32),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_chart_of_accounts_code UNIQUE(dealership_id, account_code)
);

CREATE INDEX IF NOT EXISTS idx_coa_dealership ON chart_of_accounts(dealership_id);
CREATE INDEX IF NOT EXISTS idx_coa_type ON chart_of_accounts(dealership_id, account_type);
CREATE INDEX IF NOT EXISTS idx_coa_active ON chart_of_accounts(dealership_id, is_active);

-- ============================================================================
-- 3. Journal Entries (General Ledger Header)
-- ============================================================================
CREATE TABLE IF NOT EXISTS journal_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  entry_number    VARCHAR(32) NOT NULL,
  entry_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  department_code VARCHAR(32) NOT NULL,
  reference_type  VARCHAR(32) NOT NULL,
  reference_id    UUID,
  narration       TEXT NOT NULL,
  created_by      UUID NOT NULL REFERENCES users(id),
  posted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status          VARCHAR(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted')),
  CONSTRAINT uq_journal_entries_number UNIQUE(dealership_id, entry_number)
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_dealership ON journal_entries(dealership_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_journal_entries_dept ON journal_entries(dealership_id, department_code);
CREATE INDEX IF NOT EXISTS idx_journal_entries_ref ON journal_entries(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_status ON journal_entries(dealership_id, status);

-- ============================================================================
-- 4. Journal Lines (Debits and Credits)
-- ============================================================================
CREATE TABLE IF NOT EXISTS journal_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id        UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES chart_of_accounts(id),
  party_type      VARCHAR(20) CHECK (party_type IN ('customer','vendor','employee',NULL)),
  party_id        UUID,
  debit_amount    NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  credit_amount   NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  description     TEXT,
  CONSTRAINT chk_journal_lines_non_negative CHECK (debit_amount >= 0.00 AND credit_amount >= 0.00),
  CONSTRAINT chk_journal_lines_one_side CHECK ((debit_amount > 0.00 AND credit_amount = 0.00) OR (credit_amount > 0.00 AND debit_amount = 0.00))
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_party ON journal_lines(party_type, party_id);

-- ============================================================================
-- 5. Closed Accounting Periods Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS closed_accounting_periods (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  period_name     VARCHAR(50) NOT NULL,
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  is_closed       BOOLEAN NOT NULL DEFAULT FALSE,
  closed_by       UUID REFERENCES users(id),
  closed_at       TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_closed_accounting_periods UNIQUE(dealership_id, period_name),
  CONSTRAINT chk_period_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_closed_periods_dealership ON closed_accounting_periods(dealership_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_closed_periods_status ON closed_accounting_periods(dealership_id, is_closed);

-- ============================================================================
-- 6. Organization Tax Rules Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS organization_tax_rules (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id     UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  department_code   VARCHAR(32) NOT NULL,
  tax_name          VARCHAR(50) NOT NULL,
  tax_rate_percent  NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  is_active         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_organization_tax_rules UNIQUE(dealership_id, department_code, tax_name)
);

CREATE INDEX IF NOT EXISTS idx_tax_rules_dealership ON organization_tax_rules(dealership_id, department_code);

-- ============================================================================
-- 7. Immutability Triggers
-- ============================================================================

-- Function: Prevent tampering with posted journal entries
CREATE OR REPLACE FUNCTION prevent_posted_journal_entry_tampering()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'posted' THEN
      RAISE EXCEPTION 'Financial Compliance Error: Posted journal entries are immutable and cannot be deleted (Entry: %).', OLD.entry_number;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'posted' THEN
      -- Prevent reverting status from posted to draft
      IF NEW.status = 'draft' THEN
        RAISE EXCEPTION 'Financial Compliance Error: Posted journal entries cannot be reverted to draft status (Entry: %).', OLD.entry_number;
      END IF;
      -- Prevent modification of critical audit fields
      IF NEW.dealership_id <> OLD.dealership_id OR
         NEW.entry_number <> OLD.entry_number OR
         NEW.entry_date <> OLD.entry_date OR
         NEW.department_code <> OLD.department_code OR
         NEW.reference_type <> OLD.reference_type OR
         (NEW.reference_id IS DISTINCT FROM OLD.reference_id) OR
         NEW.created_by <> OLD.created_by OR
         NEW.posted_at <> OLD.posted_at THEN
        RAISE EXCEPTION 'Financial Compliance Error: Core audit attributes of posted journal entries cannot be modified (Entry: %).', OLD.entry_number;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_immutable ON journal_entries;
CREATE TRIGGER trg_journal_entries_immutable
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW
EXECUTE FUNCTION prevent_posted_journal_entry_tampering();

-- Function: Prevent tampering with journal lines of posted journal entries
CREATE OR REPLACE FUNCTION prevent_posted_journal_line_tampering()
RETURNS TRIGGER AS $$
DECLARE
  v_entry_status VARCHAR(20);
  v_entry_number VARCHAR(32);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status, entry_number INTO v_entry_status, v_entry_number
    FROM journal_entries WHERE id = NEW.entry_id;
    IF v_entry_status = 'posted' THEN
      RAISE EXCEPTION 'Financial Compliance Error: Cannot insert new journal lines into an already-posted journal entry (Entry: %).', v_entry_number;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    SELECT status, entry_number INTO v_entry_status, v_entry_number
    FROM journal_entries WHERE id = OLD.entry_id;
    IF v_entry_status = 'posted' THEN
      RAISE EXCEPTION 'Financial Compliance Error: Journal lines belonging to a posted journal entry cannot be modified or deleted (Entry: %).', v_entry_number;
    END IF;
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON journal_lines;
CREATE TRIGGER trg_journal_lines_immutable
BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
FOR EACH ROW
EXECUTE FUNCTION prevent_posted_journal_line_tampering();

-- ============================================================================
-- 8. Seed Starter 3S Dealership Chart of Accounts
-- ============================================================================
INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type, department_code, is_active)
SELECT 
  d.id, coa.code, coa.name, coa.type, coa.dept, TRUE
FROM dealerships d
CROSS JOIN (
  VALUES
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

-- ============================================================================
-- 9. Seed Inactive Provisional Tax Rule Presets
-- ============================================================================
INSERT INTO organization_tax_rules (dealership_id, department_code, tax_name, tax_rate_percent, is_active)
SELECT 
  d.id, t.dept, t.name, 0.00, FALSE
FROM dealerships d
CROSS JOIN (
  VALUES
    ('DEP-MEC', 'Provincial Sales Tax on Services (PRA)'),
    ('DEP-PRT', 'General Sales Tax on Parts (GST)'),
    ('DEP-SLS', 'Sales Tax on Vehicle Sales')
) AS t(dept, name)
ON CONFLICT (dealership_id, department_code, tax_name) DO NOTHING;

