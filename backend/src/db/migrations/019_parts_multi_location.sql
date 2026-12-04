-- Migration 019: Parts Master Enhancement, Multi-Store Locations, and Bin Architecture (Phase 2)

-- 1. Inventory physical warehouse locations per dealership/tenant
CREATE TABLE IF NOT EXISTS inventory_locations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  workshop_id    UUID REFERENCES workshops(id) ON DELETE SET NULL,
  code           TEXT NOT NULL,
  name           TEXT NOT NULL,
  type           TEXT NOT NULL DEFAULT 'main',
  description    TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT inventory_locations_type_valid CHECK (
    type IN ('main', 'workshop', 'bnp', 'quarantine', 'transit')
  ),
  CONSTRAINT inventory_locations_dealership_code_unique UNIQUE (dealership_id, code)
);

CREATE INDEX IF NOT EXISTS idx_inventory_locations_dealership ON inventory_locations(dealership_id, code);

-- 2. Enhance parts master catalog with OEM code, brand, category, dealership link, and costing model
ALTER TABLE parts
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS oem_number TEXT,
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'mechanical',
  ADD COLUMN IF NOT EXISTS costing_method TEXT NOT NULL DEFAULT 'WAC_TENANT';

-- Backfill dealership_id on parts from parent workshop
UPDATE parts p
SET dealership_id = w.dealership_id
FROM workshops w
WHERE w.id = p.workshop_id AND p.dealership_id IS NULL;

-- Support decimal quantities for oils/fluids (liters) and paint (kg)
ALTER TABLE parts 
  ALTER COLUMN qty_on_hand TYPE NUMERIC(10,3) USING qty_on_hand::numeric(10,3),
  ALTER COLUMN qty_reserved TYPE NUMERIC(10,3) USING qty_reserved::numeric(10,3),
  ALTER COLUMN reorder_at TYPE NUMERIC(10,3) USING reorder_at::numeric(10,3);

-- 3. Multi-location physical stock holdings & Per-Store WAC valuation
CREATE TABLE IF NOT EXISTS part_location_stocks (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  part_id             UUID NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  location_id         UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE CASCADE,
  qty_on_hand         NUMERIC(10,3) NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  qty_reserved        NUMERIC(10,3) NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
  unit_cost           NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  bin_location        TEXT,
  min_reorder_level   NUMERIC(10,3) NOT NULL DEFAULT 0,
  max_stock_level     NUMERIC(10,3) DEFAULT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT part_location_stocks_unique UNIQUE (part_id, location_id)
);

CREATE INDEX IF NOT EXISTS idx_part_location_stocks_part ON part_location_stocks(part_id);
CREATE INDEX IF NOT EXISTS idx_part_location_stocks_loc ON part_location_stocks(location_id);
CREATE INDEX IF NOT EXISTS idx_part_location_stocks_dl ON part_location_stocks(dealership_id);

-- 4. Update stock_movements with decimal quantity and location reference
ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id),
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES inventory_locations(id),
  ALTER COLUMN quantity TYPE NUMERIC(10,3) USING quantity::numeric(10,3);

-- Backfill dealership_id on stock_movements
UPDATE stock_movements sm
SET dealership_id = w.dealership_id
FROM workshops w
WHERE w.id = sm.workshop_id AND sm.dealership_id IS NULL;

-- 5. Seed standard store locations for PP-01 (Flagship) and PP-02 (Apex Motors)
INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000301'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  (SELECT id FROM workshops WHERE id = '00000000-0000-0000-0000-000000000001'::uuid OR dealership_id = '00000000-0000-0000-0000-000000000001'::uuid LIMIT 1),
  'LOC-MAIN',
  'Main Central Parts Warehouse',
  'main',
  'Primary bulk receiving and parts distribution facility'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000001' AND code = 'LOC-MAIN'
  );

INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000302'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  (SELECT id FROM workshops WHERE id = '00000000-0000-0000-0000-000000000001'::uuid OR dealership_id = '00000000-0000-0000-0000-000000000001'::uuid LIMIT 1),
  'LOC-MEC',
  'Mechanical Workshop Dispensing Store',
  'workshop',
  'Shop-floor fast-moving parts counter adjacent to mechanical repair bays'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000001' AND code = 'LOC-MEC'
  );

INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000303'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  (SELECT id FROM workshops WHERE id = '00000000-0000-0000-0000-000000000001'::uuid OR dealership_id = '00000000-0000-0000-0000-000000000001'::uuid LIMIT 1),
  'LOC-BNP',
  'Body & Paint Materials Store',
  'bnp',
  'Climate-controlled paint mixing room and body panel storage facility'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000001' AND code = 'LOC-BNP'
  );

INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000304'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  (SELECT id FROM workshops WHERE id = '00000000-0000-0000-0000-000000000001'::uuid OR dealership_id = '00000000-0000-0000-0000-000000000001'::uuid LIMIT 1),
  'LOC-QAR',
  'Quarantine & Warranty Holding',
  'quarantine',
  'Secure holding area for defective, warranty-claimed, and return-pending parts'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000001' AND code = 'LOC-QAR'
  );

-- Seed stores for PP-02 (Apex Motors) if PP-02 dealership already exists
INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000311'::uuid,
  '00000000-0000-0000-0000-000000000002'::uuid,
  (SELECT id FROM workshops WHERE dealership_id = '00000000-0000-0000-0000-000000000002' LIMIT 1),
  'LOC-MAIN',
  'Apex Central Warehouse',
  'main',
  'Primary parts warehouse for Apex Motors Dealership'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000002')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000002' AND code = 'LOC-MAIN'
  );

INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000312'::uuid,
  '00000000-0000-0000-0000-000000000002'::uuid,
  (SELECT id FROM workshops WHERE dealership_id = '00000000-0000-0000-0000-000000000002' LIMIT 1),
  'LOC-MEC',
  'Apex Workshop Dispensing Store',
  'workshop',
  'Service bay dispensing store for Apex Motors'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000002')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000002' AND code = 'LOC-MEC'
  );

INSERT INTO inventory_locations (id, dealership_id, workshop_id, code, name, type, description)
SELECT 
  '00000000-0000-0000-0000-000000000313'::uuid,
  '00000000-0000-0000-0000-000000000002'::uuid,
  (SELECT id FROM workshops WHERE dealership_id = '00000000-0000-0000-0000-000000000002' LIMIT 1),
  'LOC-BNP',
  'Apex Paint & Body Materials',
  'bnp',
  'Body and paint materials storage for Apex Motors'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000002')
  AND NOT EXISTS (
    SELECT 1 FROM inventory_locations WHERE dealership_id = '00000000-0000-0000-0000-000000000002' AND code = 'LOC-BNP'
  );

-- 6. Allocate existing parts stock into LOC-MAIN with default bin allocations
INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, qty_reserved, unit_cost, bin_location, min_reorder_level)
SELECT 
  COALESCE(p.dealership_id, w.dealership_id, '00000000-0000-0000-0000-000000000001'::uuid),
  p.id,
  loc.id,
  p.qty_on_hand,
  p.qty_reserved,
  p.unit_cost,
  'A-01-B1',
  p.reorder_at
FROM parts p
JOIN workshops w ON w.id = p.workshop_id
JOIN inventory_locations loc ON loc.dealership_id = COALESCE(p.dealership_id, w.dealership_id) AND loc.code = 'LOC-MAIN'
ON CONFLICT (part_id, location_id) DO UPDATE
SET qty_on_hand = EXCLUDED.qty_on_hand,
    unit_cost = EXCLUDED.unit_cost;

-- Initialize LOC-MEC with 0 on-hand for each part
INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, qty_reserved, unit_cost, bin_location, min_reorder_level)
SELECT 
  COALESCE(p.dealership_id, w.dealership_id, '00000000-0000-0000-0000-000000000001'::uuid),
  p.id,
  loc.id,
  0,
  0,
  p.unit_cost,
  'BAY-STG-1',
  5
FROM parts p
JOIN workshops w ON w.id = p.workshop_id
JOIN inventory_locations loc ON loc.dealership_id = COALESCE(p.dealership_id, w.dealership_id) AND loc.code = 'LOC-MEC'
ON CONFLICT (part_id, location_id) DO NOTHING;
