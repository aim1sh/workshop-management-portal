-- Operational cashier records. Existing invoice and payment history remains in place.
ALTER TABLE work_orders ADD COLUMN job_reference TEXT;
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY workshop_id ORDER BY created_at DESC, id) + 2037 AS number
  FROM work_orders
)
UPDATE work_orders w SET job_reference = 'WO-' || numbered.number FROM numbered WHERE numbered.id = w.id;
CREATE UNIQUE INDEX work_orders_job_reference ON work_orders (workshop_id, job_reference) WHERE job_reference IS NOT NULL;

CREATE TABLE cash_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  code TEXT NOT NULL CHECK (length(trim(code)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (workshop_id, code)
);

-- Extend the canonical Phase 1 shift table; do not recreate or replace it.
ALTER TABLE cashier_sessions
  ADD COLUMN workshop_id UUID REFERENCES workshops(id),
  ADD COLUMN register_id UUID REFERENCES cash_registers(id),
  ADD COLUMN register_name TEXT,
  ADD COLUMN cashier_name TEXT,
  ADD COLUMN business_name TEXT;

-- Only infer a historical workshop where there is exactly one possible match.
-- Ambiguous legacy shifts are left for reviewed reconciliation.
WITH single_workshop AS (
  SELECT dealership_id, (array_agg(id ORDER BY id))[1] AS id
  FROM workshops GROUP BY dealership_id HAVING count(*) = 1
)
UPDATE cashier_sessions s
SET workshop_id = w.id, business_name = w.name, cashier_name = u.full_name,
    register_name = s.terminal_id
FROM single_workshop sw JOIN workshops w ON w.id = sw.id, users u
WHERE s.dealership_id = sw.dealership_id AND u.id = s.cashier_id
  AND s.workshop_id IS NULL;

CREATE UNIQUE INDEX cashier_one_open_register ON cashier_sessions (register_id)
  WHERE register_id IS NOT NULL AND status = 'open';
CREATE INDEX cashier_session_history ON cashier_sessions (workshop_id, opened_at DESC);

CREATE TABLE cashier_closings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES cashier_sessions(id),
  revision INT NOT NULL CHECK (revision > 0),
  counted_cash NUMERIC(12,2) NOT NULL CHECK (counted_cash >= 0),
  expected_cash NUMERIC(12,2) NOT NULL,
  variance NUMERIC(12,2) GENERATED ALWAYS AS (counted_cash - expected_cash) STORED,
  totals JSONB NOT NULL,
  denominations JSONB,
  reason TEXT,
  submitted_by UUID NOT NULL REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approval_id UUID UNIQUE REFERENCES approval_requests(id),
  UNIQUE (session_id, revision),
  CHECK (counted_cash = expected_cash OR length(trim(coalesce(reason, ''))) >= 10)
);

CREATE TABLE pos_checkout_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  invoice_id UUID NOT NULL REFERENCES invoices(id),
  session_id UUID NOT NULL REFERENCES cashier_sessions(id),
  cashier_id UUID NOT NULL REFERENCES users(id),
  receipt_number TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  remaining_balance NUMERIC(12,2) NOT NULL CHECK (remaining_balance >= 0),
  snapshot JSONB NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workshop_id, receipt_number)
);
CREATE INDEX cashier_receipt_history ON pos_checkout_receipts (workshop_id, issued_at DESC);
CREATE INDEX cashier_receipt_invoice ON pos_checkout_receipts (invoice_id);
CREATE INDEX cashier_receipt_session ON pos_checkout_receipts (session_id);

ALTER TABLE payments
  ADD COLUMN receipt_id UUID REFERENCES pos_checkout_receipts(id),
  ADD COLUMN cash_tendered NUMERIC(12,2),
  ADD COLUMN cash_change NUMERIC(12,2),
  ADD CONSTRAINT payment_receipt_tender_valid CHECK (
    receipt_id IS NULL OR
    (payment_method = 'cash' AND cash_tendered IS NOT NULL AND cash_change IS NOT NULL
      AND cash_change >= 0 AND cash_tendered - cash_change = amount AND reference_num IS NULL) OR
    (payment_method <> 'cash' AND cash_tendered IS NULL AND cash_change IS NULL
      AND length(trim(coalesce(reference_num, ''))) > 0)
  );
CREATE INDEX payment_receipt_link ON payments (receipt_id);
CREATE INDEX payment_external_ref_lookup ON payments (workshop_id, payment_method, lower(reference_num))
  WHERE reference_num IS NOT NULL;

CREATE TABLE cashier_pending_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  invoice_id UUID NOT NULL REFERENCES invoices(id),
  session_id UUID NOT NULL REFERENCES cashier_sessions(id),
  cashier_id UUID NOT NULL REFERENCES users(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('card','bank_transfer','cheque','other')),
  external_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  receipt_id UUID UNIQUE REFERENCES pos_checkout_receipts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_by UUID REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  reason TEXT
);
CREATE INDEX cashier_pending_invoice ON cashier_pending_payments (invoice_id) WHERE status = 'pending';
CREATE INDEX cashier_pending_session ON cashier_pending_payments (session_id) WHERE status = 'pending';

CREATE TABLE cashier_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  requested_by UUID NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('refund','reversal','cash_in','cash_out')),
  payment_id UUID REFERENCES payments(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  supporting_reference TEXT NOT NULL,
  approval_id UUID UNIQUE REFERENCES approval_requests(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((payment_id IS NOT NULL) = (kind IN ('refund','reversal')))
);
CREATE INDEX cashier_request_payment ON cashier_requests (payment_id);

CREATE TABLE cashier_effects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  session_id UUID NOT NULL REFERENCES cashier_sessions(id),
  request_id UUID NOT NULL UNIQUE REFERENCES cashier_requests(id),
  applied_by UUID NOT NULL REFERENCES users(id),
  execution_reference TEXT,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX cashier_effect_session ON cashier_effects (session_id);

CREATE TABLE cashier_operations (
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  actor_id UUID NOT NULL REFERENCES users(id),
  request_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  result JSONB NOT NULL,
  PRIMARY KEY (workshop_id, actor_id, request_key)
);

-- Three cash/settlement asset classes and the offset accounts for cashier journals.
CREATE TABLE finance_cashier_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
INSERT INTO finance_cashier_accounts (code, name) VALUES
  ('1010', 'Cash on hand / safe'),
  ('1011', 'Cash drawer'),
  ('1020', 'Bank clearing'),
  ('1021', 'Card clearing'),
  ('1022', 'Other tender clearing'),
  ('1100', 'Accounts receivable'),
  ('5090', 'Cash short / over');

-- A row is one balanced, positive double-entry posting. Multi-tender receipts use one row per tender.
CREATE TABLE finance_cashier_journal (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id),
  session_id UUID NOT NULL REFERENCES cashier_sessions(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('payment','refund','reversal','cash_in','cash_out','closing_variance')),
  source_id UUID NOT NULL,
  invoice_id UUID REFERENCES invoices(id),
  debit_account TEXT NOT NULL REFERENCES finance_cashier_accounts(code),
  credit_account TEXT NOT NULL REFERENCES finance_cashier_accounts(code),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  posted_by UUID NOT NULL REFERENCES users(id),
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (debit_account <> credit_account),
  UNIQUE (source_type, source_id)
);
CREATE INDEX finance_cashier_journal_history ON finance_cashier_journal (workshop_id, posted_at DESC);

CREATE FUNCTION protect_cashier_posted_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    IF OLD.receipt_id IS NULL THEN
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      IF NEW.receipt_id IS NULL THEN RETURN NEW; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Posted cashier records are immutable';
END;
$$;
CREATE TRIGGER cashier_payment_immutable BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION protect_cashier_posted_record();
CREATE TRIGGER pos_checkout_receipt_immutable BEFORE UPDATE OR DELETE ON pos_checkout_receipts
  FOR EACH ROW EXECUTE FUNCTION protect_cashier_posted_record();
CREATE TRIGGER cashier_effect_immutable BEFORE UPDATE OR DELETE ON cashier_effects
  FOR EACH ROW EXECUTE FUNCTION protect_cashier_posted_record();
CREATE TRIGGER cashier_journal_immutable BEFORE UPDATE OR DELETE ON finance_cashier_journal
  FOR EACH ROW EXECUTE FUNCTION protect_cashier_posted_record();

CREATE FUNCTION provision_cashier_workshop(target_workshop UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE target_dealership UUID;
BEGIN
  SELECT dealership_id INTO target_dealership FROM workshops WHERE id = target_workshop;
  INSERT INTO cash_registers (workshop_id, code, name) VALUES (target_workshop, 'REG-01', 'Main register')
    ON CONFLICT (workshop_id, code) DO NOTHING;
  INSERT INTO roles (dealership_id, name, code, department_code, description, is_system)
    SELECT target_dealership, 'POS Cashier', 'pos_cashier', 'DEP-ACC', 'Cashier with direct parts checkout at configured prices', TRUE
    WHERE EXISTS (SELECT 1 FROM roles WHERE dealership_id = target_dealership AND code = 'cashier')
    ON CONFLICT (dealership_id, code) DO NOTHING;
  INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export)
    SELECT r.id, p.resource, p.can_view, p.can_create, p.can_edit, p.can_approve, p.can_export FROM roles r
    JOIN (VALUES
      ('cashier',          'counter_sales',       FALSE, TRUE,  FALSE, FALSE, FALSE),
      ('cashier',          'cashier',             TRUE,  TRUE,  TRUE,  FALSE, FALSE),
      ('cashier',          'cashier_corrections', TRUE,  TRUE,  FALSE, FALSE, FALSE),
      ('cashier',          'cashier_movements',   TRUE,  TRUE,  FALSE, FALSE, FALSE),
      ('pos_cashier',      'cashier',             TRUE,  TRUE,  TRUE,  FALSE, FALSE),
      ('pos_cashier',      'invoices',            TRUE,  FALSE, FALSE, FALSE, FALSE),
      ('pos_cashier',      'payments',            TRUE,  TRUE,  FALSE, FALSE, FALSE),
      ('pos_cashier',      'counter_sales',       FALSE, TRUE,  FALSE, FALSE, FALSE),
      ('pos_cashier',      'cashier_corrections', TRUE,  TRUE,  FALSE, FALSE, FALSE),
      ('pos_cashier',      'cashier_movements',   TRUE,  TRUE,  FALSE, FALSE, FALSE),
      ('accounts_manager', 'cashier',             TRUE,  FALSE, FALSE, FALSE, FALSE),
      ('accounts_manager', 'cashier_corrections', TRUE,  FALSE, FALSE, TRUE,  FALSE),
      ('accounts_manager', 'cashier_movements',   TRUE,  FALSE, FALSE, TRUE,  FALSE),
      ('accounts_manager', 'cashier_review',      TRUE,  FALSE, FALSE, TRUE,  TRUE),
      ('accounts_manager', 'approvals',           TRUE,  FALSE, FALSE, TRUE,  FALSE),
      ('storekeeper',      'counter_sales',       FALSE, TRUE,  FALSE, FALSE, FALSE)
    ) AS p(role_code, resource, can_view, can_create, can_edit, can_approve, can_export)
    ON p.role_code = r.code WHERE r.dealership_id = target_dealership
    ON CONFLICT (role_id, resource) DO NOTHING;
END;
$$;

SELECT provision_cashier_workshop(id) FROM workshops;
