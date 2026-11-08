-- Migration 007: Employees, offers, redemptions, expenses, reviews, audit log

-- Employee profiles (extends workshop_memberships)
CREATE TABLE employee_profiles (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id UUID NOT NULL REFERENCES workshop_memberships(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id),
  workshop_id   UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  specialty     TEXT,
  phone         TEXT,
  hire_date     DATE,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT employee_profiles_membership_unique UNIQUE (membership_id),
  CONSTRAINT employee_profiles_status_valid CHECK (status IN ('active','inactive'))
);

CREATE INDEX idx_employee_profiles_workshop ON employee_profiles (workshop_id);

-- Offers
CREATE TABLE offers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  service_id      UUID REFERENCES services(id),
  discount_type   TEXT NOT NULL DEFAULT 'percentage',
  discount_value  NUMERIC(12,2) NOT NULL,
  max_redemptions INT,
  starts_at       TIMESTAMPTZ,
  ends_at         TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'draft',
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT offers_status_valid CHECK (
    status IN ('draft','pending_review','active','scheduled','paused','expired','rejected')
  ),
  CONSTRAINT offers_discount_type_valid CHECK (discount_type IN ('percentage','fixed')),
  CONSTRAINT offers_discount_positive CHECK (discount_value > 0),
  CONSTRAINT offers_percentage_max CHECK (discount_type != 'percentage' OR discount_value <= 100)
);

CREATE INDEX idx_offers_workshop ON offers (workshop_id);

-- Offer redemptions
CREATE TABLE offer_redemptions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id       UUID NOT NULL REFERENCES offers(id),
  workshop_id    UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  customer_id    UUID NOT NULL REFERENCES customers(id),
  booking_id     UUID REFERENCES bookings(id),
  reference      TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'validated',
  discount_applied NUMERIC(12,2) NOT NULL DEFAULT 0,
  idempotency_key TEXT,
  reserved_at    TIMESTAMPTZ,
  confirmed_at   TIMESTAMPTZ,
  reversed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT redemptions_status_valid CHECK (
    status IN ('validated','reserved','confirmed','reversed')
  ),
  CONSTRAINT redemptions_idempotency UNIQUE (workshop_id, idempotency_key),
  CONSTRAINT redemptions_reference_unique UNIQUE (workshop_id, reference)
);

CREATE INDEX idx_redemptions_offer ON offer_redemptions (offer_id);
CREATE INDEX idx_redemptions_customer ON offer_redemptions (customer_id);
CREATE INDEX idx_redemptions_workshop ON offer_redemptions (workshop_id);

-- Expenses
CREATE TABLE expense_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  CONSTRAINT expense_categories_unique UNIQUE (workshop_id, name)
);

CREATE TABLE expenses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  category_id  UUID REFERENCES expense_categories(id),
  reference    TEXT NOT NULL,
  description  TEXT NOT NULL,
  amount       NUMERIC(12,2) NOT NULL,
  expense_date DATE NOT NULL,
  status       TEXT NOT NULL DEFAULT 'recorded',
  notes        TEXT,
  recorded_by  UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT expenses_amount_positive CHECK (amount > 0),
  CONSTRAINT expenses_status_valid CHECK (status IN ('recorded','approved','rejected')),
  CONSTRAINT expenses_reference_workshop UNIQUE (workshop_id, reference)
);

CREATE INDEX idx_expenses_workshop ON expenses (workshop_id, expense_date DESC);

-- Reviews
CREATE TABLE reviews (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  customer_id  UUID REFERENCES customers(id),
  work_order_id UUID REFERENCES work_orders(id),
  rating       SMALLINT NOT NULL,
  review_text  TEXT,
  source       TEXT NOT NULL DEFAULT 'pitperks',
  status       TEXT NOT NULL DEFAULT 'published',
  response     TEXT,
  responded_at TIMESTAMPTZ,
  reviewed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT reviews_rating_range CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT reviews_status_valid CHECK (status IN ('published','hidden','flagged'))
);

CREATE INDEX idx_reviews_workshop ON reviews (workshop_id, reviewed_at DESC);

-- Audit log (append-only)
CREATE TABLE audit_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID REFERENCES workshops(id),
  user_id      UUID REFERENCES users(id),
  action       TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    UUID,
  before_state JSONB,
  after_state  JSONB,
  ip_address   INET,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_log_workshop ON audit_log (workshop_id, created_at DESC);
CREATE INDEX idx_audit_log_entity ON audit_log (entity_type, entity_id);

-- Workshop settings
CREATE TABLE workshop_settings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT workshop_settings_unique UNIQUE (workshop_id, key)
);

-- Migration tracking (self-referential for bootstrapping)
CREATE TABLE IF NOT EXISTS schema_migrations (
  migration TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
