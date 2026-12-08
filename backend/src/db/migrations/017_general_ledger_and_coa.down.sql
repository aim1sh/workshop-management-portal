-- Migration 017: Chart of Accounts, Double-Entry General Ledger, Accounting Periods & Tax Rules Rollback
-- Direction: DOWN

-- 1. Drop Immutability Triggers and Functions
DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON journal_lines;
DROP FUNCTION IF EXISTS prevent_posted_journal_line_tampering();

DROP TRIGGER IF EXISTS trg_journal_entries_immutable ON journal_entries;
DROP FUNCTION IF EXISTS prevent_posted_journal_entry_tampering();

-- 2. Drop Created Tables (in dependency order)
DROP TABLE IF EXISTS organization_tax_rules CASCADE;
DROP TABLE IF EXISTS closed_accounting_periods CASCADE;
DROP TABLE IF EXISTS journal_lines CASCADE;
DROP TABLE IF EXISTS journal_entries CASCADE;
DROP TABLE IF EXISTS chart_of_accounts CASCADE;

-- 3. Remove Registered Role Permissions for Added Resources
DELETE FROM role_permissions WHERE resource IN ('accounts', 'cashier');

