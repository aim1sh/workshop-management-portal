-- Migration 004: Work orders, tasks, checklist, bay allocations

CREATE TABLE service_bays (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  bay_type    TEXT DEFAULT 'general',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT service_bays_unique UNIQUE (workshop_id, name)
);

CREATE TABLE work_orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id     UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  booking_id      UUID REFERENCES bookings(id),
  customer_id     UUID NOT NULL REFERENCES customers(id),
  vehicle_id      UUID NOT NULL REFERENCES vehicles(id),
  technician_id   UUID REFERENCES users(id),
  bay_id          UUID REFERENCES service_bays(id),
  status          TEXT NOT NULL DEFAULT 'checked_in',
  priority        TEXT NOT NULL DEFAULT 'normal',
  service_summary TEXT NOT NULL,
  customer_complaint TEXT,
  internal_notes  TEXT,
  odometer_in     INT,
  fuel_level      TEXT,
  due_at          TIMESTAMPTZ,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT work_orders_status_valid CHECK (
    status IN (
      'booked','checked_in','inspection','awaiting_approval',
      'ready_to_start','in_progress','waiting_for_parts',
      'quality_check','ready_for_pickup','delivered'
    )
  ),
  CONSTRAINT work_orders_priority_valid CHECK (
    priority IN ('low','normal','high','urgent')
  )
);

CREATE INDEX idx_work_orders_workshop ON work_orders (workshop_id);
CREATE INDEX idx_work_orders_customer ON work_orders (customer_id);
CREATE INDEX idx_work_orders_technician ON work_orders (technician_id);
CREATE INDEX idx_work_orders_status ON work_orders (workshop_id, status);

-- Work order status history
CREATE TABLE work_order_status_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  changed_by    UUID REFERENCES users(id),
  notes         TEXT,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wo_history ON work_order_status_history (work_order_id, changed_at DESC);

-- Work order tasks
CREATE TABLE work_order_tasks (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  service_id    UUID REFERENCES services(id),
  title         TEXT NOT NULL,
  description   TEXT,
  assigned_to   UUID REFERENCES users(id),
  labor_minutes INT NOT NULL DEFAULT 0,
  labor_rate    NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_completed  BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order    INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wo_tasks ON work_order_tasks (work_order_id);

-- Inspection checklist items
CREATE TABLE inspection_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  item_type     TEXT NOT NULL DEFAULT 'intake',
  label         TEXT NOT NULL,
  condition     TEXT NOT NULL DEFAULT 'not_assessed',
  is_checked    BOOLEAN NOT NULL DEFAULT FALSE,
  notes         TEXT,
  sort_order    INT NOT NULL DEFAULT 0,
  CONSTRAINT inspection_type_valid CHECK (item_type IN ('intake','completion')),
  CONSTRAINT inspection_condition_valid CHECK (
    condition IN ('not_assessed','good','needs_attention','urgent','not_applicable')
  )
);

CREATE INDEX idx_inspection_wo ON inspection_items (work_order_id);
