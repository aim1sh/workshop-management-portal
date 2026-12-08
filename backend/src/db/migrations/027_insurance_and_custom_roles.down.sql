-- Migration 027: Rollback Phase 5 Insurance Management & Claims
-- Direction: DOWN

DELETE FROM platform_pages WHERE key = 'insurance.claims';
UPDATE platform_modules SET is_implemented = FALSE WHERE key = 'insurance';

DROP TABLE IF EXISTS insurance_claims;
DROP TABLE IF EXISTS insurance_companies;
