-- Migration 024: Rollback Phase 2 Feature Registry, Dependencies & Page Configuration
-- Direction: DOWN

DROP INDEX IF EXISTS idx_page_config_tenant_unique;
DROP INDEX IF EXISTS idx_page_config_edition_unique;
DROP TABLE IF EXISTS page_configurations;
DROP TABLE IF EXISTS platform_pages;
DROP INDEX IF EXISTS idx_tenant_feature_overrides_dl;
DROP TABLE IF EXISTS tenant_feature_overrides;
DROP TABLE IF EXISTS edition_features;
DROP INDEX IF EXISTS idx_feature_dep_module_unique;
DROP INDEX IF EXISTS idx_feature_dep_feature_unique;
DROP TABLE IF EXISTS feature_dependencies;
DROP INDEX IF EXISTS idx_platform_features_module;
DROP TABLE IF EXISTS platform_features;
