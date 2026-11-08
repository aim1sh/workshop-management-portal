-- Migration 002: Customers and vehicles

CREATE TABLE customers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  notes        TEXT,
  total_visits INT NOT NULL DEFAULT 0,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customers_name_notempty CHECK (char_length(full_name) > 0)
);

CREATE INDEX idx_customers_workshop ON customers (workshop_id);
CREATE INDEX idx_customers_phone ON customers (workshop_id, phone);
CREATE INDEX idx_customers_name ON customers USING gin(to_tsvector('simple', full_name));

CREATE TABLE vehicles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id      UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  make             TEXT NOT NULL,
  model            TEXT NOT NULL,
  year             SMALLINT,
  color            TEXT,
  registration     TEXT NOT NULL,
  vin              TEXT,
  fuel_type        TEXT,
  engine_size      TEXT,
  current_mileage_km INT,
  notes            TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vehicles_registration_workshop UNIQUE (workshop_id, registration),
  CONSTRAINT vehicles_year_range CHECK (year IS NULL OR (year >= 1900 AND year <= 2100))
);

CREATE INDEX idx_vehicles_workshop ON vehicles (workshop_id);
CREATE INDEX idx_vehicles_registration ON vehicles (workshop_id, registration);

-- Customer-vehicle ownership (many-to-many: one vehicle can have co-owners)
CREATE TABLE customer_vehicle_ownerships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  is_primary  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customer_vehicle_unique UNIQUE (customer_id, vehicle_id)
);

CREATE INDEX idx_cvo_customer ON customer_vehicle_ownerships (customer_id);
CREATE INDEX idx_cvo_vehicle ON customer_vehicle_ownerships (vehicle_id);

-- Mileage events (append-only history)
CREATE TABLE vehicle_mileage_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  mileage_km  INT NOT NULL,
  recorded_by UUID REFERENCES users(id),
  source      TEXT NOT NULL DEFAULT 'manual',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mileage_positive CHECK (mileage_km >= 0)
);

CREATE INDEX idx_mileage_vehicle ON vehicle_mileage_events (vehicle_id, recorded_at DESC);
