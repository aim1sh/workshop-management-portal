-- Migration 026: Rollback Phase 4 ERP Finance
-- Direction: DOWN

DELETE FROM platform_pages WHERE key = 'accounting.gl';
UPDATE platform_modules SET is_implemented = FALSE WHERE key = 'gl_accounting';

DROP TABLE IF EXISTS journal_lines;
DROP TABLE IF EXISTS journal_entries;
DROP TABLE IF EXISTS chart_of_accounts;
