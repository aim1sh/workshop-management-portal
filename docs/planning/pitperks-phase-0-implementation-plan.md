# PitPerks Phase 0 — Implementation Plan & Detailed Checklist
## Organization Hierarchy, Access Control, Confidentiality & Audit Foundation

**Document Reference**: `PP-PLAN-PHASE-0`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Parent Plan**: [`pitperks-dms-implementation-plan.md`](pitperks-dms-implementation-plan.md)  
**Requirements Traceability**: [`pitperks-dms-requirements-matrix.md`](pitperks-dms-requirements-matrix.md)  
**WBS Reference**: [`pitperks-dms-wbs.md`](pitperks-dms-wbs.md) (Areas A, B, and I)  
**Tracking Issue**: [#57](https://github.com/aim1sh/workshop-management-portal/issues/57)  
**Author**: Systems Analyst & Lead Architect  
**Status**: Ready for Implementation  

---

## 1. Executive Summary & Objective

Phase 0 establishes the bedrock operational architecture for the PitPerks platform. It transitions the application from a single-workshop prototype into a fully departmentalized dealership and workshop management system with robust security boundaries, granular role-based permissions, an encrypted document vault, and PostgreSQL-enforced immutable audit trails.

### Core Objectives
1. **Departmental Scoping**: Model the primary dealership organization and 5 core operational departments (`DEP-SLS`, `DEP-MEC`, `DEP-BNP`, `DEP-PRT`, `DEP-ACC`).
2. **Central Document Sequencing**: Deploy a race-condition-free, atomic document sequence generator for work orders, invoices, gate passes, receipts, and bookings.
3. **Production Authentication Hardening**: Eliminate all development authentication bypasses (`auth.js:27-40`), implement account lockout controls, and enforce secure JWT handling with cookie support.
4. **Normalized 7-Action RBAC**: Deploy a granular permissions engine supporting `View`, `Create`, `Edit`, `Approve`, `Export`, `Reverse`, and `Delete` across all system resources.
5. **Customer Confidentiality & KYC Vault**: Encrypt customer CNIC data and provide secure, access-audited document storage.
6. **Immutable PostgreSQL Audit Trail**: Enforce audit log immutability via database triggers preventing any row updates or deletions.
7. **Unified Approval Engine Foundation**: Deploy the central approval request table and workflow with database-level anti-self-approval enforcement.

---

## 2. Requirements Traceability Matrix (Phase 0)

| Requirement ID | Specification Description | Primary WBS Item | Target Deliverable / Component |
|---|---|---|---|
| `REQ-STR-01` | 5 distinct operational departments | `WBS-A.1.1` | Migration `009`, `departments` table |
| `REQ-STR-02` | Departmental document prefixes & sequences | `WBS-A.1.2` | Migration `010`, `sequence.js` service |
| `REQ-STR-03` | Cross-department data isolation | `WBS-A.1.1` | Middleware tenancy & department scoping |
| `REQ-STR-04` | Multi-department role assignments | `WBS-A.2.1` | Migration `011`, `/employees` admin UI |
| `REQ-STR-05` | Inter-departmental workflows | `WBS-I.1.1` | Migration `015`, approval workflow engine |
| `REQ-STR-06` | Centralized organization profile | `WBS-A.1.1` | `dealerships` table, `/settings/organization` |
| `REQ-RBAC-01` | Server-side role & permission validation | `WBS-B.1.1` | `backend/src/middleware/auth.js` |
| `REQ-RBAC-02` | Granular 7-action permission matrix | `WBS-A.2.1` | `role_permissions` table, `requirePermission` |
| `REQ-RBAC-03` | Sales department access isolation | `WBS-A.2.1` | Sales lead and booking route guards |
| `REQ-RBAC-04` | Service & Workshop role scoping | `WBS-A.2.1` | Mechanical work order route guards |
| `REQ-RBAC-05` | Body & Paint role scoping | `WBS-A.2.1` | B&P job card route guards |
| `REQ-RBAC-06` | Salesperson lead confidentiality | `WBS-B.2.1` | Lead ownership filter & document vault |
| `REQ-RBAC-07` | Parts storekeeper access scoping | `WBS-A.2.1` | Inventory requisition & issue guards |
| `REQ-RBAC-08` | Cashier shift & drawer scoping | `WBS-A.2.1` | Cashier terminal route guards |
| `REQ-RBAC-09` | Accounts ledger & journal scoping | `WBS-A.2.1` | General ledger route guards |
| `REQ-RBAC-10` | Director comprehensive visibility | `WBS-A.2.1` | Full bypass role definition |
| `REQ-RBAC-11` | Prohibition of ordinary user record deletion | `WBS-B.3.1` | Immutable triggers & route omissions |
| `REQ-RBAC-12` | External unauthorized access denial | `WBS-B.1.1` | Unauthenticated 401 & tenant 403 guards |
| `REQ-RBAC-13` | System Administrator staff console | `WBS-A.2.1` | `EmployeesAdminPage.tsx` |
| `REQ-AUD-01` | Append-only transaction audit logging | `WBS-B.3.1` | `audit_log` table & `audit.js` |
| `REQ-AUD-02` | Before and after value JSON diffing | `WBS-B.3.1` | `old_values` & `new_values` JSONB |
| `REQ-AUD-03` | User, timestamp, IP, and action capture | `WBS-B.3.1` | `auditLogger.log()` wrapper |
| `REQ-AUD-04` | Database trigger preventing audit tampering | `WBS-B.3.1` | Migration `014`, trigger function |
| `REQ-AUD-05` | Audit trail explorer & search UI | `WBS-B.3.1` | `AuditExplorerPage.tsx` |
| `REQ-SEC-01` | Customer CNIC encryption & privacy | `WBS-B.2.1` | AES-256 encryption / masked CNIC |
| `REQ-SEC-02` | Production authentication & password policy | `WBS-B.1.1` | Removal of dev fallback, Zod schema |
| `REQ-SEC-03` | Idle session timeout (15 minutes) | `WBS-B.1.1` | `useIdleTimeout.ts` hook (14m warn, 15m out) |
| `REQ-SEC-04` | Rate limiting & brute force protection | `WBS-B.1.1` | 5 failed attempts locks user for 15m |
| `REQ-APP-08` | Centralized approval request model | `WBS-I.1.1` | `approval_requests` table |
| `REQ-APP-09` | Segregation of duties (anti-self-approval) | `WBS-I.1.1` | DB check constraint + service check |
| `REQ-ADM-01` | Staff activation/deactivation lifecycle | `WBS-A.2.1` | Immediate token invalidation on deactivate |

---

## 3. Implementation Checklist by Work Pack

```mermaid
flowchart TD
    P1["Work Pack 0.1: Database Migrations (009–015)"] --> P2["Work Pack 0.2: Backend Services & Security Hardening"]
    P2 --> P3["Work Pack 0.3: Frontend Authentication & Admin UI"]
    P3 --> P4["Work Pack 0.4: Automated Test Verification & UAT"]
```

### Work Pack 0.1: Database Schema & Migration Foundation

- [ ] **Task 0.1.1: Organization & Departments (`009_dealership_and_departments.sql`)**
  - [ ] Create table `dealerships` (`id`, `name`, `code`, `ntn`, `strn`, `city`, `address`, `phone`, `email`, timestamps).
  - [ ] Seed default dealership `'00000000-0000-0000-0000-000000000001'` (matching existing test workshop).
  - [ ] Link `workshops` table via `dealership_id` foreign key.
  - [ ] Create table `departments` (`id`, `dealership_id`, `name`, `code`, `is_active`, `created_at`).
  - [ ] Seed standard departments: `DEP-SLS`, `DEP-MEC`, `DEP-BNP`, `DEP-PRT`, `DEP-ACC`.
- [ ] **Task 0.1.2: Central Document Sequences (`010_document_sequences.sql`)**
  - [ ] Create table `document_sequences` (`id`, `dealership_id`, `department_code`, `document_type`, `fiscal_year`, `last_number`, `prefix`, `updated_at`).
  - [ ] Add unique constraint `UNIQUE(dealership_id, department_code, document_type, fiscal_year)`.
  - [ ] Seed baseline 2026 sequences for bookings (`PP-SLS`), job cards (`PP-MEC`, `PP-BNP`), POs (`PP-PO`), receipts (`PP-REC`), and invoices (`PP-INV`).
- [ ] **Task 0.1.3: Normalized RBAC & Role Permissions (`011_normalized_rbac.sql`)**
  - [ ] Create table `roles` (`id`, `dealership_id`, `name`, `code`, `department_code`, `description`).
  - [ ] Create table `role_permissions` (`role_id`, `resource`, `can_view`, `can_create`, `can_edit`, `can_approve`, `can_export`, `can_reverse`, `can_delete`).
  - [ ] Alter `workshop_memberships` adding `department_id` and `role_id`.
  - [ ] Seed standard roles: Director, Administrator, Sales Manager, Salesperson, Service Manager, Service Advisor, Technician, B&P Manager, B&P Advisor, Parts Manager, Storekeeper, Accounts Manager, Cashier.
  - [ ] Seed default granular 7-action permission matrices for each role.
- [ ] **Task 0.1.4: Authentication Security Hardening (`012_auth_security_hardening.sql`)**
  - [ ] Alter table `users`: add `last_login_at`, `failed_login_attempts` (default 0), and `locked_until`.
  - [ ] Add index on `users(locked_until)`.
- [ ] **Task 0.1.5: Customer Document Vault & Encrypted CNIC (`013_customer_documents.sql`)**
  - [ ] Alter table `customers`: add `cnic_encrypted` and `cnic_masked`.
  - [ ] Create table `customer_documents` (`id`, `dealership_id`, `customer_id`, `document_type`, `file_name`, `storage_path`, `mime_type`, `file_size_bytes`, `uploaded_by`, `uploaded_at`).
  - [ ] Add indexes on `customer_id` and `dealership_id`.
- [ ] **Task 0.1.6: Immutable Audit Trail (`014_immutable_audit_log.sql`)**
  - [ ] Upgrade `audit_log`: add `dealership_id`, `department_code`, `old_values` (JSONB), `new_values` (JSONB).
  - [ ] Create PostgreSQL function `prevent_audit_log_tampering()`.
  - [ ] Attach `BEFORE UPDATE OR DELETE ON audit_log` trigger raising a compliance exception.
- [ ] **Task 0.1.7: Unified Approval Engine Table (`015_approval_engine.sql`)**
  - [ ] Create table `approval_requests` (`id`, `dealership_id`, `department_code`, `approval_category`, `reference_type`, `reference_id`, `requested_by`, `requested_amount`, `details_json`, `status`, `decided_by`, `decided_at`, `decision_reason`, timestamps).
  - [ ] Add check constraint `status IN ('pending', 'approved', 'rejected')`.
  - [ ] Add check constraint enforcing segregation of duties: `CHECK (decided_by IS NULL OR decided_by <> requested_by)`.

---

### Work Pack 0.2: Backend Services, Middleware & Security Hardening

- [ ] **Task 0.2.1: Authentication Middleware Hardening**
  - [ ] File: [`backend/src/middleware/auth.js`](../../backend/src/middleware/auth.js)
  - [ ] Remove dev bypass lines 27–40 where unauthenticated requests fell back to default owner.
  - [ ] Enforce Bearer token or HttpOnly cookie presence; return HTTP 401 Unauthorized with standard `WWW-Authenticate` header.
  - [ ] Inject `req.dealershipId` and `req.departmentId` from user's active membership into `req`.
  - [ ] Implement `requireRole(roleCodes)` and update `requirePermission(resource, action)` for 7-action matrix.
  - [ ] Build test token generator utility (`test/helpers/authHelper.js`) so tests authenticate reliably without insecure server bypasses.
- [ ] **Task 0.2.2: Brute-Force Protection & Password Schema**
  - [ ] File: [`backend/src/modules/auth/auth.routes.js`](../../backend/src/modules/auth/auth.routes.js)
  - [ ] Check `locked_until > NOW()` on login attempt; return HTTP 423 Locked with remaining time.
  - [ ] On incorrect password, increment `failed_login_attempts`. If $\ge 5$, set `locked_until = NOW() + INTERVAL '15 minutes'`.
  - [ ] On successful login, reset `failed_login_attempts = 0`, clear `locked_until`, and set `last_login_at = NOW()`.
  - [ ] Enforce password complexity via Zod on registration/reset (min 8 chars, 1 uppercase, 1 number, 1 special symbol).
- [ ] **Task 0.2.3: Central Document Sequencing Engine**
  - [ ] File: `backend/src/shared/sequence.js`
  - [ ] Implement `getNextSequence(dealershipId, departmentCode, docType, client)` executing `SELECT ... FOR UPDATE` inside the active transaction.
  - [ ] Increment `last_number` atomically and format string: `${prefix}-${year}-${String(nextNum).padStart(4, '0')}`.
- [ ] **Task 0.2.4: Immutable Audit Logger Service**
  - [ ] File: `backend/src/shared/audit.js`
  - [ ] Upgrade logger to accept `{ dealershipId, departmentCode, userId, action, entityType, entityId, oldValues, newValues, ipAddress }`.
  - [ ] Implement helper to compute shallow JSON delta between `before` and `after` states.
  - [ ] Ensure audit writing is non-blocking with transaction failure guarantees where mandated.
- [ ] **Task 0.2.5: Document Vault & Storage Adapter**
  - [ ] File: `backend/src/shared/storage.js`
  - [ ] Implement local disk storage adapter with SHA-256 hashed file paths under `backend/storage/vault/`.
  - [ ] Restrict file types: `application/pdf`, `image/jpeg`, `image/png`. Max size: 10 MB.
  - [ ] Encrypt sensitive customer CNICs using AES-256-GCM.
- [ ] **Task 0.2.6: Unified Approval Engine Service**
  - [ ] File: `backend/src/shared/approvalEngine.js`
  - [ ] Implement `requestApproval({ dealershipId, departmentCode, category, referenceType, referenceId, requestedBy, requestedAmount, details })`.
  - [ ] Implement `decideApproval({ approvalId, decidedBy, decision, reason })`.
  - [ ] Verify `decidedBy !== requestedBy`; reject with HTTP 403 if self-approval is attempted.
- [ ] **Task 0.2.7: New API Route Modules**
  - [ ] `backend/src/modules/organization/organization.routes.js`:
    - `GET /api/organization/departments`: List active departments.
    - `PATCH /api/organization`: Update organization profile (Director/Admin only).
  - [ ] `backend/src/modules/admin/users.routes.js`:
    - `GET /api/admin/users`: List users with department, role, and permission breakdown.
    - `POST /api/admin/users`: Create user with bcrypt password and assign department/role.
    - `PATCH /api/admin/users/:id`: Update role, permissions, or toggle `is_active`.
    - Revoke all sessions in `refresh_sessions` upon deactivation.
  - [ ] `backend/src/modules/documents/documents.routes.js`:
    - `POST /api/documents/upload`: Multipart upload with authorization check.
    - `GET /api/documents/:id`: Serves file only to authorized owner/manager; audits access in `audit_log`.
  - [ ] `backend/src/modules/activity/audit.routes.js`:
    - `GET /api/activity/audit-trail`: Paginated search with filters (department, user, entity, date range).
    - Exclude all `POST`, `PUT`, `PATCH`, `DELETE` methods.
  - [ ] `backend/src/modules/approvals/approvals.routes.js`:
    - `GET /api/approvals`: Filter pending and past requests.
    - `POST /api/approvals/:id/decide`: Submit approve/reject decision with mandatory reason.

---

### Work Pack 0.3: Frontend Authentication, Session & Administration UI

- [ ] **Task 0.3.1: API Client Token & Expiration Handling**
  - [ ] File: [`frontend/src/api/client.ts`](../../frontend/src/api/client.ts)
  - [ ] Update `fetchBackendApi` to attach stored access token (`Authorization: Bearer <token>`) and send `credentials: 'include'`.
  - [ ] Add global 401 response interceptor clearing cached user state and redirecting to `/login`.
- [ ] **Task 0.3.2: Dedicated Login Experience**
  - [ ] File: `frontend/src/pages/Auth/LoginPage.tsx`
  - [ ] Build PitPerks branded login form with email, password, error alerts, and remember-me option.
  - [ ] Add `/login` route in `frontend/src/App.tsx`.
  - [ ] Create `AuthGuard.tsx` component protecting all private application routes.
- [ ] **Task 0.3.3: Idle Session Timeout Listener**
  - [ ] File: `frontend/src/hooks/useIdleTimeout.ts`
  - [ ] Track user activity across mouse, touch, and keyboard events.
  - [ ] At 14 minutes: display 60-second modal warning: *"Your session will expire in 60 seconds due to inactivity. Click to stay logged in."*
  - [ ] At 15 minutes: trigger automatic logout, clear tokens, and redirect to `/login?reason=timeout`.
- [ ] **Task 0.3.4: Top Navigation Department Indicator & Switcher**
  - [ ] File: `frontend/src/components/layout/Header.tsx`
  - [ ] Display active department badge (e.g. `[Mechanical Workshop]`, `[Vehicle Sales]`).
  - [ ] For multi-department users (Director, Accounts Manager), provide dropdown to switch active department context.
- [ ] **Task 0.3.5: Departmental Staff & RBAC Admin Console**
  - [ ] File: `frontend/src/pages/Settings/EmployeesAdminPage.tsx`
  - [ ] Replace static table with live data from `GET /api/admin/users`.
  - [ ] Build User Modal: assign Department and Role (`Advisor`, `Technician`, `Storekeeper`, `Cashier`, `Manager`, `Director`).
  - [ ] Build Permission Editor Modal: interactive 7-action permission matrix per module with Save action.
  - [ ] Deactivation button with immediate confirmation dialog.
- [ ] **Task 0.3.6: Immutable Audit Trail Explorer**
  - [ ] File: `frontend/src/pages/Activity/AuditExplorerPage.tsx`
  - [ ] Searchable log table with filters: Date Range, Department, User, Action, Entity Type.
  - [ ] Interactive JSON Diff Modal: side-by-side view comparing `old_values` (red) vs `new_values` (green).
  - [ ] Confirm complete absence of delete/edit buttons in the interface.
- [ ] **Task 0.3.7: Centralized Pending Approvals Workspace**
  - [ ] File: `frontend/src/pages/Approvals/ApprovalsPage.tsx`
  - [ ] Display cards for pending requests (booking cancellations, discounts, reversals, stock adjustments).
  - [ ] Decision modal requiring mandatory reason text (min 10 characters) before enabling Approve/Reject buttons.

---

### Work Pack 0.4: Automated Test Verification & Demonstration

- [ ] **Task 0.4.1: Authentication & RBAC Test Suite**
  - [ ] File: `backend/test/auth-rbac.test.js`
  - [ ] Test 1: Unauthenticated request to `/api/overview` returns HTTP 401.
  - [ ] Test 2: User with `technician` role attempting to call `PATCH /api/organization` returns HTTP 403 Forbidden.
  - [ ] Test 3: Account lockout triggers after 5 incorrect password submissions.
  - [ ] Test 4: Deactivating a user immediately rejects their subsequent API requests.
- [ ] **Task 0.4.2: Document Sequence Concurrency Test**
  - [ ] File: `backend/test/sequence.test.js`
  - [ ] Fire 50 concurrent sequence generation requests using `Promise.all`.
  - [ ] Assert that exactly 50 distinct sequential numbers are generated with zero duplicates and zero gaps.
- [ ] **Task 0.4.3: PostgreSQL Audit Immutability Test**
  - [ ] File: `backend/test/audit-immutability.test.js`
  - [ ] Test 1: `UPDATE audit_log SET action = 'tampered' WHERE id = ...` raises exception and aborts.
  - [ ] Test 2: `DELETE FROM audit_log WHERE id = ...` raises exception and aborts.
- [ ] **Task 0.4.4: Segregation-of-Duties Approval Test**
  - [ ] File: `backend/test/approvals.test.js`
  - [ ] User A creates approval request. User A attempts to decide the request $\rightarrow$ HTTP 403 Forbidden.
  - [ ] User B (Manager) decides the request $\rightarrow$ HTTP 200 OK.
- [ ] **Task 0.4.5: Scenario Verification**
  - [ ] Verify `TEST-SCN-05` (Confidentiality & Cross-Salesperson Access Denial).
  - [ ] Verify `TEST-SCN-06` (Audit Immutability & Tamper Resistance).
  - [ ] Verify `TEST-SCN-08` (Unauthenticated & Cross-Tenant Access Denial).
- [ ] **Task 0.4.6: End-to-End Build Verification**
  - [ ] `npm test` passes 100%.
  - [ ] `npm run test:backend` passes 100%.
  - [ ] `cd frontend && npm run build` compiles with zero errors.

---

## 4. Technical Specifications & Database DDL

### 4.1 New Database Tables Schema

```mermaid
erDiagram
    DEALERSHIPS ||--o{ DEPARTMENTS : contains
    DEALERSHIPS ||--o{ DOCUMENT_SEQUENCES : configures
    DEALERSHIPS ||--o{ ROLES : defines
    ROLES ||--o{ ROLE_PERMISSIONS : specifies
    USERS ||--o{ WORKSHOP_MEMBERSHIPS : holds
    DEPARTMENTS ||--o{ WORKSHOP_MEMBERSHIPS : assigns
    ROLES ||--o{ WORKSHOP_MEMBERSHIPS : grants
    USERS ||--o{ APPROVAL_REQUESTS : requests
    USERS ||--o{ APPROVAL_REQUESTS : decides
    DEALERSHIPS ||--o{ AUDIT_LOG : scopes
```

#### Table: `dealerships`
```sql
CREATE TABLE dealerships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  code        TEXT UNIQUE,
  ntn         TEXT,
  strn        TEXT,
  city        TEXT,
  address     TEXT,
  phone       TEXT,
  email       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### Table: `departments`
```sql
CREATE TABLE departments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  code          TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT departments_dealership_code_unique UNIQUE (dealership_id, code)
);
```

#### Table: `document_sequences`
```sql
CREATE TABLE document_sequences (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  department_code TEXT NOT NULL,
  document_type   TEXT NOT NULL,
  fiscal_year     INT NOT NULL,
  last_number     BIGINT NOT NULL DEFAULT 0,
  prefix          TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doc_sequences_unique UNIQUE (dealership_id, department_code, document_type, fiscal_year)
);
```

#### Table: `roles` and `role_permissions`
```sql
CREATE TABLE roles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  code            TEXT NOT NULL,
  department_code TEXT,
  description     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT roles_dealership_code_unique UNIQUE (dealership_id, code)
);

CREATE TABLE role_permissions (
  role_id    UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  resource   TEXT NOT NULL,
  can_view   BOOLEAN NOT NULL DEFAULT FALSE,
  can_create BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit   BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve BOOLEAN NOT NULL DEFAULT FALSE,
  can_export BOOLEAN NOT NULL DEFAULT FALSE,
  can_reverse BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (role_id, resource)
);
```

#### Table: `customer_documents`
```sql
CREATE TABLE customer_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id   UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  customer_id     UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  document_type   TEXT NOT NULL,
  file_name       TEXT NOT NULL,
  storage_path    TEXT NOT NULL,
  mime_type       TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  uploaded_by     UUID REFERENCES users(id),
  uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### Table: `approval_requests`
```sql
CREATE TABLE approval_requests (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id     UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  department_code   TEXT NOT NULL,
  approval_category TEXT NOT NULL,
  reference_type    TEXT NOT NULL,
  reference_id      UUID NOT NULL,
  requested_by      UUID NOT NULL REFERENCES users(id),
  requested_amount  NUMERIC(14, 2),
  details_json      JSONB NOT NULL DEFAULT '{}',
  status            TEXT NOT NULL DEFAULT 'pending',
  decided_by        UUID REFERENCES users(id),
  decided_at        TIMESTAMPTZ,
  decision_reason   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_approval_status CHECK (status IN ('pending', 'approved', 'rejected')),
  CONSTRAINT chk_segregation_of_duties CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
```

#### PostgreSQL Immutability Trigger on `audit_log`
```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_tampering()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Financial Compliance: Audit log records are immutable and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON audit_log;
CREATE TRIGGER trg_audit_log_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_tampering();
```

---

## 5. Execution Phasing & Pull Request Strategy

To maintain codebase stability and ensure each increment can be thoroughly reviewed by `@aim1sh`, Phase 0 is delivered across **4 distinct PRs**:

| Pull Request | Scope | Primary Files | Verification Target |
|---|---|---|---|
| **PR 1: Database Migrations** | Schema migrations `009` through `015`, default seeds, and triggers | `backend/src/db/migrations/009*.sql` to `015*.sql` | `node src/db/migrate.js status` passes; tables and triggers verified |
| **PR 2: Security & Backend Services** | Auth hardening, rate limiting, sequence engine, audit diffing, approval engine | `backend/src/middleware/auth.js`, `backend/src/shared/*` | `npm run test:backend` passing with auth token helpers |
| **PR 3: Backend API Endpoints** | Organization, Admin Users, Documents, Audit Explorer, Approvals routes | `backend/src/modules/*` | Route integration tests passing with 401/403 coverage |
| **PR 4: Frontend UI & E2E Verification** | Login page, idle timeout, staff RBAC admin, audit explorer, approvals center | `frontend/src/pages/*`, `frontend/src/api/client.ts` | Frontend build passes; manual verification by `@aim1sh` |

---

## 6. Verification Commands

```bash
# 1. Run migrations and inspect status
cd backend && node src/db/migrate.js up && node src/db/migrate.js status

# 2. Run backend test suite
npm run test:backend

# 3. Run frontend unit tests
npm test

# 4. Build frontend production bundle
cd frontend && npm run build
```
