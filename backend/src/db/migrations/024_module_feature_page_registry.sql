-- Migration 024: Phase 2 Feature Registry, Dependencies, Edition Features & Page Configuration
-- Direction: UP
-- Rollback: see 024_module_feature_page_registry.down.sql

-- 1. Granular Platform Features (belonging to a module)
CREATE TABLE IF NOT EXISTS platform_features (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id         UUID NOT NULL REFERENCES platform_modules(id) ON DELETE CASCADE,
  key               TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT,
  is_optional       BOOLEAN NOT NULL DEFAULT TRUE,
  default_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
  backend_resource  TEXT,
  sort_order        INTEGER NOT NULL DEFAULT 100,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_features_module ON platform_features (module_id);

-- 2. Explicit Feature-to-Feature and Feature-to-Module Dependencies
CREATE TABLE IF NOT EXISTS feature_dependencies (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_id            UUID NOT NULL REFERENCES platform_features(id) ON DELETE CASCADE,
  depends_on_feature_id UUID REFERENCES platform_features(id) ON DELETE CASCADE,
  depends_on_module_id  UUID REFERENCES platform_modules(id) ON DELETE CASCADE,
  CONSTRAINT feature_dep_target_check CHECK (
    (depends_on_feature_id IS NOT NULL AND depends_on_module_id IS NULL) OR
    (depends_on_feature_id IS NULL AND depends_on_module_id IS NOT NULL)
  ),
  CONSTRAINT feature_dep_no_self CHECK (feature_id <> depends_on_feature_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_feature_dep_feature_unique
  ON feature_dependencies (feature_id, depends_on_feature_id)
  WHERE depends_on_feature_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_feature_dep_module_unique
  ON feature_dependencies (feature_id, depends_on_module_id)
  WHERE depends_on_module_id IS NOT NULL;

-- 3. Edition -> Feature Default Assignments
CREATE TABLE IF NOT EXISTS edition_features (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id      UUID NOT NULL REFERENCES product_editions(id) ON DELETE CASCADE,
  feature_id      UUID NOT NULL REFERENCES platform_features(id) ON DELETE CASCADE,
  availability    TEXT NOT NULL DEFAULT 'included',
  default_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT edition_features_unique UNIQUE (edition_id, feature_id),
  CONSTRAINT edition_features_avail_valid CHECK (availability IN ('included', 'optional', 'unavailable'))
);

-- 4. Tenant Feature Overrides
CREATE TABLE IF NOT EXISTS tenant_feature_overrides (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  feature_id     UUID NOT NULL REFERENCES platform_features(id) ON DELETE CASCADE,
  is_enabled     BOOLEAN NOT NULL,
  explicit_grant BOOLEAN NOT NULL DEFAULT FALSE,
  reason         TEXT,
  updated_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_feature_overrides_unique UNIQUE (dealership_id, feature_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_feature_overrides_dl
  ON tenant_feature_overrides (dealership_id);

-- 5. Canonical Navigation Pages Registry
CREATE TABLE IF NOT EXISTS platform_pages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key                TEXT NOT NULL UNIQUE,
  module_id          UUID NOT NULL REFERENCES platform_modules(id) ON DELETE CASCADE,
  feature_id         UUID REFERENCES platform_features(id) ON DELETE SET NULL,
  route_path         TEXT NOT NULL,
  default_label      TEXT NOT NULL,
  default_group      TEXT NOT NULL,
  icon_name          TEXT NOT NULL DEFAULT 'FileText',
  default_order      INTEGER NOT NULL DEFAULT 100,
  required_resource  TEXT NOT NULL,
  required_action    TEXT NOT NULL DEFAULT 'view',
  is_default_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Edition & Tenant Page Configuration Overrides (labels, sidebar groups, ordering, visibility)
CREATE TABLE IF NOT EXISTS page_configurations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type    TEXT NOT NULL,
  edition_id    UUID REFERENCES product_editions(id) ON DELETE CASCADE,
  dealership_id UUID REFERENCES dealerships(id) ON DELETE CASCADE,
  page_id       UUID NOT NULL REFERENCES platform_pages(id) ON DELETE CASCADE,
  custom_label  TEXT,
  custom_group  TEXT,
  sort_order    INTEGER,
  is_visible    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT page_config_scope_valid CHECK (
    (scope_type = 'edition' AND edition_id IS NOT NULL AND dealership_id IS NULL) OR
    (scope_type = 'tenant'  AND dealership_id IS NOT NULL AND edition_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_page_config_edition_unique
  ON page_configurations (edition_id, page_id) WHERE scope_type = 'edition';
CREATE UNIQUE INDEX IF NOT EXISTS idx_page_config_tenant_unique
  ON page_configurations (dealership_id, page_id) WHERE scope_type = 'tenant';

-- 7. Seed Canonical Features
WITH m AS (SELECT id, key FROM platform_modules),
     feats(mod_key, f_key, f_name, f_desc, is_opt, def_en, res, s_order) AS (
       VALUES
         ('overview',        'overview.executive_kpis',       'Executive KPIs',                 'Consolidated KPI tiles and operational metrics.',         FALSE, TRUE,  'overview',      10),
         ('bookings',        'bookings.conflict_check',       'Slot Conflict Detection',        'Prevents overlapping service bay bookings.',              FALSE, TRUE,  'bookings',      20),
         ('work_orders',     'work_orders.parts_issuance',    'Job Card Parts Issuance',        'Issue spare parts directly against work orders.',         TRUE,  TRUE,  'work_orders',   30),
         ('work_orders',     'work_orders.qc_checklist',      'QC & Bay Inspection Checklist',  'Technician inspection steps and bay verification.',       TRUE,  TRUE,  'work_orders',   35),
         ('workboard',       'workboard.live_board',          'Live Workshop Board',            'Visual status columns for active bays.',                  FALSE, TRUE,  'work_orders',   40),
         ('schedule',        'schedule.technician_dispatch',  'Technician Schedule Dispatch',   'Assign and rebalance jobs across technicians.',           FALSE, TRUE,  'work_orders',   45),
         ('estimates',       'estimates.customer_approval',   'Estimate Authorizations',        'Prepare repair quotes and capture approval.',             FALSE, TRUE,  'work_orders',   50),
         ('approvals',       'approvals.multi_dept_matrix',   'Centralized Approval Engine',    'Approval requests for discounts, adjustments, reversals.',FALSE, TRUE,  'approvals',     60),
         ('customers',       'customers.customer_360',        'Customer 360 Profile',           'Unified vehicle, visit, and billing history.',            FALSE, TRUE,  'customers',     70),
         ('customers',       'customers.kyc_documents',       'Encrypted KYC Document Vault',   'Upload and restrict sensitive customer ID documents.',    TRUE,  TRUE,  'documents',     75),
         ('vehicles',        'vehicles.vin_service_history',  'VIN & Service History Registry', 'Shared vehicle ownership and maintenance timeline.',      FALSE, TRUE,  'vehicles',      80),
         ('services',        'services.labor_catalog',        'Labor & Service Catalog',        'Standardized service items, durations and rates.',        FALSE, TRUE,  'services',      90),
         ('invoices',        'invoices.billing_and_receipts', 'Invoicing & Payment Receipts',   'Generate invoices and track balances.',                   FALSE, TRUE,  'invoices',      100),
         ('cashier',         'cashier.shift_reconciliation',  'Cashier Shift Reconciliation',   'Open/close registers, drawer counts and approvals.',      FALSE, TRUE,  'cashier',       110),
         ('counter_sales',   'counter_sales.retail_pos',      'Over-the-Counter Parts POS',     'Direct retail spare parts checkout and invoicing.',       FALSE, TRUE,  'counter_sales', 120),
         ('counter_sales',   'counter_sales.price_override',  'Counter Sale Price Override',    'Allow authorized overrides on counter SKU prices.',       TRUE,  TRUE,  'counter_sale_prices', 125),
         ('inventory',       'inventory.multi_location',      'Multi-Store & Bin Tracking',     'Manage Main, Mechanical, B&P, and Quarantine stores.',    TRUE,  TRUE,  'inventory',     130),
         ('inventory',       'inventory.transfers',           'Inter-Store Stock Transfers',    'Move stock between workshop stores with audit trail.',    TRUE,  TRUE,  'inventory',     135),
         ('inventory',       'inventory.cycle_counts',        'Cycle Counts & Adjustments',     'Physical stock counts routed through approvals.',         TRUE,  TRUE,  'inventory',     140),
         ('inventory',       'inventory.wac_valuation',       'Weighted Average Cost (WAC)',    'Automated moving WAC inventory valuation.',               TRUE,  TRUE,  'inventory',     145),
         ('inventory',       'inventory.returns',             'Supplier & Job Part Returns',    'Track part returns and credit reversals.',                TRUE,  TRUE,  'inventory',     150),
         ('purchase_orders', 'purchase_orders.grn_receiving', 'Goods Receipt Notes (GRN)',      'Receive supplier deliveries against POs and update WAC.', TRUE,  TRUE,  'suppliers',     160),
         ('suppliers',       'suppliers.vendor_directory',    'Supplier Directory',             'Manage parts suppliers and contact details.',             FALSE, TRUE,  'suppliers',     165),
         ('expenses',        'expenses.operating_ledger',     'Operating Expense Tracking',     'Record and categorize workshop expenses.',                FALSE, TRUE,  'expenses',      170),
         ('employees',       'employees.rbac_management',     'Staff & Normalized RBAC',        'Manage employees, roles, and 7-action permissions.',      FALSE, TRUE,  'organization',  180),
         ('reports',         'reports.operational_analytics', 'Operational & Revenue Reports',  'Service, invoice, and throughput analytics.',             FALSE, TRUE,  'reports',       190),
         ('audit_trail',     'audit_trail.immutable_logs',    'Immutable Audit Explorer',       'View tamper-evident state diffs and action logs.',        FALSE, TRUE,  'approvals',     200),
         ('settings',        'settings.business_profile',     'Business & Department Settings', 'Configure dealership info and active departments.',       FALSE, TRUE,  'organization',  210),
         ('growth_offers',   'growth_offers.promotional_rules','Promotional Offers & Perks',    'Create discount offers linked to services.',              TRUE,  TRUE,  'offers',        220),
         ('growth_redemptions','growth_redemptions.voucher_tracking','Offer Redemptions Tracking','Track redeemed promotional discounts on invoices.',       TRUE,  TRUE,  'offers',        225),
         ('growth_reviews',  'growth_reviews.public_responses','Customer Reviews & Feedback',   'Collect and review customer service ratings.',            TRUE,  TRUE,  'reviews',       230),
         ('sales_crm',       'sales_crm.lead_pipeline',       'Vehicle Sales Lead Pipeline',    'Track showroom inquiries and follow-ups.',                FALSE, TRUE,  'sales_crm',     300),
         ('showroom_stock',  'showroom_stock.vin_allocation', 'Showroom VIN Stock Allocation',  'Manage showroom vehicles and VIN reservations.',          FALSE, TRUE,  'showroom_stock',310),
         ('sales_bookings',  'sales_bookings.pbo_advances',   'Vehicle Bookings & PBO Advances','Reserve vehicles and record booking deposits.',           FALSE, TRUE,  'sales_bookings',320),
         ('sales_refunds',   'sales_refunds.cancellation_workflow','Booking Cancellations & Refunds','Approve booking cancellations and issue refunds.',       FALSE, TRUE,  'sales_refunds', 330),
         ('sales_delivery',  'sales_delivery.gate_pass',      'Vehicle Delivery & Gate Pass',   'Release sold vehicles with delivery gate passes.',        FALSE, TRUE,  'sales_delivery',340),
         ('sales_reports',   'sales_reports.dealership_analytics','Dealership Sales Analytics', 'Analyze vehicle bookings, deliveries and balances.',      FALSE, TRUE,  'reports',       350),
         ('gl_accounting',   'gl_accounting.chart_of_accounts','Chart of Accounts & GL Journals','Double-entry chart of accounts and journals.',            FALSE, TRUE,  'accounting',    360),
         ('gl_accounting',   'gl_accounting.profit_loss',     'Departmental Profit & Loss',     'P&L and Trial Balance statements by department.',         TRUE,  TRUE,  'accounting',    365),
         ('insurance',       'insurance.claims_split_billing','Insurance Claims & Split Billing','Manage insurers and customer vs insurer billing.',       FALSE, TRUE,  'insurance',     370)
     )
INSERT INTO platform_features (module_id, key, name, description, is_optional, default_enabled, backend_resource, sort_order)
SELECT m.id, feats.f_key, feats.f_name, feats.f_desc, feats.is_opt, feats.def_en, feats.res, feats.s_order
FROM feats
JOIN m ON m.key = feats.mod_key
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_optional = EXCLUDED.is_optional,
  default_enabled = EXCLUDED.default_enabled,
  backend_resource = EXCLUDED.backend_resource,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- 8. Seed Feature Dependencies (feature -> module and feature -> feature)
WITH f AS (SELECT id, key FROM platform_features),
     m AS (SELECT id, key FROM platform_modules),
     mod_deps(f_key, mod_key) AS (
       VALUES
         ('work_orders.parts_issuance',       'inventory'),
         ('work_orders.parts_issuance',       'work_orders'),
         ('purchase_orders.grn_receiving',    'suppliers'),
         ('purchase_orders.grn_receiving',    'inventory'),
         ('counter_sales.retail_pos',         'inventory'),
         ('counter_sales.retail_pos',         'cashier'),
         ('inventory.cycle_counts',           'approvals'),
         ('growth_redemptions.voucher_tracking','invoices'),
         ('sales_refunds.cancellation_workflow','cashier'),
         ('insurance.claims_split_billing',   'customers'),
         ('insurance.claims_split_billing',   'vehicles')
     ),
     feat_deps(f_key, dep_f_key) AS (
       VALUES
         ('growth_redemptions.voucher_tracking', 'growth_offers.promotional_rules'),
         ('sales_bookings.pbo_advances',         'showroom_stock.vin_allocation'),
         ('sales_refunds.cancellation_workflow', 'sales_bookings.pbo_advances'),
         ('sales_delivery.gate_pass',            'sales_bookings.pbo_advances'),
         ('sales_reports.dealership_analytics',  'sales_bookings.pbo_advances'),
         ('gl_accounting.profit_loss',           'gl_accounting.chart_of_accounts'),
         ('counter_sales.price_override',        'counter_sales.retail_pos')
     )
INSERT INTO feature_dependencies (feature_id, depends_on_module_id)
SELECT f.id, m.id
FROM mod_deps md
JOIN f ON f.key = md.f_key
JOIN m ON m.key = md.mod_key
ON CONFLICT DO NOTHING;

WITH f AS (SELECT id, key FROM platform_features),
     feat_deps(f_key, dep_f_key) AS (
       VALUES
         ('growth_redemptions.voucher_tracking', 'growth_offers.promotional_rules'),
         ('sales_bookings.pbo_advances',         'showroom_stock.vin_allocation'),
         ('sales_refunds.cancellation_workflow', 'sales_bookings.pbo_advances'),
         ('sales_delivery.gate_pass',            'sales_bookings.pbo_advances'),
         ('sales_reports.dealership_analytics',  'sales_bookings.pbo_advances'),
         ('gl_accounting.profit_loss',           'gl_accounting.chart_of_accounts'),
         ('counter_sales.price_override',        'counter_sales.retail_pos')
     )
INSERT INTO feature_dependencies (feature_id, depends_on_feature_id)
SELECT f1.id, f2.id
FROM feat_deps fd
JOIN f f1 ON f1.key = fd.f_key
JOIN f f2 ON f2.key = fd.dep_f_key
ON CONFLICT DO NOTHING;

-- 9. Seed Edition -> Feature Assignments derived cleanly from Edition Modules
INSERT INTO edition_features (edition_id, feature_id, availability, default_enabled)
SELECT
  em.edition_id,
  pf.id,
  em.availability,
  CASE
    WHEN em.availability = 'included' AND pf.default_enabled THEN TRUE
    WHEN em.availability = 'included' THEN FALSE
    ELSE em.default_enabled
  END
FROM edition_modules em
JOIN platform_features pf ON pf.module_id = em.module_id
ON CONFLICT (edition_id, feature_id) DO UPDATE SET
  availability = EXCLUDED.availability,
  default_enabled = EXCLUDED.default_enabled;

-- 10. Seed Canonical Navigation Pages (exact parity with existing frontend App.tsx sidebar)
WITH m AS (SELECT id, key FROM platform_modules),
     f AS (SELECT id, key FROM platform_features),
     pages(p_key, mod_key, feat_key, route_path, def_label, def_group, icon_name, def_order, req_res, req_act, def_vis) AS (
       VALUES
         ('overview.home',          'overview',          NULL, '/overview',               'Overview',              '',                    'LayoutDashboard',     10,  'overview',     'view', TRUE),
         ('bookings.list',          'bookings',          NULL, '/bookings',               'Bookings',              'OPERATIONS',          'CalendarDays',        20,  'bookings',     'view', TRUE),
         ('workboard.board',        'workboard',         NULL, '/workboard',              'Workboard',             'OPERATIONS',          'LayoutGrid',          30,  'work_orders',  'view', TRUE),
         ('work_orders.list',       'work_orders',       NULL, '/work-orders',            'Work Orders',           'OPERATIONS',          'Wrench',              40,  'work_orders',  'view', TRUE),
         ('approvals.inbox',        'approvals',         NULL, '/approvals',              'Approvals',             'OPERATIONS',          'ShieldCheck',         50,  'approvals',    'view', TRUE),
         ('customers.directory',    'customers',         NULL, '/customers',              'Customers',             'CUSTOMERS & VEHICLES','Users',               60,  'customers',    'view', TRUE),
         ('vehicles.registry',      'vehicles',          NULL, '/vehicles',               'Vehicles',              'CUSTOMERS & VEHICLES','Car',                 70,  'vehicles',     'view', TRUE),
         ('services.catalog',       'services',          NULL, '/services',               'Service Catalog',       'SERVICES & BILLING',  'List',                80,  'services',     'view', TRUE),
         ('estimates.list',         'estimates',         NULL, '/estimates',              'Estimates',             'SERVICES & BILLING',  'FileCheck2',          90,  'work_orders',  'view', TRUE),
         ('invoices.list',          'invoices',          NULL, '/invoices',               'Invoices',              'SERVICES & BILLING',  'FileText',            100, 'invoices',     'view', TRUE),
         ('employees.directory',    'employees',         NULL, '/employees',              'Employees',             'TEAM',                'Users',               110, 'organization', 'edit', TRUE),
         ('employees.rbac',         'employees',         NULL, '/settings/employees',     'Staff & Roles',         'TEAM',                'Users',               120, 'organization', 'edit', TRUE),
         ('schedule.dispatch',      'schedule',          NULL, '/schedule',               'Schedule & Assignments','TEAM',                'CalendarDays',        130, 'work_orders',  'view', TRUE),
         ('inventory.parts',        'inventory',         NULL, '/parts',                  'Parts',                 'INVENTORY',           'Package',             140, 'inventory',    'view', TRUE),
         ('suppliers.list',         'suppliers',         NULL, '/suppliers',              'Suppliers',             'INVENTORY',           'Truck',               150, 'suppliers',    'view', TRUE),
         ('purchase_orders.list',   'purchase_orders',   NULL, '/purchase-orders',        'Purchase Orders',       'INVENTORY',           'FileText',            160, 'suppliers',    'view', TRUE),
         ('growth.offers',          'growth_offers',     'growth_offers.promotional_rules','/offers',              'Offers & Perks',        'GROWTH',              'Gift',                170, 'offers',       'view', TRUE),
         ('growth.redemptions',     'growth_redemptions','growth_redemptions.voucher_tracking','/redemptions',    'Redemptions',           'GROWTH',              'Tag',                 180, 'offers',       'view', TRUE),
         ('growth.reviews',         'growth_reviews',    'growth_reviews.public_responses','/reviews',            'Reviews',               'GROWTH',              'Star',                190, 'reviews',      'view', TRUE),
         ('reports.analytics',      'reports',           NULL, '/reports',                'Reports & Analytics',   'INSIGHTS',            'ChartNoAxesCombined', 200, 'reports',      'view', TRUE),
         ('expenses.list',          'expenses',          NULL, '/expenses',               'Expenses',              'INSIGHTS',            'Wallet',              210, 'expenses',     'view', TRUE),
         ('audit_trail.explorer',   'audit_trail',       NULL, '/activity/audit-trail',   'Audit Trail',           'INSIGHTS',            'FileText',            220, 'approvals',    'view', TRUE),
         ('settings.workshop',      'settings',          NULL, '/settings',               'Settings',              'ADMINISTRATION',      'Settings',            230, 'organization', 'edit', FALSE)
     )
INSERT INTO platform_pages (key, module_id, feature_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
SELECT
  p.p_key,
  m.id,
  f.id,
  CASE WHEN p.p_key = 'overview.home' THEN '/' ELSE p.route_path END,
  p.def_label,
  p.def_group,
  p.icon_name,
  p.def_order,
  p.req_res,
  p.req_act,
  p.def_vis
FROM pages p
JOIN m ON m.key = p.mod_key
LEFT JOIN f ON f.key = p.feat_key
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  feature_id = EXCLUDED.feature_id,
  route_path = EXCLUDED.route_path,
  default_label = EXCLUDED.default_label,
  default_group = EXCLUDED.default_group,
  icon_name = EXCLUDED.icon_name,
  default_order = EXCLUDED.default_order,
  required_resource = EXCLUDED.required_resource,
  required_action = EXCLUDED.required_action,
  is_default_visible = EXCLUDED.is_default_visible;
