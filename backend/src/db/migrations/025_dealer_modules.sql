-- Migration 025: Phase 3 Dealer Modules (CRM Leads, Showroom Stock, Sales Bookings, Refunds, Deliveries)
-- Direction: UP
-- Rollback: see 025_dealer_modules.down.sql

-- 1. Customer Leads / CRM
CREATE TABLE IF NOT EXISTS sales_leads (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id    UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  customer_id      UUID REFERENCES customers(id) ON DELETE SET NULL,
  lead_name        TEXT NOT NULL,
  phone            TEXT NOT NULL,
  email            TEXT,
  interested_model TEXT NOT NULL,
  source           TEXT NOT NULL DEFAULT 'walk_in',
  status           TEXT NOT NULL DEFAULT 'new',
  assigned_to      UUID REFERENCES users(id) ON DELETE SET NULL,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sales_leads_status_valid CHECK (status IN ('new', 'contacted', 'qualified', 'booked', 'lost'))
);

CREATE INDEX IF NOT EXISTS idx_sales_leads_dl ON sales_leads (dealership_id, status);

-- 2. Showroom Vehicle Stock
CREATE TABLE IF NOT EXISTS showroom_vehicles (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  vehicle_id     UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  make           TEXT NOT NULL,
  model          TEXT NOT NULL,
  variant        TEXT,
  year           INTEGER NOT NULL DEFAULT 2026,
  color          TEXT,
  vin            TEXT NOT NULL,
  chassis_number TEXT,
  engine_number  TEXT,
  cost_price     NUMERIC(14, 2) NOT NULL DEFAULT 0,
  asking_price   NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'in_stock',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT showroom_vehicles_vin_unique UNIQUE (dealership_id, vin),
  CONSTRAINT showroom_vehicles_status_valid CHECK (status IN ('in_stock', 'reserved', 'sold', 'in_transit'))
);

CREATE INDEX IF NOT EXISTS idx_showroom_vehicles_dl ON showroom_vehicles (dealership_id, status);

-- 3. Vehicle Sales Bookings (PBO & Advances)
CREATE TABLE IF NOT EXISTS vehicle_sales_bookings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  pbo_number          TEXT NOT NULL,
  customer_id         UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  showroom_vehicle_id UUID REFERENCES showroom_vehicles(id) ON DELETE SET NULL,
  salesperson_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  total_price         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  advance_paid        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'pending',
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vsb_pbo_unique UNIQUE (dealership_id, pbo_number),
  CONSTRAINT vsb_status_valid CHECK (status IN ('pending', 'confirmed', 'allocated', 'delivered', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS idx_vsb_dl ON vehicle_sales_bookings (dealership_id, status);

-- 4. Vehicle Booking Refunds & Cancellations
CREATE TABLE IF NOT EXISTS vehicle_booking_refunds (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  booking_id     UUID NOT NULL REFERENCES vehicle_sales_bookings(id) ON DELETE CASCADE,
  refund_amount  NUMERIC(14, 2) NOT NULL DEFAULT 0,
  reason         TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  requested_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  processed_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vbr_status_valid CHECK (status IN ('pending', 'approved', 'processed', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_vbr_dl ON vehicle_booking_refunds (dealership_id, status);

-- 5. Vehicle Delivery & Gate Pass
CREATE TABLE IF NOT EXISTS vehicle_deliveries (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id        UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  booking_id           UUID NOT NULL REFERENCES vehicle_sales_bookings(id) ON DELETE CASCADE,
  showroom_vehicle_id  UUID REFERENCES showroom_vehicles(id) ON DELETE SET NULL,
  customer_id          UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  gate_pass_number     TEXT NOT NULL,
  delivered_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  delivered_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  odometer_at_delivery INTEGER NOT NULL DEFAULT 0,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vd_gate_pass_unique UNIQUE (dealership_id, gate_pass_number)
);

CREATE INDEX IF NOT EXISTS idx_vd_dl ON vehicle_deliveries (dealership_id, delivered_at DESC);

-- 6. Mark Dealer modules as implemented and register canonical sidebar pages
UPDATE platform_modules
SET is_implemented = TRUE, updated_at = NOW()
WHERE key IN ('sales_crm', 'showroom_stock', 'sales_bookings', 'sales_refunds', 'sales_delivery', 'sales_reports');

WITH m AS (SELECT id, key FROM platform_modules),
     pages(p_key, mod_key, route_path, def_label, def_group, icon_name, def_order, req_res, req_act) AS (
       VALUES
         ('sales.leads',      'sales_crm',      '/sales/leads',      'Customer Leads (CRM)',    'DEALER SALES', 'Users',              240, 'customers', 'view'),
         ('sales.stock',      'showroom_stock', '/sales/stock',      'Showroom Stock',          'DEALER SALES', 'Car',                250, 'vehicles',  'view'),
         ('sales.bookings',   'sales_bookings', '/sales/bookings',   'Vehicle Bookings',        'DEALER SALES', 'CalendarDays',       260, 'bookings',  'view'),
         ('sales.refunds',    'sales_refunds',  '/sales/refunds',    'Refunds & Cancellations', 'DEALER SALES', 'Wallet',             270, 'invoices',  'view'),
         ('sales.deliveries', 'sales_delivery', '/sales/deliveries', 'Delivery / Gate Pass',    'DEALER SALES', 'Truck',              280, 'vehicles',  'view'),
         ('sales.reports',    'sales_reports',  '/sales/reports',    'Sales Overview & Reports','DEALER SALES', 'ChartNoAxesCombined',290, 'reports',   'view')
     )
INSERT INTO platform_pages (key, module_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
SELECT p.p_key, m.id, p.route_path, p.def_label, p.def_group, p.icon_name, p.def_order, p.req_res, p.req_act, TRUE
FROM pages p
JOIN m ON m.key = p.mod_key
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  route_path = EXCLUDED.route_path,
  default_label = EXCLUDED.default_label,
  default_group = EXCLUDED.default_group,
  icon_name = EXCLUDED.icon_name,
  default_order = EXCLUDED.default_order;
