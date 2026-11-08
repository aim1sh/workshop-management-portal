-- Migration 003: Services catalog and bookings

CREATE TABLE service_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT service_categories_unique UNIQUE (workshop_id, name)
);

CREATE TABLE services (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id      UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  category_id      UUID REFERENCES service_categories(id),
  name             TEXT NOT NULL,
  description      TEXT,
  duration_minutes INT NOT NULL DEFAULT 60,
  base_price       NUMERIC(12,2) NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'active',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT services_status_valid CHECK (status IN ('active', 'archived')),
  CONSTRAINT services_price_positive CHECK (base_price >= 0),
  CONSTRAINT services_duration_positive CHECK (duration_minutes > 0)
);

CREATE INDEX idx_services_workshop ON services (workshop_id);

-- Bookings
CREATE TABLE bookings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  customer_id  UUID NOT NULL REFERENCES customers(id),
  vehicle_id   UUID NOT NULL REFERENCES vehicles(id),
  technician_id UUID REFERENCES users(id),
  service_id   UUID REFERENCES services(id),
  service_name TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 60,
  status       TEXT NOT NULL DEFAULT 'pending',
  source       TEXT NOT NULL DEFAULT 'manual',
  customer_notes TEXT,
  internal_notes TEXT,
  created_by   UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT bookings_status_valid CHECK (
    status IN ('pending','confirmed','checked_in','in_progress','completed','cancelled','no_show')
  )
);

CREATE INDEX idx_bookings_workshop ON bookings (workshop_id);
CREATE INDEX idx_bookings_customer ON bookings (customer_id);
CREATE INDEX idx_bookings_vehicle ON bookings (vehicle_id);
CREATE INDEX idx_bookings_technician ON bookings (technician_id);
CREATE INDEX idx_bookings_scheduled ON bookings (workshop_id, scheduled_at);

-- Booking status history
CREATE TABLE booking_status_history (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status  TEXT NOT NULL,
  changed_by UUID REFERENCES users(id),
  notes      TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_booking_history ON booking_status_history (booking_id, changed_at DESC);
