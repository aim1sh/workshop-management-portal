-- Migration 023: Phase 1 Tenant Lifecycle, Product Editions, Grace Policy & Module Configuration
-- Direction: UP
-- Rollback: see 023_tenant_lifecycle_and_editions.down.sql

-- 1. Product Editions Registry
CREATE TABLE IF NOT EXISTS product_editions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key                TEXT NOT NULL UNIQUE,
  name               TEXT NOT NULL,
  description        TEXT,
  is_system          BOOLEAN NOT NULL DEFAULT FALSE,
  is_template        BOOLEAN NOT NULL DEFAULT FALSE,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  default_user_limit INTEGER,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Platform Modules Catalog (Canonical Module Definitions)
CREATE TABLE IF NOT EXISTS platform_modules (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key                TEXT NOT NULL UNIQUE,
  name               TEXT NOT NULL,
  description        TEXT,
  category           TEXT NOT NULL,
  depends_on         TEXT[] NOT NULL DEFAULT '{}',
  backend_resources  TEXT[] NOT NULL DEFAULT '{}',
  sort_order         INTEGER NOT NULL DEFAULT 100,
  is_core            BOOLEAN NOT NULL DEFAULT FALSE,
  is_implemented     BOOLEAN NOT NULL DEFAULT TRUE,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Edition -> Module Default Matrix
CREATE TABLE IF NOT EXISTS edition_modules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id      UUID NOT NULL REFERENCES product_editions(id) ON DELETE CASCADE,
  module_id       UUID NOT NULL REFERENCES platform_modules(id) ON DELETE CASCADE,
  availability    TEXT NOT NULL DEFAULT 'included',
  default_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT edition_modules_unique UNIQUE (edition_id, module_id),
  CONSTRAINT edition_modules_avail_valid CHECK (availability IN ('included', 'optional', 'unavailable'))
);

-- 4. Tenant Module Overrides
CREATE TABLE IF NOT EXISTS tenant_module_overrides (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  module_id      UUID NOT NULL REFERENCES platform_modules(id) ON DELETE CASCADE,
  is_enabled     BOOLEAN NOT NULL,
  explicit_grant BOOLEAN NOT NULL DEFAULT FALSE,
  reason         TEXT,
  updated_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_module_overrides_unique UNIQUE (dealership_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_module_overrides_dl
  ON tenant_module_overrides (dealership_id);

-- 5. Extend dealerships with Lifecycle, Edition & Subscription Grace Policy
ALTER TABLE dealerships
  ADD COLUMN IF NOT EXISTS edition_id               UUID REFERENCES product_editions(id),
  ADD COLUMN IF NOT EXISTS status                   TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_status      TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS grace_period_days        INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS past_due_since           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS grace_extended_until     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS restricted_access_policy TEXT NOT NULL DEFAULT 'warn_only',
  ADD COLUMN IF NOT EXISTS user_limit_override      INTEGER,
  ADD COLUMN IF NOT EXISTS trial_ends_at            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_ends_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_by             UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS suspension_reason        TEXT,
  ADD COLUMN IF NOT EXISTS archived_at              TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS config_notes             TEXT;

ALTER TABLE dealerships
  DROP CONSTRAINT IF EXISTS dealerships_status_valid,
  ADD CONSTRAINT dealerships_status_valid
    CHECK (status IN ('active', 'suspended', 'pending', 'archived'));

ALTER TABLE dealerships
  DROP CONSTRAINT IF EXISTS dealerships_subscription_status_valid,
  ADD CONSTRAINT dealerships_subscription_status_valid
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'cancelled', 'expired'));

ALTER TABLE dealerships
  DROP CONSTRAINT IF EXISTS dealerships_restricted_policy_valid,
  ADD CONSTRAINT dealerships_restricted_policy_valid
    CHECK (restricted_access_policy IN ('warn_only', 'read_only', 'suspended'));

ALTER TABLE dealerships
  DROP CONSTRAINT IF EXISTS dealerships_grace_days_nonneg,
  ADD CONSTRAINT dealerships_grace_days_nonneg
    CHECK (grace_period_days >= 0);

CREATE INDEX IF NOT EXISTS idx_dealerships_status ON dealerships(status);
CREATE INDEX IF NOT EXISTS idx_dealerships_sub_status ON dealerships(subscription_status);
CREATE INDEX IF NOT EXISTS idx_dealerships_edition ON dealerships(edition_id);

CREATE INDEX IF NOT EXISTS idx_audit_log_platform_actions
  ON audit_log (dealership_id, created_at DESC)
  WHERE workshop_id IS NULL;

-- 6. Seed Default Product Editions
INSERT INTO product_editions (key, name, description, is_system, is_template, default_user_limit)
VALUES
  ('dealer',   'AutoCare Dealer',   'Vehicle dealerships, showroom stock, bookings, CRM leads, deliveries and sales reporting.', TRUE, FALSE, NULL),
  ('workshop', 'AutoCare Workshop', 'Independent automotive service centers, job cards, parts inventory, suppliers, billing and reports.', TRUE, FALSE, NULL),
  ('erp',      'AutoCare ERP',      'Integrated 3S automotive ERP combining Dealership Sales, Mechanical/B&P Workshop, Parts, Cashier and Finance.', TRUE, FALSE, NULL),
  ('custom',   'Custom Edition',    'Tailored business edition configured by Platform Super Admin from individual modules.', TRUE, FALSE, NULL)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_system = TRUE,
  updated_at = NOW();

-- 7. Seed Canonical Modules
INSERT INTO platform_modules (key, name, description, category, depends_on, backend_resources, sort_order, is_core, is_implemented)
VALUES
  -- Core
  ('overview',           'Overview & Dashboard',   'Executive KPI dashboard and operational summary.',               'core',      '{}',                              ARRAY['overview','reports'], 10,  TRUE,  TRUE),
  ('settings',           'Organization Settings',  'Business profile, departments, and operational preferences.',    'core',      '{}',                              ARRAY['organization'],       990, TRUE,  TRUE),
  -- Workshop & Operations
  ('bookings',           'Service Bookings',       'Customer service appointment scheduling.',                       'workshop',  ARRAY['customers','vehicles'],     ARRAY['bookings'],           20,  FALSE, TRUE),
  ('workboard',          'Workshop Workboard',     'Live bay & job board tracking.',                                 'workshop',  ARRAY['work_orders'],              ARRAY['work_orders'],        30,  FALSE, TRUE),
  ('work_orders',        'Work Orders / Job Cards','Vehicle repair & maintenance job cards.',                        'workshop',  ARRAY['customers','vehicles'],     ARRAY['work_orders'],        40,  FALSE, TRUE),
  ('approvals',          'Approvals Engine',       'Multi-department approval workflow.',                            'workshop',  '{}',                              ARRAY['approvals'],          50,  FALSE, TRUE),
  ('customers',          'Customers',              'Customer directory, 360 summary and KYC documents.',             'core',      '{}',                              ARRAY['customers','documents'],60,  FALSE, TRUE),
  ('vehicles',           'Vehicles',               'Shared vehicle registry and service history.',                   'core',      ARRAY['customers'],                ARRAY['vehicles'],           70,  FALSE, TRUE),
  ('services',           'Service Catalog',        'Standardized labor services & pricing menu.',                    'workshop',  '{}',                              ARRAY['services'],           80,  FALSE, TRUE),
  ('estimates',          'Estimates',              'Repair estimates and customer authorizations.',                  'workshop',  ARRAY['work_orders'],              ARRAY['work_orders'],        90,  FALSE, TRUE),
  ('invoices',           'Invoices & Billing',     'Customer billing, invoicing and receipts.',                      'finance',   ARRAY['customers'],                ARRAY['invoices','payments'],100, FALSE, TRUE),
  ('cashier',            'Cashier Workspace',      'Shift management, payment collection and drawer reconciliation.','finance',   ARRAY['invoices'],                 ARRAY['cashier','payments'], 110, FALSE, TRUE),
  ('counter_sales',      'Parts Counter Sales',    'Over-the-counter spare parts retail checkout.',                  'inventory', ARRAY['inventory','cashier'],      ARRAY['counter_sales'],      120, FALSE, TRUE),
  ('employees',          'Staff & Permissions',    'Employees, roles and granular RBAC matrix.',                     'admin',     '{}',                              ARRAY['organization','users'],130,FALSE, TRUE),
  ('schedule',           'Schedule & Assignments', 'Technician workload and bay assignment schedule.',               'workshop',  ARRAY['work_orders','employees'],  ARRAY['work_orders'],        140, FALSE, TRUE),
  ('inventory',          'Parts & Inventory',      'Multi-location parts catalog, transfers, cycle counts & WAC.',   'inventory', '{}',                              ARRAY['inventory','parts'],  150, FALSE, TRUE),
  ('suppliers',          'Suppliers',              'Parts vendor directory.',                                        'inventory', '{}',                              ARRAY['suppliers'],          160, FALSE, TRUE),
  ('purchase_orders',    'Purchase Orders & GRN',  'Supplier purchasing and goods receipt notes.',                   'inventory', ARRAY['suppliers','inventory'],    ARRAY['suppliers'],          170, FALSE, TRUE),
  ('expenses',           'Operational Expenses',   'Expense tracking and categorization.',                           'finance',   '{}',                              ARRAY['expenses'],           180, FALSE, TRUE),
  ('reports',            'Reports & Analytics',    'Operational and financial reporting.',                           'reports',   '{}',                              ARRAY['reports'],            190, FALSE, TRUE),
  ('audit_trail',        'Audit Trail',            'Immutable business activity and compliance logs.',               'admin',     '{}',                              ARRAY['approvals'],          200, FALSE, TRUE),
  -- Optional Growth Modules (explicitly opt-in per tenant)
  ('growth_offers',      'Offers & Perks',         'Promotional discounts and service offers.',                      'growth',    ARRAY['services'],                 ARRAY['offers'],             210, FALSE, TRUE),
  ('growth_redemptions', 'Offer Redemptions',      'Coupon and promotional offer redemption tracking.',              'growth',    ARRAY['growth_offers','invoices'], ARRAY['offers'],             220, FALSE, TRUE),
  ('growth_reviews',     'Customer Reviews',       'Post-service customer ratings and feedback.',                    'growth',    ARRAY['customers'],                ARRAY['reviews'],            230, FALSE, TRUE),
  -- Upcoming Dealer & ERP Modules (cataloged for Edition alignment; implemented in Phases 3-5)
  ('sales_crm',          'Customer Leads / CRM',   'Vehicle sales lead pipeline and follow-ups.',                    'dealer',    ARRAY['customers'],                ARRAY['sales_crm'],          300, FALSE, FALSE),
  ('sales_bookings',     'Vehicle Sales Bookings', 'Vehicle reservations, PBOs and booking advances.',               'dealer',    ARRAY['customers','showroom_stock'],ARRAY['sales_bookings'],    310, FALSE, FALSE),
  ('showroom_stock',     'Showroom Stock',         'New and used vehicle inventory available for sale.',             'dealer',    ARRAY['vehicles'],                 ARRAY['showroom_stock'],     320, FALSE, FALSE),
  ('sales_refunds',      'Refunds & Cancellations','Vehicle booking cancellations and refund approvals.',            'dealer',    ARRAY['sales_bookings','cashier'], ARRAY['sales_refunds'],      330, FALSE, FALSE),
  ('sales_delivery',     'Vehicle Delivery / Gate Pass','Vehicle delivery release and gate pass documentation.',     'dealer',    ARRAY['sales_bookings'],           ARRAY['sales_delivery'],     340, FALSE, FALSE),
  ('sales_reports',      'Vehicle Sales Reports',  'Dealership bookings, sales and receivable reporting.',           'reports',   ARRAY['sales_bookings'],           ARRAY['reports'],            350, FALSE, FALSE),
  ('gl_accounting',      'Accounts & General Ledger','Chart of accounts, GL journals, AR/AP and Profit & Loss.',     'finance',   ARRAY['invoices','expenses'],      ARRAY['accounting'],         360, FALSE, FALSE),
  ('insurance',          'Insurance & Claims',     'Insurance providers, policies and Body & Paint claim splits.',   'workshop',  ARRAY['customers','vehicles'],     ARRAY['insurance'],          370, FALSE, FALSE)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  depends_on = EXCLUDED.depends_on,
  backend_resources = EXCLUDED.backend_resources,
  sort_order = EXCLUDED.sort_order,
  is_core = EXCLUDED.is_core,
  is_implemented = EXCLUDED.is_implemented,
  updated_at = NOW();

-- 8. Seed Edition -> Module Default Matrix
-- Helper CTE inserts for clean idempotency
WITH ed AS (SELECT id, key FROM product_editions),
     m  AS (SELECT id, key FROM platform_modules),
     matrix(ed_key, mod_key, avail, def_en) AS (
       VALUES
         -- AutoCare Workshop
         ('workshop', 'overview',           'included',    TRUE),
         ('workshop', 'settings',           'included',    TRUE),
         ('workshop', 'bookings',           'included',    TRUE),
         ('workshop', 'workboard',          'included',    TRUE),
         ('workshop', 'work_orders',        'included',    TRUE),
         ('workshop', 'approvals',          'included',    TRUE),
         ('workshop', 'customers',          'included',    TRUE),
         ('workshop', 'vehicles',           'included',    TRUE),
         ('workshop', 'services',           'included',    TRUE),
         ('workshop', 'estimates',          'included',    TRUE),
         ('workshop', 'invoices',           'included',    TRUE),
         ('workshop', 'cashier',            'included',    TRUE),
         ('workshop', 'counter_sales',      'included',    TRUE),
         ('workshop', 'employees',          'included',    TRUE),
         ('workshop', 'schedule',           'included',    TRUE),
         ('workshop', 'inventory',          'included',    TRUE),
         ('workshop', 'suppliers',          'included',    TRUE),
         ('workshop', 'purchase_orders',    'included',    TRUE),
         ('workshop', 'expenses',           'included',    TRUE),
         ('workshop', 'reports',            'included',    TRUE),
         ('workshop', 'audit_trail',        'included',    TRUE),
         ('workshop', 'growth_offers',      'optional',    FALSE),
         ('workshop', 'growth_redemptions', 'optional',    FALSE),
         ('workshop', 'growth_reviews',     'optional',    FALSE),
         ('workshop', 'insurance',          'optional',    FALSE),
         ('workshop', 'gl_accounting',      'optional',    FALSE),
         ('workshop', 'sales_crm',          'unavailable', FALSE),
         ('workshop', 'sales_bookings',     'unavailable', FALSE),
         ('workshop', 'showroom_stock',     'unavailable', FALSE),
         ('workshop', 'sales_refunds',      'unavailable', FALSE),
         ('workshop', 'sales_delivery',     'unavailable', FALSE),
         ('workshop', 'sales_reports',      'unavailable', FALSE),

         -- AutoCare Dealer
         ('dealer', 'overview',             'included',    TRUE),
         ('dealer', 'settings',             'included',    TRUE),
         ('dealer', 'customers',            'included',    TRUE),
         ('dealer', 'vehicles',             'included',    TRUE),
         ('dealer', 'invoices',             'included',    TRUE),
         ('dealer', 'cashier',              'included',    TRUE),
         ('dealer', 'employees',            'included',    TRUE),
         ('dealer', 'approvals',            'included',    TRUE),
         ('dealer', 'expenses',             'included',    TRUE),
         ('dealer', 'reports',              'included',    TRUE),
         ('dealer', 'audit_trail',          'included',    TRUE),
         ('dealer', 'sales_crm',            'included',    TRUE),
         ('dealer', 'sales_bookings',       'included',    TRUE),
         ('dealer', 'showroom_stock',       'included',    TRUE),
         ('dealer', 'sales_refunds',        'included',    TRUE),
         ('dealer', 'sales_delivery',       'included',    TRUE),
         ('dealer', 'sales_reports',        'included',    TRUE),
         ('dealer', 'growth_offers',        'optional',    FALSE),
         ('dealer', 'growth_redemptions',   'optional',    FALSE),
         ('dealer', 'growth_reviews',       'optional',    FALSE),
         ('dealer', 'gl_accounting',        'optional',    FALSE),
         ('dealer', 'bookings',             'unavailable', FALSE),
         ('dealer', 'workboard',            'unavailable', FALSE),
         ('dealer', 'work_orders',          'unavailable', FALSE),
         ('dealer', 'services',             'unavailable', FALSE),
         ('dealer', 'estimates',            'unavailable', FALSE),
         ('dealer', 'schedule',             'unavailable', FALSE),
         ('dealer', 'inventory',            'unavailable', FALSE),
         ('dealer', 'suppliers',            'unavailable', FALSE),
         ('dealer', 'purchase_orders',      'unavailable', FALSE),
         ('dealer', 'counter_sales',        'unavailable', FALSE),
         ('dealer', 'insurance',            'unavailable', FALSE),

         -- AutoCare ERP (Integrated Dealer + Workshop + Finance)
         ('erp', 'overview',                'included',    TRUE),
         ('erp', 'settings',                'included',    TRUE),
         ('erp', 'bookings',                'included',    TRUE),
         ('erp', 'workboard',               'included',    TRUE),
         ('erp', 'work_orders',             'included',    TRUE),
         ('erp', 'approvals',               'included',    TRUE),
         ('erp', 'customers',               'included',    TRUE),
         ('erp', 'vehicles',                'included',    TRUE),
         ('erp', 'services',                'included',    TRUE),
         ('erp', 'estimates',               'included',    TRUE),
         ('erp', 'invoices',                'included',    TRUE),
         ('erp', 'cashier',                 'included',    TRUE),
         ('erp', 'counter_sales',           'included',    TRUE),
         ('erp', 'employees',               'included',    TRUE),
         ('erp', 'schedule',                'included',    TRUE),
         ('erp', 'inventory',               'included',    TRUE),
         ('erp', 'suppliers',               'included',    TRUE),
         ('erp', 'purchase_orders',         'included',    TRUE),
         ('erp', 'expenses',                'included',    TRUE),
         ('erp', 'reports',                 'included',    TRUE),
         ('erp', 'audit_trail',             'included',    TRUE),
         ('erp', 'sales_crm',               'included',    TRUE),
         ('erp', 'sales_bookings',          'included',    TRUE),
         ('erp', 'showroom_stock',          'included',    TRUE),
         ('erp', 'sales_refunds',           'included',    TRUE),
         ('erp', 'sales_delivery',          'included',    TRUE),
         ('erp', 'sales_reports',           'included',    TRUE),
         ('erp', 'gl_accounting',           'included',    TRUE),
         ('erp', 'insurance',               'included',    TRUE),
         ('erp', 'growth_offers',           'optional',    FALSE),
         ('erp', 'growth_redemptions',      'optional',    FALSE),
         ('erp', 'growth_reviews',          'optional',    FALSE),

         -- Custom Edition (All non-core modules start optional & disabled until selected)
         ('custom', 'overview',             'included',    TRUE),
         ('custom', 'settings',             'included',    TRUE),
         ('custom', 'bookings',             'optional',    FALSE),
         ('custom', 'workboard',            'optional',    FALSE),
         ('custom', 'work_orders',          'optional',    FALSE),
         ('custom', 'approvals',            'optional',    FALSE),
         ('custom', 'customers',            'optional',    FALSE),
         ('custom', 'vehicles',             'optional',    FALSE),
         ('custom', 'services',             'optional',    FALSE),
         ('custom', 'estimates',            'optional',    FALSE),
         ('custom', 'invoices',             'optional',    FALSE),
         ('custom', 'cashier',              'optional',    FALSE),
         ('custom', 'counter_sales',        'optional',    FALSE),
         ('custom', 'employees',            'optional',    FALSE),
         ('custom', 'schedule',             'optional',    FALSE),
         ('custom', 'inventory',            'optional',    FALSE),
         ('custom', 'suppliers',            'optional',    FALSE),
         ('custom', 'purchase_orders',      'optional',    FALSE),
         ('custom', 'expenses',             'optional',    FALSE),
         ('custom', 'reports',              'optional',    FALSE),
         ('custom', 'audit_trail',          'optional',    FALSE),
         ('custom', 'growth_offers',        'optional',    FALSE),
         ('custom', 'growth_redemptions',   'optional',    FALSE),
         ('custom', 'growth_reviews',       'optional',    FALSE),
         ('custom', 'sales_crm',            'optional',    FALSE),
         ('custom', 'sales_bookings',       'optional',    FALSE),
         ('custom', 'showroom_stock',       'optional',    FALSE),
         ('custom', 'sales_refunds',        'optional',    FALSE),
         ('custom', 'sales_delivery',       'optional',    FALSE),
         ('custom', 'sales_reports',        'optional',    FALSE),
         ('custom', 'gl_accounting',        'optional',    FALSE),
         ('custom', 'insurance',            'optional',    FALSE)
     )
INSERT INTO edition_modules (edition_id, module_id, availability, default_enabled)
SELECT ed.id, m.id, matrix.avail, matrix.def_en
FROM matrix
JOIN ed ON ed.key = matrix.ed_key
JOIN m  ON m.key  = matrix.mod_key
ON CONFLICT (edition_id, module_id) DO UPDATE SET
  availability = EXCLUDED.availability,
  default_enabled = EXCLUDED.default_enabled;

-- 9. Safe Backfill of Existing Tenants (Preserves all existing permissions & functionality)
-- 9a. PP-01 -> AutoCare ERP
UPDATE dealerships
SET
  edition_id = (SELECT id FROM product_editions WHERE key = 'erp'),
  status = CASE WHEN is_active THEN 'active' ELSE 'suspended' END,
  subscription_status = 'active',
  grace_period_days = 7,
  restricted_access_policy = 'warn_only',
  updated_at = NOW()
WHERE (code = 'PP-01' OR id = '00000000-0000-0000-0000-000000000001')
  AND edition_id IS NULL;

-- 9b. All other existing tenants -> AutoCare Workshop
UPDATE dealerships
SET
  edition_id = (SELECT id FROM product_editions WHERE key = 'workshop'),
  status = CASE WHEN is_active THEN 'active' ELSE 'suspended' END,
  subscription_status = 'active',
  grace_period_days = 7,
  restricted_access_policy = 'warn_only',
  updated_at = NOW()
WHERE edition_id IS NULL;

-- 9c. Preserve existing Growth modules availability specifically for PP-01
INSERT INTO tenant_module_overrides (dealership_id, module_id, is_enabled, explicit_grant, reason)
SELECT
  d.id,
  m.id,
  TRUE,
  FALSE,
  'Migration 023 backfill: preserve existing Growth module availability for PP-01'
FROM dealerships d
CROSS JOIN platform_modules m
WHERE (d.code = 'PP-01' OR d.id = '00000000-0000-0000-0000-000000000001')
  AND m.key IN ('growth_offers', 'growth_redemptions', 'growth_reviews')
ON CONFLICT (dealership_id, module_id) DO NOTHING;

-- 10. Record Backfill Events in Immutable Audit Log (Platform-scoped: workshop_id = NULL)
INSERT INTO audit_log (
  workshop_id,
  dealership_id,
  department_code,
  user_id,
  action,
  entity_type,
  entity_id,
  before_state,
  after_state,
  metadata
)
SELECT
  NULL,
  d.id,
  'DEP-PLT',
  (SELECT id FROM users WHERE is_platform_admin = TRUE ORDER BY created_at ASC LIMIT 1),
  'PLATFORM_TENANT_EDITION_BACKFILL',
  'dealership',
  d.id,
  jsonb_build_object('edition_id', NULL, 'is_active', d.is_active),
  jsonb_build_object(
    'edition_key', pe.key,
    'edition_name', pe.name,
    'status', d.status,
    'subscription_status', d.subscription_status,
    'grace_period_days', d.grace_period_days,
    'growth_overrides_enabled', (d.code = 'PP-01' OR d.id = '00000000-0000-0000-0000-000000000001')
  ),
  jsonb_build_object('migration', '023_tenant_lifecycle_and_editions.sql', 'preservesExistingPermissions', true)
FROM dealerships d
JOIN product_editions pe ON pe.id = d.edition_id
WHERE NOT EXISTS (
  SELECT 1 FROM audit_log al
  WHERE al.dealership_id = d.id
    AND al.action = 'PLATFORM_TENANT_EDITION_BACKFILL'
);
