-- Migration 010: Dealerships and Departments Hierarchy
-- Direction: UP
-- Rollback: see 010_dealership_and_departments.down.sql

CREATE TABLE IF NOT EXISTS dealerships (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  code          TEXT NOT NULL UNIQUE,
  ntn           TEXT,
  strn          TEXT,
  city          TEXT,
  address       TEXT,
  phone         TEXT,
  email         TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT dealerships_name_notempty CHECK (char_length(name) > 0)
);

CREATE INDEX IF NOT EXISTS idx_dealerships_code ON dealerships (code);

-- Backwards compatibility: add dealership_id to workshops
ALTER TABLE workshops 
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id) ON DELETE SET NULL;

-- Seed default primary dealership matching default workshop ID
INSERT INTO dealerships (id, name, code, city, address, phone, email)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'PitPerks Flagship Dealership',
  'PP-01',
  'Faisalabad',
  'Main West Canal Road',
  '041 8501234',
  'contact@pitperks.local'
)
ON CONFLICT (id) DO UPDATE SET 
  name = EXCLUDED.name,
  code = EXCLUDED.code;

-- Link existing workshops to default dealership
UPDATE workshops 
SET dealership_id = '00000000-0000-0000-0000-000000000001' 
WHERE dealership_id IS NULL;

-- Departments table
CREATE TABLE IF NOT EXISTS departments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  code           TEXT NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT departments_dealership_code UNIQUE (dealership_id, code)
);

CREATE INDEX IF NOT EXISTS idx_departments_dealership ON departments (dealership_id);
CREATE INDEX IF NOT EXISTS idx_departments_code ON departments (code);

-- Seed standard 5 operational departments
INSERT INTO departments (dealership_id, name, code)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Vehicle Sales', 'DEP-SLS'),
  ('00000000-0000-0000-0000-000000000001', 'Mechanical Workshop', 'DEP-MEC'),
  ('00000000-0000-0000-0000-000000000001', 'Body & Paint', 'DEP-BNP'),
  ('00000000-0000-0000-0000-000000000001', 'Spare Parts', 'DEP-PRT'),
  ('00000000-0000-0000-0000-000000000001', 'Accounts & Finance', 'DEP-ACC')
ON CONFLICT (dealership_id, code) DO NOTHING;

