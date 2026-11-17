# PitPerks Management System — Work Breakdown Structure (WBS) & Implementation Checklists

**Document Reference**: `PP-DMS-WBS-001`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Reference Document**: Features informed by *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"*  
**Baseline Commit**: `f81de37` on branch `main`  
**Author**: Delivery Lead & Software Architect  
**Product Governance**: `@aim1sh` (Product Owner)  
**Status**: Formal Baseline with Confirmed Product Identity  

---

## 1. WBS Architecture & Contributor Assignment Guide

This Work Breakdown Structure (WBS) is organized into 11 modules (**Areas A through K**), decomposing the complete DMS scope into assignable work packages and atomic, verifiable tasks.

### Hierarchy Standard
- **Module** (e.g., `WBS-A`: Shared Foundation & Administration)
  - **Capability** (e.g., `WBS-A.1`: Dealership & Department Organization)
    - **Work Package** (e.g., `WBS-A.1.1`: Dealership & Department Hierarchy Schema & API)
      - **Task** (e.g., `[ ] TASK-A.1.1.1: Migration 009: Dealerships and Departments`)

### Work Package Contract
Each assignable work package includes:
1. **Metadata**: Stable ID, Linked Requirements (`REQ-*`), Linked GitHub Issues.
2. **User Outcome & Scope**: Practical dealership capability unlocked.
3. **Frontend Layer**: Pages, forms, inputs, validations, feedback states.
4. **Backend Layer**: Endpoints, business invariants, error handling.
5. **Database Layer**: Tables, migrations, foreign keys, triggers.
6. **RBAC & Approvals**: Permitted roles, approval gates, audit events.
7. **Dependencies & Integration**: Prerequisites and downstream consumers.
8. **Verification & Acceptance**: Concrete CLI test and verifiable criteria.
9. **Staffing & Effort**: Suggested engineer skill, effort estimate (Story Points / Engineering Days), assumptions.

---

## 2. Area A: Shared Foundation and Administration

### Capability A.1: Dealership & Department Organization

#### `WBS-A.1.1`: Dealership and Department Organizational Hierarchy
- **Linked Requirements**: `REQ-STR-01` to `REQ-STR-06`, `REQ-SEC-04`
- **Existing Issues**: #3, #21
- **User Outcome**: Establishes primary organization entity with 5 distinct operational departments (Sales, Mechanical Workshop, Body & Paint, Spare Parts, Accounts & Finance), providing baseline data scoping for all transactions.
- **Frontend Layer**:
  - Administration settings view (`/settings/organization`) displaying dealership profile, NTN/STRN, address, operating hours, and active departments.
  - Department switcher badge in top header for authorized multi-department users (Director, Accounts).
- **Backend Layer**:
  - `GET /api/organization/departments`: List active departments.
  - `PATCH /api/organization`: Update dealership profile (Director only).
  - Middleware: Scopes all incoming requests to active `dealershipId` and validates `departmentId` headers.
- **Database Layer**:
  - Create table `dealerships` (`id`, `name`, `code`, `ntn`, `strn`, `city`, `address`, `phone`, `email`, `created_at`).
  - Create table `departments` (`id`, `dealership_id`, `name`, `code`, `is_active`, `created_at`).
  - Migration `009_dealership_and_departments.sql`. Seed default organization and standard 5 departments.
- **Roles & Permissions**:
  - `view`: All authenticated staff.
  - `edit`: System Administrator, Director only.
  - Audit Event: `UPDATE_DEALERSHIP_PROFILE`.
- **Dependencies**: None. Fundamental prerequisite for all modules.
- **Verification Criteria**:
  - Querying `GET /api/organization/departments` returns 5 departments with correct codes (`DEP-SLS`, `DEP-MEC`, `DEP-BNP`, `DEP-PRT`, `DEP-ACC`).
- **Staffing & Effort**: Backend Engineer (Mid/Senior) | 2–3 Days (3 SP) | *Assumes PostgreSQL connection pool remains healthy.*

##### Implementation Checklist
- [ ] `TASK-A.1.1.1`: Create migration `009_dealership_and_departments.sql` with table definitions and foreign keys.
- [ ] `TASK-A.1.1.2`: Seed default organization record and 5 core department records.
- [ ] `TASK-A.1.1.3`: Create `backend/src/modules/organization/organization.routes.js` with validated endpoints.
- [ ] `TASK-A.1.1.4`: Update `auth.js` middleware to inject `req.dealershipId` and `req.departmentId`.
- [ ] `TASK-A.1.1.5`: Build Organization Settings UI component in `frontend/src/pages/Settings/OrganizationTab.tsx`.
- [ ] `TASK-A.1.1.6`: Add backend automated integration tests for organization scoping in `test/organization.test.js`.

---

#### `WBS-A.1.2`: Central Document Sequencing Engine
- **Linked Requirements**: `REQ-MEC-04`, `REQ-CSH-06`, `REQ-SLS-05`, `REQ-PRT-02`
- **Existing Issues**: #5, #14
- **User Outcome**: Generates strictly sequential, immutable document reference numbers per department and fiscal year with configurable prefixes (e.g., `PP-SLS-2026-0001`, `PP-MEC-2026-0001`, `PP-BNP-2026-0001`, `PP-REC-2026-0001`, `PP-PO-2026-0001` or `[ORG]-...`).
- **Frontend Layer**: Read-only display of generated reference numbers on forms, tables, and printable vouchers.
- **Backend Layer**:
  - Atomic sequence generator service `backend/src/shared/sequence.js` using PostgreSQL `FOR UPDATE` lock or dedicated database sequence per department/document type.
  - Prevents race conditions and gaps under concurrent check-ins or sales bookings.
- **Database Layer**:
  - Create table `document_sequences` (`id`, `dealership_id`, `department_code`, `document_type`, `fiscal_year`, `last_number`, `prefix`, `updated_at`).
  - Constraint: `UNIQUE(dealership_id, department_code, document_type, fiscal_year)`.
- **Roles & Permissions**: System internal service. No direct external write access.
- **Dependencies**: `WBS-A.1.1`.
- **Verification Criteria**:
  - Parallel generation test running 50 concurrent requests yields 50 distinct sequential IDs with 0 duplicates or missing numbers.
- **Staffing & Effort**: Backend Engineer (Senior) | 1.5–2 Days (2 SP) | *Requires strict transaction locking.*

##### Implementation Checklist
- [ ] `TASK-A.1.2.1`: Create migration `010_document_sequences.sql` with unique sequence configuration.
- [ ] `TASK-A.1.2.2`: Implement `getNextSequence(dealershipId, docType, client)` utility supporting transactional locks.
- [ ] `TASK-A.1.2.3`: Write unit concurrency test verifying 50 parallel invocations produce sequential values.
- [ ] `TASK-A.1.2.4`: Integrate sequence engine into work order, invoice, sales booking, and receipt generators.

---

### Capability A.2: Staff Accounts & Permission Administration

#### `WBS-A.2.1`: Departmental Staff Account Management & RBAC Admin Console
- **Linked Requirements**: `REQ-RBAC-01`, `REQ-RBAC-02`, `REQ-ADM-01`, `REQ-RBAC-13`
- **Existing Issues**: #14, #47
- **User Outcome**: Administrator can invite, assign, and manage employee accounts, binding them to specific departments and configuring granular action permissions.
- **Frontend Layer**:
  - Upgraded `/employees` page with tabs: All Staff, By Department, Roles & Permissions.
  - Staff modal: Full name, official email, phone, department selector, role selector, active/inactive toggle.
  - Interactive permissions matrix editor: 7 checkboxes per module (View, Create, Edit, Approve, Export, Reverse, Delete).
- **Backend Layer**:
  - `GET /api/admin/users`: List users with department and permission breakdown.
  - `POST /api/admin/users`: Create user with bcrypt password and assign department membership.
  - `PATCH /api/admin/users/:id`: Update role, department, permissions, or toggle `is_active`.
  - Disabling an account immediately invalidates active refresh tokens and sessions.
- **Database Layer**:
  - Create table `dealership_roles` (`id`, `name`, `code`, `department_code`, `description`).
  - Create table `role_permissions` (`role_id`, `resource`, `can_view`, `can_create`, `can_edit`, `can_approve`, `can_export`, `can_reverse`, `can_delete`).
  - Migration `011_normalized_rbac.sql`.
- **Roles & Permissions**:
  - System Administrator, Director only.
  - Audit Event: `USER_CREATED`, `USER_DEACTIVATED`, `PERMISSIONS_MODIFIED`.
- **Dependencies**: `WBS-A.1.1`.
- **Verification Criteria**:
  - Deactivating a user immediately prevents login and returns 401 on next authenticated API call.
- **Staffing & Effort**: Full-Stack Engineer | 3–4 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-A.2.1.1`: Create migration `011_normalized_rbac.sql` for roles, permissions, and department linkages.
- [ ] `TASK-A.2.1.2`: Implement backend endpoints `GET/POST/PATCH /api/admin/users` with Zod validation.
- [ ] `TASK-A.2.1.3`: Implement session revocation logic in `auth.routes.js` when user is deactivated.
- [ ] `TASK-A.2.1.4`: Replace mock Directory table on `/employees` with live `EmployeesAdminPage.tsx`.
- [ ] `TASK-A.2.1.5`: Build modal for assigning 7-action permission matrix per resource.
- [ ] `TASK-A.2.1.6`: Add automated test proving deactivated employee cannot execute authenticated requests.

---

## 3. Area B: Identity, Access Control, and Confidential Documents

### Capability B.1: Authentication Hardening & Department Scoping

#### `WBS-B.1.1`: Production Authentication Hardening & Insecure Fallback Removal
- **Linked Requirements**: `REQ-RBAC-01`, `REQ-SEC-02`, `REQ-SEC-04`
- **Existing Issues**: #1, #2, #3, #4
- **User Outcome**: Eliminates all development authentication bypasses, requiring legitimate credentials, validating JWT tokens strictly, and timing out idle sessions.
- **Frontend Layer**:
  - Dedicated `/login` route with clean Dealership branded UI.
  - Idle timer component displaying 60-second warning modal after 14 minutes of inactivity before auto-logout.
- **Backend Layer**:
  - Remove `auth.js:27-40` dev fallback defaulting to owner.
  - Enforce password complexity check on registration and change.
  - Validate access token on every request; return 401 with `WWW-Authenticate` header on expiration.
- **Database Layer**:
  - Add `last_login_at`, `failed_login_attempts`, `locked_until` columns to `users` table.
  - Migration `012_auth_security_hardening.sql`.
- **Roles & Permissions**: Public login endpoint with rate limiting (max 5 attempts per minute per IP).
- **Dependencies**: `WBS-A.2.1`.
- **Verification Criteria**:
  - Attempting to query `/api/overview` without Bearer token returns 401 Unauthorized in all environments.
- **Staffing & Effort**: Backend Engineer (Security) | 2 Days (3 SP).

##### Implementation Checklist
- [ ] `TASK-B.1.1.1`: Remove lines 27-40 of `backend/src/middleware/auth.js` (dev fallback removal).
- [ ] `TASK-B.1.1.2`: Add password complexity schema in `backend/src/modules/auth/auth.routes.js`.
- [ ] `TASK-B.1.1.3`: Implement login brute-force lockout (5 failed attempts locks account for 15 minutes).
- [ ] `TASK-B.1.1.4`: Build dedicated `frontend/src/pages/Auth/LoginPage.tsx` with form validation.
- [ ] `TASK-B.1.1.5`: Implement idle session timeout listener hook `useIdleTimeout.ts` (15m limit).
- [ ] `TASK-B.1.1.6`: Write test verifying 401 response when token is missing or expired.

---

### Capability B.2: Confidential Document Management & CNIC Protection

#### `WBS-B.2.1`: Secure Document Vault & Customer CNIC Protection Service
- **Linked Requirements**: `REQ-SEC-01`, `REQ-SLS-07`, `REQ-SCN-05`, `REQ-SCN-08`
- **Existing Issues**: #2, #4
- **User Outcome**: Customer CNIC numbers and scanned documents (CNIC, booking orders, delivery contracts) are stored securely with access logging and strict row-level authorization.
- **Frontend Layer**:
  - Encrypted CNIC input component with format masking (`XXXXX-XXXXXXX-X`).
  - Document upload and attachment preview component with authorization check before rendering.
- **Backend Layer**:
  - `POST /api/documents/upload`: Multipart file upload storing file in encrypted private directory or S3 bucket.
  - `GET /api/documents/:id`: Serves file only if requesting user owns the sales lead, is Sales Manager, or Director.
  - Logs every document access event in `audit_log` with user ID, timestamp, and document ID.
- **Database Layer**:
  - Create table `customer_documents` (`id`, `customer_id`, `document_type`, `file_name`, `storage_path`, `mime_type`, `file_size_bytes`, `uploaded_by`, `uploaded_at`).
  - Add AES-256 encrypted column `cnic_encrypted` to `customers` table.
  - Migration `013_customer_documents.sql`.
- **Roles & Permissions**:
  - Salesperson: Own assigned customers only.
  - Sales Manager, Director: All dealership customers.
  - Cross-salesperson access returns 403 Forbidden and triggers security audit event.
- **Dependencies**: `WBS-B.1.1`.
- **Verification Criteria**:
  - Salesperson A attempting to download document of customer assigned to Salesperson B receives 403 Forbidden.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-B.2.1.1`: Create migration `013_customer_documents.sql` with encrypted CNIC and document storage metadata.
- [ ] `TASK-B.2.1.2`: Implement encrypted storage adapter `backend/src/shared/storage.js` with secure filename hashing.
- [ ] `TASK-B.2.1.3`: Implement `POST /api/documents/upload` and `GET /api/documents/:id` with ownership authorization.
- [ ] `TASK-B.2.1.4`: Implement CNIC input component `frontend/src/components/ui/CnicInput.tsx`.
- [ ] `TASK-B.2.1.5`: Build `CustomerDocumentsWidget.tsx` for viewing and uploading attachments on Customer/Booking views.
- [ ] `TASK-B.2.1.6`: Write test proving cross-salesperson document access denial and audit log generation.

---

### Capability B.3: Tamper-Proof Audit Trail

#### `WBS-B.3.1`: Immutable Audit Trail Engine & State Diff Logger
- **Linked Requirements**: `REQ-AUD-01` to `REQ-AUD-05`, `REQ-SCN-06`
- **Existing Issues**: #4
- **User Outcome**: Dealership maintains an immutable, append-only record of all critical transactions, capturing before-and-after values, approvals, reversals, and security events.
- **Frontend Layer**:
  - Audit Trail Explorer view (`/admin/audit-logs`) with search by user, entity type, action, and date range.
  - Interactive JSON diff modal displaying prior vs. updated values with color highlights.
- **Backend Layer**:
  - `auditLogger.log({ userId, role, department, action, entityType, entityId, oldValues, newValues, ipAddress })`.
  - Disallow any `UPDATE` or `DELETE` API endpoints on audit data.
- **Database Layer**:
  - Upgrade table `audit_log` with columns `old_values` (JSONB), `new_values` (JSONB), `department_code`, `ip_address`.
  - PostgreSQL trigger: `BEFORE UPDATE OR DELETE ON audit_log RAISE EXCEPTION 'Audit records are immutable';`.
  - Migration `014_immutable_audit_log.sql`.
- **Roles & Permissions**:
  - Read: Director, External Auditor only.
  - Write: System internal append-only.
- **Dependencies**: `WBS-A.1.1`.
- **Verification Criteria**:
  - Executing `DELETE FROM audit_log` via SQL command raises an exception and fails to delete rows.
- **Staffing & Effort**: Backend Engineer | 2 Days (3 SP).

##### Implementation Checklist
- [ ] `TASK-B.3.1.1`: Create migration `014_immutable_audit_log.sql` adding structured diff columns and PostgreSQL immutability trigger.
- [ ] `TASK-B.3.1.2`: Refactor `backend/src/shared/audit.js` to automatically calculate shallow diffs on entities.
- [ ] `TASK-B.3.1.3`: Wire audit logging to bookings, vehicle allocations, invoices, stock adjustments, and approvals.
- [ ] `TASK-B.3.1.4`: Implement `GET /api/activity/audit-trail` with filtering and pagination.
- [ ] `TASK-B.3.1.5`: Build Audit Explorer UI in `frontend/src/pages/Activity/AuditExplorerPage.tsx`.
- [ ] `TASK-B.3.1.6`: Write integration test verifying that PostgreSQL rejects updates and deletions on `audit_log`.

---

## 4. Area C: Accounts and Finance

### Capability C.1: General Ledger Core & Chart of Accounts

#### `WBS-C.1.1`: Double-Entry General Ledger Engine & Standard Chart of Accounts
- **Linked Requirements**: `REQ-ACC-01`, `REQ-ACC-04`, `REQ-ACC-05`, `REQ-ACC-10`
- **Existing Issues**: #32, #33
- **User Outcome**: Accounts Department can record, balance, and view all dealership financial activities in a structured double-entry ledger with standard Chart of Accounts.
- **Frontend Layer**:
  - General Ledger browser (`/accounts/general-ledger`) with account hierarchy and running balances.
  - Journal Entry creation form (`/accounts/journal-entries/new`) with dynamic multi-row debit/credit inputs and live balance validation.
- **Backend Layer**:
  - `POST /api/accounts/journal-entries`: Create manual journal entry with strict invariant: $\sum \text{Debit} = \sum \text{Credit}$.
  - `GET /api/accounts/chart-of-accounts`: Retrieve account tree.
  - `GET /api/accounts/trial-balance`: Generate trial balance for any date range and department.
- **Database Layer**:
  - Create table `chart_of_accounts` (`id`, `dealership_id`, `account_code`, `account_name`, `account_type`, `department_code`, `is_active`).
  - Create table `journal_entries` (`id`, `dealership_id`, `entry_number`, `entry_date`, `department_code`, `reference_type`, `reference_id`, `narration`, `created_by`, `posted_at`).
  - Create table `journal_lines` (`id`, `entry_id`, `account_id`, `debit_amount`, `credit_amount`, `description`).
  - Check constraint: `debit_amount >= 0 AND credit_amount >= 0 AND (debit_amount > 0 OR credit_amount > 0)`.
  - Migration `015_general_ledger_engine.sql`. Seed proposed 3S Dealership Chart of Accounts template (subject to Accounts Manager review; no OEM standard was provided in reference spec).
- **Roles & Permissions**:
  - Accounts Manager: Full access.
  - Cashier: No access to General Ledger journal entry creation.
  - Audit Event: `JOURNAL_ENTRY_POSTED`.
- **Dependencies**: `WBS-A.1.1`, `WBS-A.1.2`.
- **Verification Criteria**:
  - Submitting a journal entry where debits do not equal credits is rejected with HTTP 422 Unprocessable Entity.
- **Staffing & Effort**: Full-Stack Engineer (Senior / Accounting Lead) | 4–5 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-C.1.1.1`: Create migration `015_general_ledger_engine.sql` with Chart of Accounts, Journal Entries, and Lines.
- [ ] `TASK-C.1.1.2`: Seed proposed 3S Dealership Chart of Accounts template (Assets, Liabilities, Equity, Revenue, COGS, Expenses; subject to finance sign-off).
- [ ] `TASK-C.1.1.3`: Implement transactional posting service `backend/src/modules/accounts/ledgerService.js`.
- [ ] `TASK-C.1.1.4`: Implement validation middleware rejecting unbalanced journal entries.
- [ ] `TASK-C.1.1.5`: Build Chart of Accounts & GL Explorer in `frontend/src/pages/Accounts/GeneralLedgerPage.tsx`.
- [ ] `TASK-C.1.1.6`: Build Journal Entry creation form with real-time balancing in `frontend/src/pages/Accounts/NewJournalEntryPage.tsx`.
- [ ] `TASK-C.1.1.7`: Write automated tests validating double-entry invariants and trial balance calculation.

---

### Capability C.2: Operating Expenses & Payables Management

#### `WBS-C.2.1`: Dealership Operating Expense & Vendor Payable Workflow
- **Linked Requirements**: `REQ-ACC-01`, `REQ-ACC-02`, `REQ-APP-03`
- **Existing Issues**: #10, #31
- **User Outcome**: Track dealership operational expenses (utilities, tools, marketing, tea/hospitality) with department allocation, vendor invoice linkage, and approval routing.
- **Frontend Layer**:
  - Expense register view (`/expenses`) with filter by department, category, and approval status.
  - Expense creation modal: Department, category, vendor, bill number, amount, payment method, tax deduction, receipt attachment.
- **Backend Layer**:
  - `POST /api/expenses`: Submit expense claim; automatically routes to pending approval if amount exceeds PKR 25,000.
  - `POST /api/expenses/:id/approve`: Approves expense and triggers automatic GL posting:
    - $\text{Debit: Operating Expense Account (5xxx)}$
    - $\text{Credit: Cash/Bank or Accounts Payable (2xxx)}$
- **Database Layer**:
  - Enhance table `expenses` with `department_code`, `vendor_id`, `approval_status`, `approved_by`, `journal_entry_id`.
  - Migration `016_expenses_and_payables.sql`.
- **Roles & Permissions**:
  - Create: Department Heads, Accounts.
  - Approve: Accounts Manager (up to PKR 50k), Director (unlimited).
- **Dependencies**: `WBS-C.1.1`.
- **Verification Criteria**:
  - Creating an expense of PKR 30,000 sets status to `pending_approval` and does not post to the ledger until approved.
- **Staffing & Effort**: Full-Stack Engineer | 2.5–3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-C.2.1.1`: Create migration `016_expenses_and_payables.sql` linking expenses to departments and journal entries.
- [ ] `TASK-C.2.1.2`: Implement backend endpoints `POST /api/expenses` and `POST /api/expenses/:id/approve`.
- [ ] `TASK-C.2.1.3`: Implement automatic ledger posting handler for approved expenses.
- [ ] `TASK-C.2.1.4`: Connect `ExpensesPage.tsx` to live backend API, replacing legacy mock row data.
- [ ] `TASK-C.2.1.5`: Build expense approval drawer with voucher preview.
- [ ] `TASK-C.2.1.6`: Write test validating threshold-based approval routing and ledger posting.

---

### Capability C.3: Financial Reporting & Trial Balance

#### `WBS-C.3.1`: Financial Statements & Management Reporting Engine
- **Linked Requirements**: `REQ-ACC-06`, `REQ-DIR-06`, `REQ-REP-05`
- **Existing Issues**: #33, #35
- **User Outcome**: Generates real-time Trial Balance, Departmental Profit & Loss Statements, Balance Sheets, and Customer/Vendor Subledger Statements.
- **Frontend Layer**:
  - Financial Statements view (`/accounts/reports`) with selector for Trial Balance, P&L, and Balance Sheet.
  - Department filter pills: All, Sales, Mechanical, B&P, Parts, Admin.
  - Export buttons for Excel (.xlsx) and printable PDF.
- **Backend Layer**:
  - `GET /api/accounts/reports/trial-balance`: Sums debits and credits per active account code for period.
  - `GET /api/accounts/reports/profit-and-loss`: Computes Net Revenue, COGS, Gross Margin, Operating Expenses, Net Operating Profit.
  - `GET /api/accounts/reports/subledger/:partyId`: Customer/vendor ledger statement with running balance.
- **Database Layer**: Read-only aggregations on `journal_lines`, `journal_entries`, `chart_of_accounts`.
- **Roles & Permissions**: Accounts Manager, Director only.
- **Dependencies**: `WBS-C.1.1`.
- **Verification Criteria**:
  - Trial balance total debits exactly equal total credits across all generated date ranges.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-C.3.1.1`: Implement financial report aggregation queries in `backend/src/modules/accounts/reportingService.js`.
- [ ] `TASK-C.3.1.2`: Build endpoints `GET /api/accounts/reports/trial-balance` and `profit-and-loss`.
- [ ] `TASK-C.3.1.3`: Build Financial Statements UI in `frontend/src/pages/Accounts/FinancialReportsPage.tsx`.
- [ ] `TASK-C.3.1.4`: Implement Excel and PDF statement export generators.
- [ ] `TASK-C.3.1.5`: Write test verifying financial statements match underlying journal entries.

---

## 5. Area D: Cashier within Accounts and Finance

### Capability D.1: Cashier Sessions & Drawer Control

#### `WBS-D.1.1`: Cashier Shift Session Management & Daily Opening
- **Linked Requirements**: `REQ-CSH-01`, `REQ-CSH-02`, `REQ-CSH-03`
- **Existing Issues**: #32
- **User Outcome**: Cashier opens daily shift by counting and declaring opening physical cash on hand, locking transactions to an active cashier session.
- **Frontend Layer**:
  - Cashier Terminal view (`/cashier/terminal`). If no active session, prompts with "Open Cashier Shift" modal.
  - Opening modal: Opening Cash Amount, Terminal Name, Note, Confirmation.
- **Backend Layer**:
  - `POST /api/cashier/sessions/open`: Creates session; ensures cashier has no other open session.
  - Middleware: Verifies active session before processing any cash receipt or payment.
- **Database Layer**:
  - Create table `cashier_sessions` (`id`, `dealership_id`, `cashier_id`, `opened_at`, `closed_at`, `opening_cash`, `expected_cash`, `actual_cash`, `discrepancy`, `status`, `reconciled_by`).
  - Migration `017_cashier_management.sql`.
- **Roles & Permissions**: Cashier role only.
- **Dependencies**: `WBS-C.1.1`.
- **Verification Criteria**:
  - Processing a payment without an open cashier session returns 422 with message "No active cashier shift found".
- **Staffing & Effort**: Full-Stack Engineer | 2 Days (3 SP).

##### Implementation Checklist
- [ ] `TASK-D.1.1.1`: Create migration `017_cashier_management.sql` for cashier sessions and receipts.
- [ ] `TASK-D.1.1.2`: Implement backend endpoints `POST /api/cashier/sessions/open` and `GET /api/cashier/sessions/current`.
- [ ] `TASK-D.1.1.3`: Build Cashier Terminal shell in `frontend/src/pages/Cashier/CashierTerminalPage.tsx`.
- [ ] `TASK-D.1.1.4`: Implement Shift Opening modal and session status banner.
- [ ] `TASK-D.1.1.5`: Write test ensuring only one active shift can exist per cashier at a time.

---

### Capability D.2: Receipt Processing & Payment Instruments

#### `WBS-D.2.1`: Multi-Source Money Receipt Issuance & Instrument Tracking
- **Linked Requirements**: `REQ-CSH-04`, `REQ-CSH-05`, `REQ-CSH-06`, `REQ-CSH-07`
- **Existing Issues**: #32
- **User Outcome**: Cashier processes receipts against vehicle sales bookings, service invoices, parts counter sales, and customer advances, issuing sequential official money receipts.
- **Frontend Layer**:
  - "New Receipt" modal on Cashier Terminal.
  - Payer search (Customer / Vehicle / Job Card / Sales Booking).
  - Payment instrument selector: Cash, Pay Order, Bank Draft, IBFT / Online Transfer, Credit/Debit Card.
  - Instrument fields: Cheque/PO Number, Bank Name, Branch, Transaction Reference.
  - Printable official money receipt voucher with QR code verification.
- **Backend Layer**:
  - `POST /api/cashier/receipts`: Transactionally records payment, updates invoice/booking balance, generates sequential receipt number, and posts double-entry GL journal entry:
    - $\text{Debit: Cash Drawer (1011) or In-Transit Bank Account (1012)}$
    - $\text{Credit: Accounts Receivable / Customer Advance (1050 / 2020)}$
- **Database Layer**:
  - Create table `cashier_receipts` (`id`, `session_id`, `receipt_number`, `receipt_date`, `payer_id`, `department_code`, `source_type`, `source_id`, `amount`, `payment_method`, `instrument_reference`, `bank_name`, `status`, `created_by`).
  - Constraint: `UNIQUE(receipt_number)`.
- **Roles & Permissions**:
  - Create: Cashier.
  - Edit/Delete: Prohibited. Receipts are strictly immutable once posted.
- **Dependencies**: `WBS-A.1.2`, `WBS-D.1.1`, `WBS-C.1.1`.
- **Verification Criteria**:
  - Posted receipt immediately appears in Cashier session totals and customer outstanding balance is decremented.
- **Staffing & Effort**: Full-Stack Engineer | 3–4 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-D.2.1.1`: Create schema tables and triggers for immutable receipts in migration `017`.
- [ ] `TASK-D.2.1.2`: Implement backend endpoint `POST /api/cashier/receipts` inside atomic transaction.
- [ ] `TASK-D.2.1.3`: Integrate sequence engine to generate sequential receipt numbers (`PP-REC-2026-XXXX`).
- [ ] `TASK-D.2.1.4`: Implement automatic GL journal posting for every receipt.
- [ ] `TASK-D.2.1.5`: Build Receipt Creation form and printable voucher component `frontend/src/components/vouchers/MoneyReceiptVoucher.tsx`.
- [ ] `TASK-D.2.1.6`: Write test verifying that receipt submission updates customer balance and ledger simultaneously.

---

### Capability D.3: Reversals, Shift Closing & Reconciliation

#### `WBS-D.3.1`: Daily Cash Reconciliation, Shift Closing & Controlled Reversals
- **Linked Requirements**: `REQ-CSH-08`, `REQ-CSH-09`, `REQ-CSH-10`, `REQ-CSH-11`
- **Existing Issues**: #32
- **User Outcome**: Cashier reconciles physical cash, submits shift closing, and flags discrepancies. Authorized managers can execute controlled reversals with complete audit trail.
- **Frontend Layer**:
  - "Close Shift" reconciliation screen displaying calculated system receipts, payments, and expected cash.
  - Cash Denomination Counter input table (PKR 5000, 1000, 500, 100, 50 notes; software-house operational recommendation to streamline daily physical counting).
  - Reversal request dialog requiring reason, original receipt reference, and manager authorization.
- **Backend Layer**:
  - `POST /api/cashier/sessions/close`: Computes expected cash, records physical count, flags discrepancy, closes session.
  - `POST /api/cashier/receipts/:id/reverse`: Gated by Accounts Manager role; checks `requester_id != approver_id`; generates reversing journal entry.
- **Database Layer**:
  - Create table `cashier_reversals` (`id`, `receipt_id`, `reason`, `requested_by`, `approved_by`, `reversed_at`, `journal_entry_id`).
- **Roles & Permissions**:
  - Reversal Approval: Accounts Manager, Director only. Cashier cannot approve.
  - Audit Event: `CASHIER_SHIFT_CLOSED`, `RECEIPT_REVERSED`.
- **Dependencies**: `WBS-D.2.1`.
- **Verification Criteria**:
  - Executing a receipt reversal restores the original invoice balance, marks receipt as `reversed`, and leaves original receipt record intact.
- **Staffing & Effort**: Full-Stack Engineer | 2.5–3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-D.3.1.1`: Implement endpoint `POST /api/cashier/sessions/close` with denomination tally validation.
- [ ] `TASK-D.3.1.2`: Implement endpoint `POST /api/cashier/receipts/:id/reverse` with segregation-of-duties check.
- [ ] `TASK-D.3.1.3`: Build Cashier Closing modal with denomination calculator in `frontend/src/pages/Cashier/ShiftCloseModal.tsx`.
- [ ] `TASK-D.3.1.4`: Build Reversal Request & Approval dialog.
- [ ] `TASK-D.3.1.5`: Write test proving cashier cannot self-approve a reversal request.

---

## 6. Area E: Parts and Inventory

### Capability E.1: Parts Master & Multi-Store Locations

#### `WBS-E.1.1`: Parts Master Catalog & Multi-Location Bin Architecture
- **Linked Requirements**: `REQ-PRT-01`, `REQ-PRT-05`, `REQ-PRT-08`
- **Existing Issues**: #11, #44
- **User Outcome**: Manage comprehensive spare parts catalog with OEM codes, categories, pricing, multiple physical warehouse stores, and bin locations.
- **Frontend Layer**:
  - Upgraded Parts Inventory view (`/inventory`) with store filter tabs: Main Store, Workshop Dispensing, B&P Paint Store.
  - Part Detail view showing SKU, part category, on-hand across locations, reorder thresholds, and location rack/shelf/bin.
- **Backend Layer**:
  - `GET /api/inventory/parts`: List parts with aggregated and per-location quantities.
  - `POST /api/inventory/parts`: Create SKU with validation preventing duplicate part numbers.
  - `PATCH /api/inventory/parts/:id`: Update descriptions, prices, or reorder levels.
- **Database Layer**:
  - Create table `inventory_locations` (`id`, `dealership_id`, `name`, `code`, `type`).
  - Create table `part_location_stocks` (`part_id`, `location_id`, `quantity_on_hand`, `bin_location`).
  - Migration `018_parts_multi_location.sql`.
- **Roles & Permissions**: Parts Manager, Storekeeper.
- **Dependencies**: `WBS-A.1.1`.
- **Verification Criteria**:
  - Part quantity is maintained independently per physical store location.
- **Staffing & Effort**: Full-Stack Engineer | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-E.1.1.1`: Create migration `018_parts_multi_location.sql` with multi-store locations and bin allocations.
- [ ] `TASK-E.1.1.2`: Seed default store locations (Main Store `LOC-MAIN`, Workshop Staging `LOC-MEC`, Paint Store `LOC-BNP`).
- [ ] `TASK-E.1.1.3`: Implement backend endpoints `GET/POST/PATCH /api/inventory/parts` with multi-location joins.
- [ ] `TASK-E.1.1.4`: Refactor `frontend/src/pages/Inventory/InventoryPage.tsx` to support location tabs and bin indicators.
- [ ] `TASK-E.1.1.5`: Build Add/Edit Part dialog supporting OEM codes and initial stock location.
- [ ] `TASK-E.1.1.6`: Write test validating that stock counts aggregate accurately across multiple stores.

---

### Capability E.2: Purchasing, Receiving & Valuation

#### `WBS-E.2.1`: Supplier Purchase Orders, Goods Receipt (GRN) & WAC Valuation
- **Linked Requirements**: `REQ-PRT-02`, `REQ-PRT-09`, `REQ-PRT-12`, `REQ-PRT-14`
- **Existing Issues**: #11, #12
- **User Outcome**: Create Purchase Orders to parts distributors or local suppliers, receive shipments via Goods Receipt Notes (GRN), and dynamically update Weighted Average Cost.
- **Frontend Layer**:
  - Purchase Orders view (`/purchase-orders`) with status badges (Draft, Issued, Partially Received, Completed, Cancelled).
  - GRN Receiving screen: Input received quantities, reject damaged items, enter supplier invoice number and shipping charges.
- **Backend Layer**:
  - `POST /api/inventory/goods-receipt`: Increases on-hand stock in target store, calculates new Weighted Average Cost:
    $$\text{WAC}_{\text{new}} = \frac{(\text{Qty}_{\text{current}} \times \text{Cost}_{\text{current}}) + (\text{Qty}_{\text{received}} \times \text{Cost}_{\text{received}})}{\text{Qty}_{\text{current}} + \text{Qty}_{\text{received}}}$$
  - Generates Accounts Payable entry and inventory journal posting:
    - $\text{Debit: Spare Parts Inventory Asset (1070)}$
    - $\text{Credit: Accounts Payable / Vendor Liability (2010)}$
- **Database Layer**:
  - Create table `goods_receipt_notes` (`id`, `grn_number`, `purchase_order_id`, `supplier_id`, `received_at`, `invoice_reference`, `total_amount`, `journal_entry_id`).
  - Create table `goods_receipt_lines` (`grn_id`, `part_id`, `quantity_received`, `unit_cost`).
  - Migration `019_purchasing_and_grn.sql`.
- **Roles & Permissions**: Parts Manager, Accounts Manager.
- **Dependencies**: `WBS-E.1.1`, `WBS-C.1.1`.
- **Verification Criteria**:
  - Receiving parts via GRN immediately adjusts parts average unit cost according to the WAC formula.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 4 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-E.2.1.1`: Create migration `019_purchasing_and_grn.sql` for GRNs and receiving lines.
- [ ] `TASK-E.2.1.2`: Implement WAC calculation service in `backend/src/modules/inventory/valuationService.js`.
- [ ] `TASK-E.2.1.3`: Implement backend endpoint `POST /api/inventory/goods-receipt` with transactional inventory and GL updates.
- [ ] `TASK-E.2.1.4`: Build GRN receiving interface in `frontend/src/pages/PurchaseOrders/ReceiveGoodsModal.tsx`.
- [ ] `TASK-E.2.1.5`: Write test verifying WAC adjustment on receipt of goods at different price points.

---

### Capability E.3: Job Card Issuance & Adjustments

#### `WBS-E.3.1`: Direct Job Card Parts Issuance, Returns & Approval-Gated Adjustments
- **Linked Requirements**: `REQ-PRT-03`, `REQ-PRT-06`, `REQ-PRT-11`, `REQ-APP-05`
- **Existing Issues**: #7, #11
- **User Outcome**: Storekeeper dispenses parts against approved Mechanical or B&P Job Cards, decrementing inventory and attaching cost to the repair invoice. Discrepancies require formal manager approval.
- **Frontend Layer**:
  - Parts Requisition & Dispensing modal on Job Card view.
  - Stock Adjustment modal on Inventory view requiring reason, current count, counted quantity, and manager approval sign-off.
- **Backend Layer**:
  - `POST /api/inventory/issue-to-job`: Decrements stock in Workshop Staging store; links issued part to `work_order_id`.
  - `POST /api/inventory/adjustments`: Creates pending adjustment; requires Parts Manager / Director approval to apply.
- **Database Layer**:
  - Add `work_order_id` foreign key and `job_department` column to `stock_movements`.
  - Create table `stock_adjustments` (`id`, `part_id`, `location_id`, `system_quantity`, `actual_quantity`, `reason`, `requested_by`, `approved_by`, `status`, `journal_entry_id`).
  - Migration `020_job_parts_issuance.sql`.
- **Roles & Permissions**:
  - Issue: Storekeeper.
  - Adjust Approval: Parts Manager, Director.
- **Dependencies**: `WBS-E.1.1`, `WBS-F.1.1`.
- **Verification Criteria**:
  - Issuing 2 oil filters against Job Card `JC-MEC-001` reduces on-hand stock by 2 and adds line items to the work order invoice.
- **Staffing & Effort**: Full-Stack Engineer | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-E.3.1.1`: Create migration `020_job_parts_issuance.sql` linking stock movements to job cards.
- [ ] `TASK-E.3.1.2`: Implement backend endpoint `POST /api/inventory/issue-to-job` with negative stock prevention check.
- [ ] `TASK-E.3.1.3`: Implement backend endpoints `POST /api/inventory/adjustments` and `approve`.
- [ ] `TASK-E.3.1.4`: Build Job Card Parts Requisition dialog in `frontend/src/pages/WorkOrders/PartsRequisitionModal.tsx`.
- [ ] `TASK-E.3.1.5`: Build Stock Adjustment dialog in `frontend/src/pages/Inventory/StockAdjustmentModal.tsx`.
- [ ] `TASK-E.3.1.6`: Write test validating negative stock prevention and approval workflow on adjustments.

---

## 7. Area F: Mechanical Service

### Capability F.1: Vehicle Check-in & Customer Profiles

#### `WBS-F.1.1`: Customer & Vehicle Profile Management with Asynchronous Search
- **Linked Requirements**: `REQ-MEC-01`, `REQ-MEC-02`, `REQ-MEC-03`, `REQ-ADM-03`
- **Existing Issues**: #9, #50
- **User Outcome**: Fast customer check-in with debounced asynchronous auto-completion on registration plate or phone number, pre-filling customer and vehicle records in <90 seconds.
- **Frontend Layer**:
  - Upgraded `NewWorkOrderPage.tsx` with asynchronous `react-select` for customer phone/name and registration plate.
  - Auto-fills vehicle model, VIN, engine number, year, customer name, and contact details upon selection.
- **Backend Layer**:
  - `GET /api/vehicles/search?q=`: Fast indexed search by plate, VIN, or customer phone.
  - Updates customer `total_visits` and records vehicle odometer reading event.
- **Database Layer**:
  - Add indexes: `CREATE INDEX idx_vehicles_plate ON vehicles (registration);`, `CREATE INDEX idx_customers_phone ON customers (phone);`.
  - Migration `021_customer_vehicle_search_optimization.sql`.
- **Roles & Permissions**: Service Advisor, B&P Advisor, Cashier.
- **Dependencies**: `WBS-A.1.1`.
- **Verification Criteria**:
  - Entering `ISB-9988` loads vehicle and owner data into form in <300ms without manual retyping.
- **Staffing & Effort**: Frontend & Backend Engineers | 2 Days (3 SP).

##### Implementation Checklist
- [ ] `TASK-F.1.1.1`: Add trigram/B-tree indexes on vehicle plate, VIN, and customer phone in migration `021`.
- [ ] `TASK-F.1.1.2`: Implement debounced search endpoint `GET /api/vehicles/autocomplete` in `vehicles.routes.js`.
- [ ] `TASK-F.1.1.3`: Implement async auto-completion in `NewWorkOrderPage.tsx` using `react-select/async`.
- [ ] `TASK-F.1.1.4`: Verify keyboard accessibility (Tab, Enter, Arrow keys) operates seamlessly.
- [ ] `TASK-F.1.1.5`: Write test proving duplicate customer creation is avoided during intake.

---

### Capability F.2: Job Cards & Floor Operations

#### `WBS-F.2.1`: Mechanical Job Card Lifecycle & Technician Bay Allocation
- **Linked Requirements**: `REQ-MEC-04`, `REQ-MEC-05`, `REQ-MEC-08`, `REQ-MEC-11`
- **Existing Issues**: #8, #37, #49
- **User Outcome**: Full lifecycle tracking of Mechanical Job Cards from Check-In through Diagnosis, Estimate Approval, Parts Staging, Bay Execution, Quality Control, and Ready for Handover.
- **Frontend Layer**:
  - Workboard Kanban view (`/workboard`) filtered by Mechanical Department bays.
  - Job Card detail page (`/work-orders/:id`) with tabbed sections: Overview, Labor Operations, Consumed Parts, QC Checklist, Billing.
  - Drag-and-drop or dropdown bay/technician allocation.
- **Backend Layer**:
  - `PATCH /api/work-orders/:id/status`: Enforces strict state transitions (cannot advance to `in_progress` without customer estimate approval).
  - `PATCH /api/work-orders/:id/assign`: Allocates technician and service bay.
- **Database Layer**:
  - Add `department_code = 'DEP-MEC'`, `job_card_number`, `bay_id`, `qc_passed_by`, `qc_passed_at` to `work_orders`.
  - Migration `022_job_card_lifecycle.sql`.
- **Roles & Permissions**:
  - Update Status: Service Advisor, Floor Supervisor, Assigned Technician.
  - QC Sign-off: Quality Inspector / Workshop Manager only.
- **Dependencies**: `WBS-A.1.2`, `WBS-F.1.1`.
- **Verification Criteria**:
  - Moving job card to In Progress without approved estimate is blocked by business rule error.
- **Staffing & Effort**: Full-Stack Engineer | 3–4 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-F.2.1.1`: Create migration `022_job_card_lifecycle.sql` updating work orders schema for dealership standards.
- [ ] `TASK-F.2.1.2`: Implement state transition validation machine in `backend/src/modules/work-orders/jobCardFsm.js`.
- [ ] `TASK-F.2.1.3`: Update Workboard Kanban in `frontend/src/pages/Workboard/WorkboardPage.tsx` with bay status.
- [ ] `TASK-F.2.1.4`: Build Quality Control sign-off checklist component in Job Card details.
- [ ] `TASK-F.2.1.5`: Write test verifying that unapproved jobs cannot advance to in-progress.

---

### Capability F.3: Service Packages, Warranty & Invoicing

#### `WBS-F.3.1`: Periodic Service Packages, OEM Warranty Claims & Mechanical Invoicing
- **Linked Requirements**: `REQ-MEC-06`, `REQ-MEC-07`, `REQ-MEC-09`, `REQ-MEC-10`, `REQ-MEC-12`, `REQ-MEC-13`
- **Existing Issues**: #8, #10, #30
- **User Outcome**: Apply bundled periodic maintenance packages, record OEM warranty claims, generate final mechanical tax invoice, and issue vehicle gate pass upon payment.
- **Frontend Layer**:
  - Package Selector dialog: Configurable 5,000 km, 10,000 km, 20,000 km, 40,000 km maintenance packages auto-populating labor and parts.
  - Warranty toggle: Flags job as OEM Warranty (zero customer billable, bills to OEM warranty claim account).
  - Invoice Summary card with print button for Official Service Invoice and Security Gate Pass.
- **Backend Layer**:
  - `POST /api/work-orders/:id/invoice`: Consolidates labor + issued parts, calculates tax (PRA 16%), posts to Accounts:
    - Customer Pay: $\text{Debit: Accounts Receivable (1050)}, \text{Credit: Labor Rev (4010)}, \text{Credit: Parts Rev (4020)}, \text{Credit: Sales Tax (2050)}$.
    - Warranty: $\text{Debit: OEM Warranty Receivable (1055)}, \text{Credit: Labor Rev (4010)}, \text{Credit: Parts Rev (4020)}$.
- **Database Layer**:
  - Create table `service_packages` (`id`, `model_name`, `interval_km`, `package_name`, `labor_amount`, `parts_json`).
  - Add `is_warranty`, `oem_claim_number`, `gate_pass_number`, `gate_pass_issued_at` to `invoices`.
  - Migration `023_service_packages_and_warranty.sql`.
- **Roles & Permissions**: Service Advisor, Cashier, Gate Security.
- **Dependencies**: `WBS-F.2.1`, `WBS-E.3.1`, `WBS-C.1.1`.
- **Verification Criteria**:
  - Completing invoice generation automatically produces gate pass code and records GL journal entries.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 4 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-F.3.1.1`: Create migration `023_service_packages_and_warranty.sql` for service packages and gate passes.
- [ ] `TASK-F.3.1.2`: Seed periodic maintenance package presets for test vehicle profiles (e.g. 1.5T SUV, 2.0T crossover).
- [ ] `TASK-F.3.1.3`: Implement automatic invoice consolidation service in `backend/src/modules/invoices/invoicingService.js`.
- [ ] `TASK-F.3.1.4`: Build Service Package Selector in `frontend/src/pages/WorkOrders/ServicePackageSelector.tsx`.
- [ ] `TASK-F.3.1.5`: Build Gate Pass generation and print layout `frontend/src/components/vouchers/GatePassVoucher.tsx`.
- [ ] `TASK-F.3.1.6`: Write test validating dual journal posting behavior for retail customer vs. OEM warranty.

---

## 8. Area G: Body & Paint

### Capability G.1: B&P Intake & Damage Assessment

#### `WBS-G.1.1`: Body & Paint Accident Repair Job Cards & Damage Diagramming
- **Linked Requirements**: `REQ-BNP-01`, `REQ-BNP-02`, `REQ-BNP-06`, `REQ-BNP-08`
- **Existing Issues**: #44
- **User Outcome**: Dedicated Body & Paint module allowing advisors to open accident repair cards, upload collision photographs, and record damage on a vehicle damage diagram (interactive 2D canvas recommended by software house).
- **Frontend Layer**:
  - Dedicated Body & Paint workspace route (`/body-and-paint`).
  - Accident Intake view: Interactive vehicle damage marking canvas (front bumper, hood, fenders, doors, quarter panels, roof, rear; with photo upload fallback).
  - Photo upload gallery supporting multi-angle accident inspection photos.
- **Backend Layer**:
  - `POST /api/body-and-paint/job-cards`: Creates B&P job card with damage points and photo references.
  - `GET /api/body-and-paint/job-cards`: Lists B&P jobs with filter by repair stage.
- **Database Layer**:
  - Create table `bnp_job_cards` (`id`, `job_card_number`, `customer_id`, `vehicle_id`, `intake_date`, `claim_type`, `insurance_company_id`, `claim_number`, `status`, `damage_diagram_json`, `created_by`).
  - Migration `024_body_and_paint_module.sql`.
- **Roles & Permissions**: B&P Advisor, B&P Manager only. (Mechanical advisors cannot edit).
- **Dependencies**: `WBS-A.1.1`, `WBS-F.1.1`.
- **Verification Criteria**:
  - B&P job card is created with unique sequence `PP-BNP-2026-XXXX` (or `[ORG]-BNP-2026-XXXX`) and isolated from mechanical lists.
- **Staffing & Effort**: Full-Stack Engineer | 4 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-G.1.1.1`: Create migration `024_body_and_paint_module.sql` with B&P job card and stage tables.
- [ ] `TASK-G.1.1.2`: Implement backend endpoints `GET/POST /api/body-and-paint/job-cards`.
- [ ] `TASK-G.1.1.3`: Build interactive vehicle damage canvas component `frontend/src/components/bnp/DamageDiagram.tsx`.
- [ ] `TASK-G.1.1.4`: Build dedicated B&P navigation and overview page in `frontend/src/pages/BodyAndPaint/BodyAndPaintPage.tsx`.
- [ ] `TASK-G.1.1.5`: Build B&P Intake wizard in `frontend/src/pages/BodyAndPaint/NewBnpJobPage.tsx`.
- [ ] `TASK-G.1.1.6`: Write test proving mechanical advisors cannot modify B&P records.

---

### Capability G.2: Insurance Claim Handling & Split Billing

#### `WBS-G.2.1`: Insurance Claims, Surveyor Negotiations & Split Invoicing
- **Linked Requirements**: `REQ-BNP-03`, `REQ-BNP-04`, `REQ-BNP-05`, `REQ-BNP-09`, `REQ-BNP-10`, `REQ-BNP-11`
- **Existing Issues**: #44
- **User Outcome**: Track insurance surveyor negotiations, upload official insurance work orders, calculate customer deductible vs. insurance payable, and track paint booth consumables.
- **Frontend Layer**:
  - Insurance Case panel: Insurer dropdown (EFU, Adamjee, Jubilee, Askari), surveyor contact, claim number, deductible rate, depreciation schedule.
  - Split Invoicing Calculator: Computes Insurance Claim Amount vs. Customer Deductible / Depreciation Amount.
  - Paint & Material Dispensing dialog: Records paint cans, clear coats, hardeners, and sandpaper issued against job.
- **Backend Layer**:
  - `POST /api/body-and-paint/job-cards/:id/split-invoice`: Generates two linked invoices:
    1. Insurance Invoice $\rightarrow$ Payer: Insurance Company, Terms: 30 days credit.
    2. Customer Invoice $\rightarrow$ Payer: Vehicle Owner (Deductible + Depreciation), Terms: Due on Delivery.
- **Database Layer**:
  - Create table `insurance_companies` (`id`, `name`, `ntn`, `contact_person`, `phone`, `email`, `subledger_account_id`).
  - Create table `bnp_material_dispensing` (`id`, `job_id`, `material_name`, `quantity`, `unit_cost`, `total_cost`, `dispensed_at`).
  - Add `insurance_invoice_id`, `customer_invoice_id` to `bnp_job_cards`.
  - Migration `025_insurance_and_split_billing.sql`.
- **Roles & Permissions**: B&P Advisor, Accounts Manager, Cashier.
- **Dependencies**: `WBS-G.1.1`, `WBS-C.1.1`, `WBS-E.3.1`.
- **Verification Criteria**:
  - Generating split invoice creates two separate accounts receivable balances and allows customer to pay deductible and take delivery while insurance claim remains outstanding.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 4–5 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-G.2.1.1`: Create migration `025_insurance_and_split_billing.sql` for insurance partners and split billing.
- [ ] `TASK-G.2.1.2`: Seed major auto insurance partner presets (EFU General, Adamjee, Jubilee, TPL, Askari).
- [ ] `TASK-G.2.1.3`: Implement backend split-billing calculation engine in `backend/src/modules/body-and-paint/bnpBillingService.js`.
- [ ] `TASK-G.2.1.4`: Build Insurance Claim & Surveyor Panel in `frontend/src/pages/BodyAndPaint/InsuranceClaimPanel.tsx`.
- [ ] `TASK-G.2.1.5`: Build Paint & Consumables Dispensing tab in B&P Job Card details.
- [ ] `TASK-G.2.1.6`: Write test validating dual accounts receivable creation for insurance company and customer.

---

## 9. Area H: Vehicle Sales

### Capability H.1: Lead Management & Salesperson Confidentiality

#### `WBS-H.1.1`: Sales Lead Pipeline & Salesperson Ownership Security
- **Linked Requirements**: `REQ-SLS-01`, `REQ-SLS-02`, `REQ-SLS-03`, `REQ-SLS-04`, `REQ-SCN-05`
- **Existing Issues**: #44
- **User Outcome**: Sales representatives capture and track prospective vehicle buyers. Salesperson A cannot view Salesperson B's confidential leads or customer details unless authorized.
- **Frontend Layer**:
  - Vehicle Sales workspace route (`/sales`).
  - Leads Kanban view: New Prospect, Contacted, Test Drive Scheduled, Quoted, Booking In Progress, Won, Lost.
  - New Lead modal: Customer name, phone, city, interested vehicle model/variant, budget, trade-in interest.
- **Backend Layer**:
  - `GET /api/sales/leads`: Returns leads. If caller has `salesperson` role, appends SQL clause: `WHERE assigned_to = req.user.id`.
  - `POST /api/sales/leads`: Creates lead and assigns to current salesperson.
  - `POST /api/sales/leads/:id/interactions`: Logs follow-up calls, WhatsApp notes, test drive feedback.
- **Database Layer**:
  - Create table `sales_leads` (`id`, `lead_number`, `dealership_id`, `customer_name`, `phone`, `email`, `city`, `interested_model`, `interested_variant`, `status`, `assigned_to`, `created_by`, `created_at`).
  - Create table `sales_lead_interactions` (`id`, `lead_id`, `interaction_type`, `notes`, `scheduled_followup`, `logged_by`, `logged_at`).
  - Migration `026_sales_leads_and_crm.sql`.
- **Roles & Permissions**:
  - Salesperson: Own leads only.
  - Sales Manager, Director: All team leads; can reassign.
  - Audit Event: `LEAD_CREATED`, `LEAD_REASSIGNED`.
- **Dependencies**: `WBS-A.1.1`, `WBS-B.1.1`.
- **Verification Criteria**:
  - Querying `/api/sales/leads` as Salesperson A never returns records assigned to Salesperson B.
- **Staffing & Effort**: Full-Stack Engineer | 3–4 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-H.1.1.1`: Create migration `026_sales_leads_and_crm.sql` with sales leads and interaction logs.
- [ ] `TASK-H.1.1.2`: Implement backend endpoints `GET/POST /api/sales/leads` with ownership scoping middleware.
- [ ] `TASK-H.1.1.3`: Build Sales Pipeline Kanban view in `frontend/src/pages/Sales/SalesLeadsPage.tsx`.
- [ ] `TASK-H.1.1.4`: Build New Lead modal and Customer Interaction Log drawer.
- [ ] `TASK-H.1.1.5`: Write test proving cross-salesperson lead access returns empty result set or 403.

---

### Capability H.2: Commercial Vehicle Stock & VIN Allocation

#### `WBS-H.2.1`: Dealership Commercial Vehicle Stock & Booking Allocation Engine
- **Linked Requirements**: `REQ-SLS-09`, `REQ-SLS-10`, `REQ-SLS-11`, `REQ-APP-02`
- **Existing Issues**: #44
- **User Outcome**: Track new commercial vehicle stock (in-transit, in-stock, allocated, delivered) by VIN and engine number. Allocate specific VIN to an approved customer booking order without risk of double allocation.
- **Frontend Layer**:
  - Vehicle Stock inventory view (`/sales/vehicle-stock`) showing Model, Variant, Exterior/Interior Color, VIN, Engine #, Location, and Status.
  - VIN Allocation dialog on booking view: Filter available unallocated matching vehicles and assign to booking.
- **Backend Layer**:
  - `GET /api/sales/vehicle-stock`: Lists vehicles with availability status.
  - `POST /api/sales/bookings/:id/allocate`: Atomic allocation transaction:
    - Verifies vehicle status is `unallocated`.
    - Updates vehicle status to `allocated` and sets `booking_id`.
    - Throws error if vehicle was allocated concurrently by another session.
- **Database Layer**:
  - Create table `dealership_vehicle_stock` (`id`, `dealership_id`, `vin`, `engine_number`, `model`, `variant`, `color_exterior`, `color_interior`, `manufacturing_year`, `cost_price`, `retail_price`, `status`, `location`, `booking_id`, `arrived_at`).
  - Constraint: `UNIQUE(vin)`, `UNIQUE(engine_number)`.
  - Migration `027_commercial_vehicle_stock.sql`.
- **Roles & Permissions**: Sales Manager, Director only.
- **Dependencies**: `WBS-A.1.1`, `WBS-H.1.1`.
- **Verification Criteria**:
  - Attempting to allocate an already allocated VIN to a second booking fails with 409 Conflict.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-H.2.1.1`: Create migration `027_commercial_vehicle_stock.sql` with unique VIN constraints and allocation links.
- [ ] `TASK-H.2.1.2`: Implement backend endpoints `GET /api/sales/vehicle-stock` and `POST /api/sales/bookings/:id/allocate`.
- [ ] `TASK-H.2.1.3`: Build Commercial Vehicle Stock table in `frontend/src/pages/Sales/VehicleStockPage.tsx`.
- [ ] `TASK-H.2.1.4`: Build VIN Allocation dialog in `frontend/src/pages/Sales/AllocateVehicleModal.tsx`.
- [ ] `TASK-H.2.1.5`: Write test verifying atomic concurrency protection against duplicate VIN allocation.

---

### Capability H.3: Sales Bookings, Tax Invoicing & Delivery

#### `WBS-H.3.1`: Vehicle Booking Orders, Payment Milestone Tracking, Invoicing & Delivery
- **Linked Requirements**: `REQ-SLS-05`, `REQ-SLS-06`, `REQ-SLS-08`, `REQ-SLS-12`, `REQ-SLS-13`, `REQ-SCN-01`
- **Existing Issues**: #44
- **User Outcome**: Complete end-to-end sales lifecycle: Generate sales booking order, collect partial deposits via cashier, invoice vehicle upon full settlement, conduct Pre-Delivery Inspection (PDI), and execute delivery gate pass.
- **Frontend Layer**:
  - Sales Booking view (`/sales/bookings/:id`) displaying Customer KYC, Booking Value, Deposit Paid, Balance Due, Allocated VIN, PDI Sign-off.
  - Printable official Vehicle Sales Booking Order, Sales Tax Invoice, and Vehicle Delivery Certificate.
- **Backend Layer**:
  - `POST /api/sales/bookings`: Creates vehicle booking with sequence `PP-SLS-2026-XXXX`.
  - `POST /api/sales/bookings/:id/invoice`: Requires full payment clearance; generates vehicle sales invoice and ledger entries:
    - $\text{Debit: Customer Advances / Cash (2020 / 1010)}$
    - $\text{Debit: Cost of Goods Sold - Vehicles (5010)}$
    - $\text{Credit: Vehicle Sales Revenue (4001)}$
    - $\text{Credit: Commercial Vehicle Inventory (1060)}$
    - $\text{Credit: Sales Tax Payable (2050)}$
  - `POST /api/sales/bookings/:id/deliver`: Records PDI sign-off, marks vehicle delivered, generates delivery gate pass.
- **Database Layer**:
  - Create table `sales_bookings` (`id`, `booking_number`, `dealership_id`, `customer_id`, `model`, `variant`, `color`, `total_price`, `deposit_required`, `amount_paid`, `status`, `assigned_salesperson_id`, `allocated_vehicle_id`, `invoice_id`, `delivered_at`).
  - Migration `028_sales_bookings_and_delivery.sql`.
- **Roles & Permissions**:
  - Booking Create: Salesperson.
  - Invoice: Accounts Manager.
  - Deliver: Delivery Specialist, Sales Manager.
- **Dependencies**: `WBS-H.2.1`, `WBS-D.2.1`, `WBS-C.1.1`.
- **Verification Criteria**:
  - Delivering vehicle marks vehicle stock `delivered`, sets booking `completed`, and prevents further edits.
- **Staffing & Effort**: Full-Stack Engineer (Senior) | 4–5 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-H.3.1.1`: Create migration `028_sales_bookings_and_delivery.sql` for vehicle sales bookings and delivery records.
- [ ] `TASK-H.3.1.2`: Implement backend endpoints for booking creation, invoicing, and delivery sign-off.
- [ ] `TASK-H.3.1.3`: Build Booking Order creation form in `frontend/src/pages/Sales/NewSalesBookingPage.tsx`.
- [ ] `TASK-H.3.1.4`: Build Sales Booking Detail workspace in `frontend/src/pages/Sales/SalesBookingDetailPage.tsx`.
- [ ] `TASK-H.3.1.5`: Build printable Sales Tax Invoice and Delivery Gate Pass components.
- [ ] `TASK-H.3.1.6`: Write test executing full Scenario 1 (Booking $\rightarrow$ Cashier Payment $\rightarrow$ Invoicing $\rightarrow$ Delivery).

---

## 10. Area I: Approval Workflows and Audit

### Capability I.1: Unified Approval Engine

#### `WBS-I.1.1`: Multi-Department Approval Workflow & Segregation-of-Duties Engine
- **Linked Requirements**: `REQ-APP-01` to `REQ-APP-09`, `REQ-SCN-04`
- **Existing Issues**: #8, #10, #31
- **User Outcome**: Centralized authorization workflow for high-risk actions across all departments (cancellations, discounts, stock adjustments, expense approvals, cashier reversals) with strict anti-self-approval enforcement.
- **Frontend Layer**:
  - Pending Approvals workspace (`/approvals`) for managers and Director.
  - Visual approval card with requester, amount, delta, attached documentation, and Approve/Reject dialog requiring mandatory notes.
- **Backend Layer**:
  - `POST /api/approvals/request`: Initiates approval request for any entity.
  - `POST /api/approvals/:id/decide`: Records decision (`approved` or `rejected`).
  - Segregation of duties invariant: Throws HTTP 403 if `req.user.id === approval.requested_by`.
- **Database Layer**:
  - Create table `approval_requests` (`id`, `dealership_id`, `department_code`, `approval_category`, `reference_type`, `reference_id`, `requested_by`, `requested_amount`, `details_json`, `status`, `decided_by`, `decided_at`, `decision_reason`).
  - Migration `029_approval_engine.sql`.
- **Roles & Permissions**:
  - Request: Authorized staff per department.
  - Decide: Department Managers (within limits), Director (unlimited).
- **Dependencies**: `WBS-A.1.1`, `WBS-B.3.1`.
- **Verification Criteria**:
  - A user attempting to approve their own request receives 403 Forbidden with audit logging.
- **Staffing & Effort**: Backend & Frontend Engineers | 3 Days (5 SP).

##### Implementation Checklist
- [ ] `TASK-I.1.1.1`: Create migration `029_approval_engine.sql` for unified approval requests and decision tracking.
- [ ] `TASK-I.1.1.2`: Implement backend service `backend/src/shared/approvalEngine.js` with invariant checks.
- [ ] `TASK-I.1.1.3`: Wire approval engine to booking cancellations, cashier reversals, and stock adjustments.
- [ ] `TASK-I.1.1.4`: Build Pending Approvals center in `frontend/src/pages/Approvals/ApprovalsPage.tsx`.
- [ ] `TASK-I.1.1.5`: Build Approve/Reject confirmation modal with mandatory reason validation.
- [ ] `TASK-I.1.1.6`: Write test proving segregation-of-duties blocks self-approval.

---

## 11. Area J: Director Dashboard and Reporting

### Capability J.1: Executive Dealership BI

#### `WBS-J.1.1`: Consolidated Dealership Executive Dashboard with Transactional Drill-Down
- **Linked Requirements**: `REQ-DIR-01` to `REQ-DIR-09`, `REQ-REP-01` to `REQ-REP-07`, `REQ-SCN-07`
- **Existing Issues**: #35, #41
- **User Outcome**: Managing Director reviews real-time operational and financial health across all 5 departments on a single consolidated screen, with one-click drill-down to underlying transaction records.
- **Frontend Layer**:
  - Executive Overview view (`/director/dashboard`) with 5 departmental KPI tiles:
    1. Vehicle Sales: Bookings today, deliveries month-to-date, pending allocations, conversion %.
    2. Mechanical Workshop: Active repair orders, labor billed, bay occupancy, ready for pickup.
    3. Body & Paint: In-progress accident jobs, insurance claims pending, paint booth utilization.
    4. Spare Parts: Inventory valuation (WAC), stockout alerts, stock turnover ratio.
    5. Accounts & Cashier: Cash drawer balance, daily collections, overdue receivables, net operating profit.
  - Interactive drill-down clicking any metric opens filtered transaction ledger view.
- **Backend Layer**:
  - `GET /api/director/overview`: Fast indexed aggregation query returning cached or live departmental metrics.
  - `GET /api/director/drill-down?metric=`: Returns exact vouchers and line items backing metric.
- **Database Layer**:
  - Materialized view or optimized aggregation query covering `sales_bookings`, `work_orders`, `bnp_job_cards`, `parts`, `journal_lines`.
  - Migration `030_director_reporting_views.sql`.
- **Roles & Permissions**: Director / Managing Director only.
- **Dependencies**: `WBS-C.1.1`, `WBS-D.2.1`, `WBS-E.1.1`, `WBS-F.2.1`, `WBS-G.1.1`, `WBS-H.3.1`.
- **Verification Criteria**:
  - Director dashboard revenue tile matches sum of underlying paid invoices and GL revenue accounts.
- **Staffing & Effort**: Full-Stack Engineer (Senior / BI Lead) | 4–5 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-J.1.1.1`: Create migration `030_director_reporting_views.sql` with cross-department aggregation indexes.
- [ ] `TASK-J.1.1.2`: Implement backend endpoint `GET /api/director/overview` in `backend/src/modules/director/director.routes.js`.
- [ ] `TASK-J.1.1.3`: Implement drill-down voucher resolution endpoint `GET /api/director/drilldown`.
- [ ] `TASK-J.1.1.4`: Refactor `OverviewPage.tsx` into executive dashboard with department-specific KPI widgets.
- [ ] `TASK-J.1.1.5`: Build drill-down modal displaying underlying source vouchers with link navigation.
- [ ] `TASK-J.1.1.6`: Write test executing Scenario 7 (Director dashboard verification and drill-down).

---

## 12. Area K: Operations, Handover, and Delivery

### Capability K.1: Production Readiness & Data Sovereignty

#### `WBS-K.1.1`: Production Deployment, Automated Backups, Disaster Recovery & Handover
- **Linked Requirements**: `REQ-SEC-05`, `REQ-ADM-02`, `REQ-ADM-04`, `REQ-DEL-01` to `REQ-DEL-03`
- **Existing Issues**: #20, #21, #25
- **User Outcome**: Production-grade deployment with automated daily backups, tested recovery procedures, full tenant/dealership data export capabilities, and comprehensive operating manuals.
- **Frontend Layer**:
  - System Health & Backup Status panel in Administration view (`/admin/system-health`).
  - "Export Dealership Data" button generating complete archive (PostgreSQL dump + customer document zip).
- **Backend Layer**:
  - Automated backup script `backend/scripts/backup-db.sh` running via daily cron job with S3 sync.
  - `POST /api/admin/export-data`: Generates authorized encrypted export archive for Director.
  - Disaster recovery verification script testing restoration into isolated sandbox environment.
- **Database Layer**: Production tuning, connection pooling with PgBouncer, automated VACUUM.
- **Roles & Permissions**: System Administrator, Director only.
- **Dependencies**: All preceding modules.
- **Verification Criteria**:
  - Full restore test from automated backup file restores 100% of tables and passes backend test suite.
- **Staffing & Effort**: DevOps / Infrastructure Engineer & Delivery Lead | 4 Days (8 SP).

##### Implementation Checklist
- [ ] `TASK-K.1.1.1`: Configure production Docker compose setup with Node.js, PostgreSQL 17, and Nginx reverse proxy.
- [ ] `TASK-K.1.1.2`: Write automated daily backup script with 30-day retention and offsite encryption.
- [ ] `TASK-K.1.1.3`: Implement `POST /api/admin/export-data` endpoint for tenant data sovereignty.
- [ ] `TASK-K.1.1.4`: Document Disaster Recovery Runbook in `docs/operations/disaster-recovery.md`.
- [ ] `TASK-K.1.1.5`: Author PitPerks Operating Manuals (Sales, Service, B&P, Parts, Cashier, Finance).
- [ ] `TASK-K.1.1.6`: Execute simulated DR restore test and document verification result.

---

## 13. Scope Completeness Verification & Requirements Coverage

Every requirement from Section 1 through 14 of the reference specification has been assigned a concrete WBS Work Package and testable checklist item:

| Spec Section | Covered Requirement IDs | Primary WBS Package | Completeness Status |
|---|---|---|---|
| **1. Department Structure** | `REQ-STR-01` to `REQ-STR-06` | `WBS-A.1.1`, `WBS-C.1.1`, `WBS-H.1.1` | **100% Covered** |
| **2.1 Accounts Management** | `REQ-ACC-01` to `REQ-ACC-12` | `WBS-C.1.1`, `WBS-C.2.1`, `WBS-C.3.1` | **100% Covered** |
| **2.2 Parts Management** | `REQ-PRT-01` to `REQ-PRT-14` | `WBS-E.1.1`, `WBS-E.2.1`, `WBS-E.3.1` | **100% Covered** |
| **2.3 Service Management (Mechanical)** | `REQ-MEC-01` to `REQ-MEC-13` | `WBS-F.1.1`, `WBS-F.2.1`, `WBS-F.3.1` | **100% Covered** |
| **2.4 Body & Paint Management** | `REQ-BNP-01` to `REQ-BNP-11` | `WBS-G.1.1`, `WBS-G.2.1` | **100% Covered** |
| **2.5 Sales Management System** | `REQ-SLS-01` to `REQ-SLS-14` | `WBS-H.1.1`, `WBS-H.2.1`, `WBS-H.3.1` | **100% Covered** |
| **3. Cashier Management** | `REQ-CSH-01` to `REQ-CSH-12` | `WBS-D.1.1`, `WBS-D.2.1`, `WBS-D.3.1` | **100% Covered** |
| **4. Director / Management Login** | `REQ-DIR-01` to `REQ-DIR-09` | `WBS-J.1.1` | **100% Covered** |
| **5. User & Access Control (RBAC)** | `REQ-RBAC-01` to `REQ-RBAC-13` | `WBS-A.2.1`, `WBS-B.1.1`, `WBS-B.2.1` | **100% Covered** |
| **6. Audit Trail & Activity Logs** | `REQ-AUD-01` to `REQ-AUD-05` | `WBS-B.3.1` | **100% Covered** |
| **7. Data Security & Confidentiality** | `REQ-SEC-01` to `REQ-SEC-05` | `WBS-B.1.1`, `WBS-B.2.1`, `WBS-K.1.1` | **100% Covered** |
| **8. Approval & Authorization Workflow** | `REQ-APP-01` to `REQ-APP-09` | `WBS-I.1.1` | **100% Covered** |
| **9. Integrated Workflows** | `REQ-INT-01` to `REQ-INT-16` | Across Areas C, D, E, F, G, H | **100% Covered** |
| **10. Management Reports** | `REQ-REP-01` to `REQ-REP-07` | `WBS-C.3.1`, `WBS-J.1.1` | **100% Covered** |
| **11. System Administration** | `REQ-ADM-01` to `REQ-ADM-04` | `WBS-A.1.1`, `WBS-A.2.1`, `WBS-K.1.1` | **100% Covered** |
| **12. Acceptance Scenarios (1–8)** | `REQ-SCN-01` to `REQ-SCN-08` | Fully detailed in Acceptance Checklist | **100% Covered** |
| **13. Deliverables Requested** | `REQ-DEL-01` to `REQ-DEL-03` | `WBS-K.1.1` & Planning Documents | **100% Covered** |
| **14. Overall Objective** | `REQ-OBJ-01` to `REQ-OBJ-04` | Architecture & Governance Baseline | **100% Covered** |

*Completeness Audit Check*: **0 Uncovered Requirements**. Every requirement is bound to an assignable work package, code layer, and verification test.

