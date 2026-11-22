# PitPerks Management System — DMS Requirements Traceability Matrix & Audit Baseline

**Document Reference**: `PP-DMS-REQ-001`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Reference Document**: Features informed by *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"*  
**Baseline Git Commit**: `f81de37` on branch `main`  
**Author**: Delivery Lead & Software Architect  
**Product Governance**: `@aim1sh` (Product Owner)  
**Status**: Formal Baseline with Confirmed Product Identity  

---

## 1. Executive Summary & Existing PitPerks Codebase Audit

### 1.1 Product Identity & Reference Specification Context
PitPerks is an independently developed automotive dealership and workshop operations system. We utilize the external reference document *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"* strictly as a feature reference to extract enterprise automotive dealership workflows:
1. **Commercial Vehicle Sales**: Involves high-value commercial vehicle inventory, customer booking deposits, VIN-level allocation tracking, delivery gate passes, and salesperson commission attribution.
2. **Dual-Workshop Service Operations**: Operates two distinct operational divisions:
   - **Mechanical Workshop**: Periodic maintenance packages, warranty diagnostics, recall campaigns, and bay scheduling.
   - **Body & Paint (B&P)**: Accident reconstruction, insurer surveyor estimates, approval splits (customer deductible vs. insurance claim payable), paint booth and consumables tracking.
3. **Spare Parts & Inventory**: Multi-make genuine parts catalog, minimum stock replenishment thresholds, location/bin management, warranty returns, and strict issuance against job cards.
4. **Accounts, Finance & Cashier**: Integrated double-entry General Ledger, subsidiary sub-ledgers for customers/vendors/insurers, and a strictly controlled Cashier session with cash drawer reconciliation and immutability controls.
5. **Executive Governance**: Consolidated Executive Director dashboard with full drill-down visibility across all departmental revenue streams, margins, and operational bottlenecks.

### 1.2 Audit of Current Repository (`f81de37`)
The current codebase originated as an aftermarket garage portal. The current implementation baseline is summarized below:

| Architectural Layer | Current PitPerks State (`f81de37`) | Planned DMS Scope Status | Gap Analysis & Remediation Path |
|---|---|---|---|
| **Multi-Tenancy & Organization Hierarchy** | Single `workshops` table with `DEFAULT_WORKSHOP_ID` hardcoded in `backend/src/middleware/auth.js:6`. No concept of organization departments (Sales, Mechanical, B&P, Parts, Accounts). | **Missing** | Implement organization/department hierarchy: `organizations` / `dealerships`, `departments`. Enforce departmental scoping across all queries. |
| **Authentication & RBAC** | Basic JWT in `backend/src/modules/auth/auth.routes.js`. Dev fallback in `auth.js:27-40` auto-authenticates as `Hassan Ahmed` (Owner) with `['*']` wildcard permissions. | **Partially Implemented** | Hardened session management, department-based RBAC, permission checks (`view`, `create`, `edit`, `approve`, `export`, `reverse`, `delete`), salesperson ownership filtering, and disabling of insecure dev fallbacks. |
| **Confidential Documents & Identity Papers** | Customer table only stores `full_name`, `phone`, `email`. No document attachments, no identity encryption, no access controls for identity papers. | **Missing** | Dedicated secure storage for customer documents (CNIC scans, booking orders, delivery receipts). Row-level and permission-level authorization to prevent cross-salesperson and external access. |
| **Accounts & General Ledger** | Rudimentary `invoices` and `payments` tables in `005_estimates_invoices_payments.sql`. No General Ledger, no Chart of Accounts, no journal entries, no payables/receivables ledgers. | **Missing** | Implement full double-entry engine: `chart_of_accounts`, `journal_entries`, `journal_lines`, `customer_subledger`, `vendor_subledger`, `bank_accounts`. |
| **Cashier Management** | Direct `payments` table inserts. No cashier shift/session tracking, no opening balance, no closing reconciliation, no cash drawer audit trail. | **Missing** | Build `cashier_sessions`, `cashier_transactions`, `cash_reconciliations`. Prevent self-approval, enforce controlled reversals. |
| **Parts & Inventory** | Basic `parts` table with `stock` counter in `006_inventory_suppliers.sql`. Single location, no bins, no valuation models (FIFO/WAC), no warranty returns. | **Partially Implemented** | Refactor to support multi-store locations, parts catalog, stock movement ledger, valuation engine (WAC), approval-gated stock adjustments. |
| **Mechanical Workshop** | `bookings` and `work_orders` exist. Basic stages present. Supports walk-ins via `NewWorkOrderPage.tsx`. | **Partially Implemented** | Refactor to specialized Mechanical Job Cards, technician labor allocation, inspection checklists, warranty service tracking, job-card-linked parts consumption. |
| **Body & Paint (B&P)** | No B&P module exists. B&P jobs currently treated as generic work orders. | **Missing** | Dedicated B&P operational module: accident claims, insurance surveyor estimates, customer deductible vs. insurance split billing, paint booth & material consumption. |
| **Vehicle Sales** | Completely non-existent in current repo. No vehicle stock, no leads, no booking deposits, no VIN allocation, no gate passes. | **Missing** | Brand-new module: lead pipeline, multi-make vehicle catalog, booking vouchers, vehicle stock by VIN/Chassis/Engine, allocation engine, delivery management. |
| **Approval Workflow** | Minimal estimate authorization in `005_estimates_invoices_payments.sql`. No multi-department approval engine. | **Missing** | Implement centralized approval matrix engine: cancellation, refund, allocation change, stock adjustment, estimate discount, expense claim. |
| **Director Dashboard** | `OverviewPage.tsx` provides high-level tiles for bookings, jobs, and invoices based on local state/API. | **Partially Implemented** | Consolidated executive dashboard with cross-departmental drill-downs to source records (Sales, Mechanical, B&P, Parts, Finance, Cashier). |
| **Audit Logging** | `audit_log` table exists (`007_team_offers_expenses.sql`), but lacks before/after diffs, is not tamper-proof, and does not log permission or document access. | **Partially Implemented** | Append-only immutable audit trail capturing state diffs (JSONB `old_values`, `new_values`), permission changes, login attempts, and document downloads. |

---

## 2. Requirements Classification Standard

Every testable requirement is assigned:
- **Requirement ID**: Structured prefix indicating domain (`STR`, `ACC`, `PRT`, `MEC`, `BNP`, `SLS`, `CSH`, `DIR`, `RBAC`, `AUD`, `SEC`, `APP`, `INT`, `REP`, `ADM`, `SCN`, `DEL`, `OBJ`).
- **Source Section**: Reference to the externally supplied specification document where the requirement originated.
- **Requirement Type**:
  - `[CLIENT-EXPLICIT]`: Mandatory business requirement directly quoted or derived from the reference specification text.
  - `[TECHNICAL-NECESSITY]`: Engineering requirement strictly needed to implement, integrate, or secure the capability in PitPerks.
  - `[RECOMMENDATION]`: Proposed enhancement, UX pattern, or operational best practice for PitPerks.
  - `[PENDING-DECISION]`: Qualification, ambiguous parameter, policy decision, or architectural choice awaiting owner sign-off (`@aim1sh`).
- **Implementation Status**:
  - `Verified Implemented`: Exists in codebase, verified via automated test or live code verification.
  - `Partially Implemented`: Partial backend or UI exists, but lacks business rules or integrations.
  - `Placeholder/Demo`: UI mock or hardcoded data structure exists without backend persistence.
  - `Missing`: Completely absent from current codebase.
  - `Unverified`: Code exists but automated tests do not prove compliance with client rules.

### Source Verification & Domain Reference Note
- **Source Attribution**: The source specification is titled *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"*. It serves as an external functional reference. Neither Gateway Motors nor Jetour is our client, product owner, deployment target, or product brand.
- **Vehicle Models & Multi-Make Support**: References to specific models in the source text (such as Jetour T2, Dashing, X70 Plus) represent illustrative automotive examples from the reference document. PitPerks is designed as a multi-make platform supporting configurable vehicle makes, models, and trims.
- **Chart of Accounts**: The reference requirements specify a double-entry General Ledger and departmental classification (Section 2.1). PitPerks provides a **Standard Automotive 3S Chart of Accounts Template** configurable by each dealership organization.
- **Valuation & Taxation**: Inventory valuation (WAC vs. FIFO) and tax treatment (service tax on labor, sales tax on vehicles) are configurable organization policies (`DEC-03`, `DEC-04`).

---

## 3. Comprehensive Requirements Inventory

### 3.1 Departmental Structure (Section 1)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-STR-01` | Sec 1 | The DMS must provide isolated operational and administrative functionality for the **Vehicle Sales Department**. | `[CLIENT-EXPLICIT]` | Sales (Manager, Salesperson) | **Missing** | No sales routes or tables exist in `backend/` or `frontend/`. | `WBS-H.1.1` | `TEST-SCN-01` | Phase 5 |
| `REQ-STR-02` | Sec 1 | The DMS must support the **Mechanical Workshop** as a dedicated operational module within the Service Department. | `[CLIENT-EXPLICIT]` | Service (Mechanical Advisor, Technician) | **Partially Implemented** | `frontend/src/pages/WorkOrders/`, `backend/src/modules/work-orders/`. Needs specialized dealership job card workflow. | `WBS-F.1.1` | `TEST-SCN-02` | Phase 3 |
| `REQ-STR-03` | Sec 1 | The DMS must support **Body & Paint (B&P)** as a separate operational module distinct from mechanical workflows. | `[CLIENT-EXPLICIT]` | Service (B&P Advisor, Denting/Painting Staff) | **Missing** | No B&P routes or tables in codebase. Generic work orders used. | `WBS-G.1.1` | `TEST-SCN-03` | Phase 4 |
| `REQ-STR-04` | Sec 1 | The DMS must support the **Spare Parts Department** as an independent inventory control module. | `[CLIENT-EXPLICIT]` | Parts (Manager, Storekeeper) | **Implemented — QA/Acceptance Pending** | Multi-store (`LOC-MAIN`, `LOC-MEC`, `LOC-BNP`, `LOC-QAR`), bins, transfers, and receiving in `inventoryService.js` and `InventoryPage.tsx`. | `WBS-E.1.1` | `TEST-SCN-02` | Phase 2 |
| `REQ-STR-05` | Sec 1 | The DMS must provide **Accounts & Finance**, with **Cashier Management** natively integrated within the financial ledger. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager, Cashier) | **Missing** | Invoices table exists; no General Ledger or Cashier session model. | `WBS-C.1.1`, `WBS-D.1.1` | `TEST-SCN-04` | Phase 1 |
| `REQ-STR-06` | Sec 1 | The DMS must provide **Director / Management access** across the complete dealership with consolidated visibility. | `[CLIENT-EXPLICIT]` | Management (Director / MD) | **Partially Implemented** | `OverviewPage.tsx` exists for basic workshop stats; lacks full dealership consolidation. | `WBS-J.1.1` | `TEST-SCN-07` | Phase 6 |

---

### 3.2 Accounts Management (Section 2.1)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-ACC-01` | Sec 2.1 | Track customer receivables and vendor payables in linked subsidiary ledgers. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager) | **Missing** | `invoices` table has `balance_due`, but no subledger transactions or vendor bills exist. | `WBS-C.1.2` | `TEST-ACC-01` | Phase 1 |
| `REQ-ACC-02` | Sec 2.1 | Manage dealership operating expenses with category, department allocation, and payment method. | `[CLIENT-EXPLICIT]` | Finance, All Heads | **Partially Implemented** | `007_team_offers_expenses.sql:expenses` exists; lacks GL linkage and approval gates. | `WBS-C.2.1` | `TEST-ACC-02` | Phase 1 |
| `REQ-ACC-03` | Sec 2.1 | Record bank and cash transactions with reference numbers, bank accounts, and reconcilement status. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager, Cashier) | **Missing** | `payments` table has basic payment string; no bank register or bank reconciliation table. | `WBS-C.2.2` | `TEST-ACC-03` | Phase 1 |
| `REQ-ACC-04` | Sec 2.1 | Maintain double-entry General Ledger (GL) and subsidiary ledgers with debit/credit balancing invariants. Chart of Accounts template proposed by software house awaiting Accounts Manager sign-off. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager) | **Missing** | No `chart_of_accounts`, `journal_entries`, or `journal_lines` tables in PostgreSQL. | `WBS-C.1.1` | `TEST-ACC-04` | Phase 1 |
| `REQ-ACC-05` | Sec 2.1 | Classify every financial transaction by department (Sales, Mechanical, B&P, Parts, Admin). | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager) | **Missing** | Existing invoices lack departmental cost-center classification. | `WBS-C.1.3` | `TEST-ACC-05` | Phase 1 |
| `REQ-ACC-06` | Sec 2.1 | Generate standard financial statements (Trial Balance, Profit & Loss, Balance Sheet) filtered by department and date range. | `[CLIENT-EXPLICIT]` | Finance, Director | **Missing** | `ReportsPage.tsx` only shows invoice revenue breakdown. | `WBS-C.3.1` | `TEST-REP-01` | Phase 1 |
| `REQ-ACC-07` | Sec 2.1 | Integrate Accounts automatically with Sales, Mechanical, B&P, Parts, and Cashier without manual re-entry. | `[CLIENT-EXPLICIT]` | Finance, All Depts | **Missing** | Invoices created independently without automatic GL journal posting. | `WBS-C.4.1` | `TEST-INT-ALL` | Phase 1-5 |
| `REQ-ACC-08` | Sec 2.1 | Provide strict controls preventing ordinary users from editing or deleting posted financial transactions. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager) | **Missing** | Invoices and payments have no immutable posting lock. | `WBS-C.1.4` | `TEST-SCN-06` | Phase 1 |
| `REQ-ACC-09` | Sec 2.1 | Financial corrections must use linked, authorized reversal vouchers with recorded reason. | `[CLIENT-EXPLICIT]` | Finance (Accounts Manager, Cashier) | **Missing** | No reversal schema or endpoint implemented. | `WBS-C.1.5` | `TEST-SCN-04` | Phase 1 |
| `REQ-ACC-10` | Sec 2.1 | Prevent posting out-of-balance journal entries ($\sum \text{Debit} \neq \sum \text{Credit}$). | `[TECHNICAL-NECESSITY]` | Finance (System) | **Missing** | Database check constraint and application invariant required. | `WBS-C.1.1` | `TEST-ACC-06` | Phase 1 |
| `REQ-ACC-11` | Sec 2.1 | Support closed accounting periods where no historical transactions can be inserted or modified without Director override. | `[TECHNICAL-NECESSITY]` | Finance, Director | **Missing** | No fiscal period or lock date in `workshop_settings`. | `WBS-C.1.6` | `TEST-ACC-07` | Phase 1 |
| `REQ-ACC-12` | Sec 2.1 | Policy validation required: Define taxation treatment for GST on vehicles (FBR) vs. Provincial Sales Tax on services (PRA - proposed 16%). | `[PENDING-DECISION]` | Finance, Legal | **Missing** | Current invoice logic computes flat or 0 tax. Decision `DEC-03` needed. | `WBS-C.1.7` | `TEST-ACC-08` | Phase 1 |

---

### 3.3 Parts Management & Inventory Control (Section 2.2)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-PRT-01` | Sec 2.2 | Maintain parts master catalog with SKU, description, OEM category, unit cost, and selling price. | `[CLIENT-EXPLICIT]` | Parts Manager | **Implemented — QA/Acceptance Pending** | `019_parts_multi_location.sql` adds OEM category, brand, bin location, decimal quantities, unit cost and selling price per tenant. | `WBS-E.1.1` | `TEST-PRT-01` | Phase 2 |
| `REQ-PRT-02` | Sec 2.2 | Record parts receiving from suppliers against Purchase Orders with invoice/DC references. | `[CLIENT-EXPLICIT]` | Parts (Storekeeper) | **Implemented — QA/Acceptance Pending** | `goods_receipt_notes` and `goods_receipt_note_lines` with delivery challan idempotency and WAC calculation in `inventoryService.js`. | `WBS-E.2.1` | `TEST-PRT-02` | Phase 2 |
| `REQ-PRT-03` | Sec 2.2 | Issue parts directly against approved Mechanical and B&P job cards, decrementing stock automatically. | `[CLIENT-EXPLICIT]` | Parts Storekeeper, Service | **Implemented — QA/Acceptance Pending** | Direct job issue against work order with stock decrement and `job_issue` movement record in `inventoryService.js`. | `WBS-E.3.1` | `TEST-SCN-02` | Phase 2 |
| `REQ-PRT-04` | Sec 2.2 | Support over-the-counter spare parts counter sales with immediate invoice and cashier receipt generation. | `[CLIENT-EXPLICIT]` | Parts (Counter Sales, Cashier) | **Implemented — QA/Acceptance Pending** | `counter_sales` and `counter_sale_lines` with automatic generation of linked invoices for cashier payment in `inventoryService.js`. | `WBS-E.3.2` | `TEST-PRT-03` | Phase 2 |
| `REQ-PRT-05` | Sec 2.2 | Track stock locations, bins, and inter-store transfers between Main Store, Workshop Dispensing, and B&P Paint Store. | `[CLIENT-EXPLICIT]` | Parts Storekeeper | **Implemented — QA/Acceptance Pending** | Configurable store locations (`LOC-MAIN`, `LOC-MEC`, `LOC-BNP`, `LOC-QAR`) and traceable 1-step inter-store transfers with quantity conservation. | `WBS-E.1.2` | `TEST-PRT-04` | Phase 2 |
| `REQ-PRT-06` | Sec 2.2 | Implement stock adjustment and write-off workflow requiring authorized manager approval and recorded reason. | `[CLIENT-EXPLICIT]` | Parts Manager, Director | **Implemented — QA/Acceptance Pending** | Stock adjustment cycle count requests route to `approvalEngine.js` (`stock_adjustment`), applying to inventory upon approval. | `WBS-E.4.1` | `TEST-PRT-05` | Phase 2 |
| `REQ-PRT-07` | Sec 2.2 | Support periodic and annual physical stock counts with discrepancy reporting. | `[CLIENT-EXPLICIT]` | Parts Manager, Auditor | **Implemented — QA/Acceptance Pending** | Cycle count module in `InventoryPage.tsx` records expected, counted, difference, and triggers adjustment approvals. | `WBS-E.4.2` | `TEST-PRT-06` | Phase 2 |
| `REQ-PRT-08` | Sec 2.2 | Set minimum and maximum reorder thresholds per SKU and trigger low-stock alerts. | `[CLIENT-EXPLICIT]` | Parts Storekeeper | **Implemented — QA/Acceptance Pending** | Reorder levels configured per location and SKU in `part_location_stocks`; low-stock filtering on frontend and backend. | `WBS-E.1.3` | `TEST-PRT-07` | Phase 2 |
| `REQ-PRT-09` | Sec 2.2 | Manage supplier records, purchase orders, goods receipt history, and outstanding vendor balances. | `[CLIENT-EXPLICIT]` | Parts Manager, Finance | **Implemented — QA/Acceptance Pending** | Suppliers, purchase orders, and goods receipt notes (GRN) with line items in `020_purchasing_grn_and_wac.sql`. | `WBS-E.2.2` | `TEST-PRT-08` | Phase 2 |
| `REQ-PRT-10` | Sec 2.2 | Track parts returns to suppliers and customer parts returns with credit note issuance. | `[CLIENT-EXPLICIT]` | Parts Storekeeper, Finance | **Implemented — QA/Acceptance Pending** | Multi-channel returns (`part_returns`) for job returns, supplier returns, and customer returns with inventory reversals in `inventoryService.js`. | `WBS-E.2.3` | `TEST-PRT-09` | Phase 2 |
| `REQ-PRT-11` | Sec 2.2 | Track warranty parts replaced under OEM claim, tagging replaced parts with vehicle VIN and job card reference. | `[CLIENT-EXPLICIT]` | Parts Storekeeper, Warranty Officer | **Implemented — QA/Acceptance Pending** | Quarantine & Warranty Holding location (`LOC-QAR`) and job card tagging in `part_returns` and `stock_movements`. | `WBS-E.3.3` | `TEST-PRT-10` | Phase 2 |
| `REQ-PRT-12` | Sec 2.2 | Compute inventory valuation based on configured costing model (Weighted Average Cost recommended; FIFO optional). | `[CLIENT-EXPLICIT]` | Finance, Parts Manager | **Implemented — QA/Acceptance Pending** | Moving Weighted Average Cost (WAC) formula per SKU and tenant executed dynamically on each GRN in `valuationService.js`. | `WBS-E.5.1` | `TEST-PRT-11` | Phase 2 |
| `REQ-PRT-13` | Sec 2.2 | Generate inventory reporting: Stock on Hand, Stock Value, Fast/Slow-Moving parts, Shortages. | `[CLIENT-EXPLICIT]` | Parts Manager, Director | **Implemented — QA/Acceptance Pending** | Valuation reports by store and tenant, on-hand levels, movement ledger, and low-stock alerts in `valuationService.js` and `InventoryPage.tsx`. | `WBS-E.5.2` | `TEST-REP-02` | Phase 2 |
| `REQ-PRT-14` | Sec 2.2 | Decision required: Formally select FIFO vs. Weighted Average Costing (WAC) for parts valuation. | `[CLIENT-EXPLICIT]` | Finance Manager, Auditor | **Implemented — QA/Acceptance Pending** | Moving Weighted Average Costing (WAC) approved and implemented as tenant-wide policy per SKU (`DEC-04`). | `WBS-E.5.1` | `TEST-PRT-11` | Phase 2 |

---

### 3.4 Service Management — Mechanical Workshop (Section 2.3)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-MEC-01` | Sec 2.3 | Register customer profile and comprehensive vehicle profile with VIN, engine number, model, and registration plate. | `[CLIENT-EXPLICIT]` | Service Advisor | **Partially Implemented** | `vehicles` table has `vin`, `registration`, `make`, `model`, `year`. Lacks engine number. | `WBS-F.1.1` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-02` | Sec 2.3 | Maintain complete vehicle service history accessible to service advisors during check-in. | `[CLIENT-EXPLICIT]` | Service Advisor | **Partially Implemented** | `VehiclesPage.tsx` lists vehicles; history modal is static. DB has relations. | `WBS-F.1.2` | `TEST-MEC-01` | Phase 3 |
| `REQ-MEC-03` | Sec 2.3 | Perform rapid vehicle intake (<90s) capturing odometer, fuel gauge, customer complaints, and initial service request. | `[CLIENT-EXPLICIT]` | Service Advisor | **Verified Implemented** | `NewWorkOrderPage.tsx` captures odometer, fuel level, complaint, walk-in support. | `WBS-F.1.3` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-04` | Sec 2.3 | Create numbered Mechanical Job Cards with unique sequence (e.g. `[ORG]-MEC-2026-XXXX`). | `[CLIENT-EXPLICIT]` | Service Advisor | **Partially Implemented** | Uses generic `WO-XXXX` IDs. Needs departmental prefix. | `WBS-F.1.4` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-05` | Sec 2.3 | Allocate job cards to certified technicians and track operational status (Checked In, Diagnosing, Waiting Parts, In Progress, Quality Check, Ready). | `[CLIENT-EXPLICIT]` | Floor Supervisor, Technician | **Verified Implemented** | `WorkboardPage.tsx`, `SchedulePage.tsx`, `workOrders.routes.js:status` transitions. | `WBS-F.2.1` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-06` | Sec 2.3 | Generate detailed estimates with separate labor operations and parts line items. | `[CLIENT-EXPLICIT]` | Service Advisor | **Partially Implemented** | `estimates` and `estimate_line_items` exist in DB; UI editing is limited. | `WBS-F.3.1` | `TEST-MEC-02` | Phase 3 |
| `REQ-MEC-07` | Sec 2.3 | Record customer approval on estimates prior to commencing chargeable repair work. | `[CLIENT-EXPLICIT]` | Service Advisor, Customer | **Partially Implemented** | `canAdvance()` checks approval in `domain/index.ts`. Lacks digital signature / OTP evidence. | `WBS-F.3.2` | `TEST-MEC-03` | Phase 3 |
| `REQ-MEC-08` | Sec 2.3 | Request and link parts issuance directly to the active mechanical job card. | `[CLIENT-EXPLICIT]` | Technician, Storekeeper | **Partially Implemented** | Backend routes exist; lacks frontend parts requisition modal within Job Card UI. | `WBS-F.2.2` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-09` | Sec 2.3 | Support standard periodic maintenance service packages with bundled labor and parts. | `[CLIENT-EXPLICIT]` | Service Advisor | **Partially Implemented** | `services` catalog exists; lacks package bundle explosion to parts requirements. | `WBS-F.3.3` | `TEST-MEC-04` | Phase 3 |
| `REQ-MEC-10` | Sec 2.3 | Support OEM warranty service jobs with zero customer charge and claim receivable posted to OEM warranty claim subledger. | `[CLIENT-EXPLICIT]` | Warranty Officer, Finance | **Missing** | No warranty billing mode or OEM receivable subledger in `workOrders.routes.js`. | `WBS-F.3.4` | `TEST-MEC-05` | Phase 3 |
| `REQ-MEC-11` | Sec 2.3 | Perform standardized Final Inspection / Quality Control checklist before marking vehicle Ready for Pickup. | `[CLIENT-EXPLICIT]` | Quality Inspector | **Partially Implemented** | `inspection_items` table in DB; UI completion checks basic. | `WBS-F.4.1` | `TEST-MEC-06` | Phase 3 |
| `REQ-MEC-12` | Sec 2.3 | Generate mechanical service invoice aggregating approved labor and consumed parts, updating accounts receivable. | `[CLIENT-EXPLICIT]` | Service Advisor, Cashier | **Partially Implemented** | `invoices` table exists; needs automatic line-item sync from job card upon completion. | `WBS-F.4.2` | `TEST-SCN-02` | Phase 3 |
| `REQ-MEC-13` | Sec 2.3 | Vehicle check-out and delivery status tracking. (Physical Gate Pass is a software-house recommended physical security control to enforce cashier settlement before vehicle exit). | `[RECOMMENDATION]` | Security Gate, Cashier | **Missing** | No gate pass generation or gate checkout enforcement. | `WBS-F.4.3` | `TEST-MEC-07` | Phase 3 |

---

### 3.5 Body & Paint Management (Section 2.4)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-BNP-01` | Sec 2.4 | Provide separate Body & Paint operational module and navigation scope isolated from mechanical service. | `[CLIENT-EXPLICIT]` | B&P Advisor, Manager | **Missing** | No B&P routes, views, or role permissions in current repo. | `WBS-G.1.1` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-02` | Sec 2.4 | Create accident repair job cards recording impact photos, vehicle damage diagrams, and initial assessment. *(Interactive 2D damage canvas is a software-house `[RECOMMENDATION]` for diagrams)*. | `[CLIENT-EXPLICIT]` | B&P Advisor | **Missing** | No damage marking canvas or photo attachment support. | `WBS-G.1.2` | `TEST-BNP-01` | Phase 4 |
| `REQ-BNP-03` | Sec 2.4 | Manage insurance cases including insurance company selection, surveyor details, claim number, and policy data. | `[CLIENT-EXPLICIT]` | B&P Advisor, Insurance Liaison | **Missing** | No insurance claim entity in database or frontend. | `WBS-G.2.1` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-04` | Sec 2.4 | Formulate detailed B&P estimates with surveyor negotiation history and formal insurance approval upload. | `[CLIENT-EXPLICIT]` | B&P Advisor, Surveyor | **Missing** | Estimates table lacks insurance split fields and surveyor approval metadata. | `WBS-G.2.2` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-05` | Sec 2.4 | Support split billing calculations: insurance claim receivable vs. customer deductible / depreciation payable. *(Dual linked invoices proposed per `DEC-05`)*. | `[CLIENT-EXPLICIT]` | B&P Advisor, Finance | **Missing** | Current invoice schema only supports a single customer billable party. | `WBS-G.4.1` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-06` | Sec 2.4 | Track denting, frame straightening, panel replacement, prep, paint booth, and detailing labor operations. | `[CLIENT-EXPLICIT]` | B&P Supervisor, Denters, Painters | **Missing** | Work order tasks table exists in DB, but lacks B&P stage workflows. | `WBS-G.3.1` | `TEST-BNP-02` | Phase 4 |
| `REQ-BNP-07` | Sec 2.4 | Allocate B&P jobs to specialized technicians (denter, painter, polisher) with bay/booth tracking. | `[CLIENT-EXPLICIT]` | B&P Supervisor | **Missing** | Schedule page only models single technician assignment per job. | `WBS-G.3.2` | `TEST-BNP-03` | Phase 4 |
| `REQ-BNP-08` | Sec 2.4 | Track physical vehicle movement through Body & Paint stages (Denting Bay -> Prep Stall -> Paint Booth -> Curing Oven -> Detailing). | `[CLIENT-EXPLICIT]` | B&P Supervisor | **Missing** | No physical location/stall tracking in current codebase. | `WBS-G.3.3` | `TEST-BNP-04` | Phase 4 |
| `REQ-BNP-09` | Sec 2.4 | Record paint, primer, clear coat, and consumable material consumption against individual repair jobs. | `[CLIENT-EXPLICIT]` | B&P Storekeeper, Painter | **Missing** | Inventory movement does not support bulk paint dispensing or mix recipes. | `WBS-G.3.4` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-10` | Sec 2.4 | Generate final Body & Paint invoices with distinct lines for insurance claim settlement and customer payment. | `[CLIENT-EXPLICIT]` | B&P Advisor, Cashier | **Missing** | Invoicing module cannot split payment liability across multiple parties. | `WBS-G.4.2` | `TEST-SCN-03` | Phase 4 |
| `REQ-BNP-11` | Sec 2.4 | Define depreciation recovery rules on insurance parts (e.g. 0% on plastic, 10-30% on metal based on age). Subject to dealership insurance partner agreements. | `[PENDING-DECISION]` | B&P Manager, Finance | **Missing** | Standard Pakistani auto insurance depreciation schedule must be configured (`DEC-05`). | `WBS-G.2.3` | `TEST-BNP-05` | Phase 4 |

---

### 3.6 Sales Management System (Section 2.5)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-SLS-01` | Sec 2.5 | Individual salesperson logins with activity logging and confidential lead assignment. | `[CLIENT-EXPLICIT]` | Salesperson, Sales Manager | **Missing** | No sales roles, leads table, or salesperson-scoped views exist. | `WBS-H.1.1` | `TEST-SCN-05` | Phase 5 |
| `REQ-SLS-02` | Sec 2.5 | Capture customer leads, interest model (supports multi-make catalog; reference models e.g. T2, Dashing), budget, and lead source. | `[CLIENT-EXPLICIT]` | Salesperson | **Missing** | No lead capture entity in schema or frontend. | `WBS-H.1.2` | `TEST-SLS-01` | Phase 5 |
| `REQ-SLS-03` | Sec 2.5 | Record customer interaction history, follow-up logs, scheduled test drives, and communication notes. | `[CLIENT-EXPLICIT]` | Salesperson | **Missing** | No lead interaction / CRM log in codebase. | `WBS-H.1.3` | `TEST-SLS-02` | Phase 5 |
| `REQ-SLS-04` | Sec 2.5 | Salesperson can only view their own assigned leads unless authorized by Sales Manager or Director. | `[CLIENT-EXPLICIT]` | Salesperson, Sales Manager | **Missing** | No row-level ownership filtering implemented in backend middleware. | `WBS-H.1.4` | `TEST-SCN-05` | Phase 5 |
| `REQ-SLS-05` | Sec 2.5 | Create vehicle sales booking orders capturing customer details, CNIC, variant, exterior/interior color, and payment terms. | `[CLIENT-EXPLICIT]` | Salesperson | **Missing** | Current `bookings` table is strictly for workshop service appointments. | `WBS-H.2.1` | `TEST-SCN-01` | Phase 5 |
| `REQ-SLS-06` | Sec 2.5 | Distinguish vehicle sales bookings from workshop service bookings in terminology, schema, and navigation (`DEC-06`). | `[TECHNICAL-NECESSITY]` | Sales, Service, Management | **Missing** | Current schema conflates bookings. Must separate `sales_bookings` from `service_bookings`. | `WBS-H.2.2` | `TEST-SLS-03` | Phase 5 |
| `REQ-SLS-07` | Sec 2.5 | Track customer booking documents (CNIC copy, sales contract, tax filer certificate) in protected storage (`DEC-08`). | `[CLIENT-EXPLICIT]` | Salesperson, Compliance | **Missing** | No file attachment or document management system in current backend. | `WBS-H.2.3` | `TEST-SEC-01` | Phase 5 |
| `REQ-SLS-08` | Sec 2.5 | Track booking deposit payments, milestone installments, and full payment status via cashier receipts. | `[CLIENT-EXPLICIT]` | Salesperson, Cashier | **Missing** | No multi-stage vehicle payment tracking in database. | `WBS-H.3.1` | `TEST-SCN-01` | Phase 5 |
| `REQ-SLS-09` | Sec 2.5 | Manage new vehicle inventory with VIN, chassis number, engine number, color, shipment status, and physical location. | `[CLIENT-EXPLICIT]` | Sales Manager, Inventory | **Missing** | `vehicles` table only models customer-owned vehicles; no commercial vehicle stock entity. | `WBS-H.3.2` | `TEST-SLS-04` | Phase 5 |
| `REQ-SLS-10` | Sec 2.5 | Allocate specific in-stock or incoming VIN to an approved booking order with validation preventing duplicate allocation. | `[CLIENT-EXPLICIT]` | Sales Manager | **Missing** | No allocation engine or uniqueness constraint on VIN assignment. | `WBS-H.3.3` | `TEST-SCN-01` | Phase 5 |
| `REQ-SLS-11` | Sec 2.5 | Support booking changes, vehicle allocation modifications, cancellations, deductions, and refunds under approval workflow. | `[CLIENT-EXPLICIT]` | Sales Manager, Director | **Missing** | No sales booking amendment or cancellation approval mechanism. | `WBS-H.2.4` | `TEST-APP-01` | Phase 5 |
| `REQ-SLS-12` | Sec 2.5 | Generate official Vehicle Sales Tax Invoice upon full payment clearance, transferring ownership in system. | `[CLIENT-EXPLICIT]` | Accounts, Sales Manager | **Missing** | No sales tax invoice template or vehicle ownership transfer event. | `WBS-H.4.1` | `TEST-SCN-01` | Phase 5 |
| `REQ-SLS-13` | Sec 2.5 | Manage vehicle delivery, pre-delivery inspection (PDI) sign-off, customer delivery acknowledgment, and gate pass *(Gate pass is an operational `[RECOMMENDATION]` control)*. | `[CLIENT-EXPLICIT]` | Delivery Specialist, Security | **Missing** | No delivery or gate pass workflow in codebase. | `WBS-H.4.2` | `TEST-SCN-01` | Phase 5 |
| `REQ-SLS-14` | Sec 2.5 | Generate sales performance reports: leads, conversions, booking volume, cancellations, and delivery turnaround. | `[CLIENT-EXPLICIT]` | Sales Manager, Director | **Missing** | No sales analytics in frontend or backend. | `WBS-H.5.1` | `TEST-REP-03` | Phase 5 |

---

### 3.7 Cashier Management (Section 3)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-CSH-01` | Sec 3 | Cashier Management must be integrated natively within Accounts & Finance, operating on the shared ledger. | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | No cashier module or session ledger integration in codebase. | `WBS-D.1.1` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-02` | Sec 3 | Distinct cashier login with restricted permissions (cannot view overall GL, edit invoices, or approve refunds). | `[CLIENT-EXPLICIT]` | Cashier | **Missing** | No dedicated cashier role or permission configuration in `auth.routes.js`. | `WBS-D.1.2` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-03` | Sec 3 | Open cashier daily shift by recording cash drawer opening balance and opening timestamp. | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | No shift opening table or API endpoint in backend. | `WBS-D.2.1` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-04` | Sec 3 | Process receipts for vehicle sales bookings, mechanical invoices, B&P invoices, parts sales, and customer deposits. | `[CLIENT-EXPLICIT]` | Cashier | **Partially Implemented** | Generic `POST /api/invoices/:id/pay` exists; lacks cashier session attribution. | `WBS-D.2.2` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-05` | Sec 3 | Support multiple payment instruments: Cash, Pay Order, Bank Demand Draft, Online Wire (IBFT), POS Credit/Debit Card. | `[CLIENT-EXPLICIT]` | Cashier | **Partially Implemented** | `payments.method` is freeform text; lacks instrument reference, bank branch, cheque #. | `WBS-D.2.3` | `TEST-CSH-01` | Phase 1 |
| `REQ-CSH-06` | Sec 3 | Generate sequentially numbered official money receipts immediately upon payment confirmation. | `[CLIENT-EXPLICIT]` | Cashier, Customer | **Missing** | No receipt sequence generator or receipt printable voucher. | `WBS-D.2.4` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-07` | Sec 3 | Disallow deletion or modification of posted cashier receipts by any user, including the cashier. | `[CLIENT-EXPLICIT]` | Cashier, All Users | **Missing** | No DB-level or application-level immutability enforcement on receipts. | `WBS-D.1.3` | `TEST-SCN-06` | Phase 1 |
| `REQ-CSH-08` | Sec 3 | Corrections to posted receipts must follow an authorized reversal workflow requiring management approval. | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | No receipt reversal endpoint or approval link. | `WBS-D.3.1` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-09` | Sec 3 | Prevent cashiers from approving their own reversal, refund, or discount requests. | `[CLIENT-EXPLICIT]` | Cashier | **Missing** | Segregation of duties validation absent from backend. | `WBS-D.3.2` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-10` | Sec 3 | Perform daily cashier closing: count physical cash, reconcile against system receipts, and declare cash on hand. *(Denomination breakdown is a software-house `[RECOMMENDATION]`)*. | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | No shift closing reconciliation modal or backend logic. | `WBS-D.4.1` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-11` | Sec 3 | Detect and record cash drawer discrepancies (overage / shortage) with mandatory explanation and manager sign-off (`DEC-07`). | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | No discrepancy ledger or alert workflow in backend. | `WBS-D.4.2` | `TEST-SCN-04` | Phase 1 |
| `REQ-CSH-12` | Sec 3 | Maintain full audit trail per transaction: cashier ID, terminal, date/time, instrument reference, session ID. | `[CLIENT-EXPLICIT]` | Auditor, Finance | **Missing** | Existing payment records lack cashier session and terminal metadata. | `WBS-D.4.3` | `TEST-AUD-01` | Phase 1 |

---

### 3.8 Director / Management Login & Executive Dashboard (Section 4 & 10)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-DIR-01` | Sec 4 | Consolidated executive dashboard providing unified visibility across Sales, Mechanical, B&P, Parts, and Accounts. | `[CLIENT-EXPLICIT]` | Director / MD | **Partially Implemented** | `OverviewPage.tsx` shows simple counts for bookings and jobs; lacks multi-dept scope. | `WBS-J.1.1` | `TEST-SCN-07` | Phase 6 |
| `REQ-DIR-02` | Sec 4 | Drill down from any dashboard KPI or summary balance to the supporting transaction records and source vouchers. | `[CLIENT-EXPLICIT]` | Director / MD | **Partially Implemented** | Some cards link to lists, but do not filter by transaction source or ledger journal. | `WBS-J.1.2` | `TEST-SCN-07` | Phase 6 |
| `REQ-DIR-03` | Sec 4, 10 | Real-time vehicle sales monitoring: bookings, vehicle stock, pending allocation, deliveries, cancellations. | `[CLIENT-EXPLICIT]` | Director, Sales Head | **Missing** | No sales metrics exist in backend overview or frontend. | `WBS-J.2.1` | `TEST-REP-03` | Phase 6 |
| `REQ-DIR-04` | Sec 4, 10 | Workshop performance overview: mechanical & B&P active jobs, labor hours billed, bay utilization, pending approvals. | `[CLIENT-EXPLICIT]` | Director, Service Head | **Partially Implemented** | Shows active work order count; lacks labor hours, bay efficiency, or B&P separation. | `WBS-J.2.2` | `TEST-REP-04` | Phase 6 |
| `REQ-DIR-05` | Sec 4, 10 | Spare parts inventory snapshot: stock on hand, valuation, stockouts, fast/slow-moving SKU metrics. | `[CLIENT-EXPLICIT]` | Director, Parts Head | **Partially Implemented** | Shows low stock parts count; lacks valuation and turnover reporting. | `WBS-J.2.3` | `TEST-REP-02` | Phase 6 |
| `REQ-DIR-06` | Sec 4, 10 | Financial health dashboard: cash & bank position, daily receipts, overdue receivables, unpaid supplier bills, net profit. | `[CLIENT-EXPLICIT]` | Director, Finance Head | **Partially Implemented** | Shows outstanding balance; lacks bank balance, expenses, or profit figures. | `WBS-J.2.4` | `TEST-REP-05` | Phase 6 |
| `REQ-DIR-07` | Sec 10 | Explicitly distinguish bookings from invoiced sales, cash collected from receivables, and revenue from profit. | `[CLIENT-EXPLICIT]` | Director, Finance | **Partially Implemented** | `domain/index.ts:financeSummary` separates collected vs invoiced; lacks cost of sales. | `WBS-J.3.1` | `TEST-REP-06` | Phase 6 |
| `REQ-DIR-08` | Sec 10 | Document and display the exact accounting basis used for any profitability calculation (COGS, direct labor, overhead) (`DEC-10`). | `[CLIENT-EXPLICIT]` | Director, Auditor | **Missing** | No profit formula or cost basis documented or rendered in reports. | `WBS-J.3.2` | `TEST-REP-06` | Phase 6 |
| `REQ-DIR-09` | Sec 10 | Role-authorized export of reports and management summaries to Excel and PDF formats. | `[CLIENT-EXPLICIT]` | All Heads, Director | **Partially Implemented** | Button in `DirectoryPage.tsx` emits mock toast; no real CSV/Excel/PDF generator. | `WBS-J.3.3` | `TEST-REP-07` | Phase 6 |

---

### 3.9 Role-Based Access Control (RBAC) & Practical Rules (Section 5)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-RBAC-01` | Sec 5 | Unique credentials and user account for every employee; zero shared or anonymous logins. | `[CLIENT-EXPLICIT]` | All Staff | **Partially Implemented** | `users` table supports individual logins; current dev environment bypasses auth. | `WBS-B.1.1` | `TEST-SEC-02` | Phase 0 |
| `REQ-RBAC-02` | Sec 5 | Configurable permissions across 7 discrete actions: View, Create, Edit, Approve, Export, Reverse, Delete. | `[CLIENT-EXPLICIT]` | System Administrator | **Partially Implemented** | `008_add_permissions_to_memberships.sql` added JSONB column; no action granularity. | `WBS-B.1.2` | `TEST-SEC-03` | Phase 0 |
| `REQ-RBAC-03` | Sec 5.1 | Accounts Manager can access ledgers and reconcile receipts, but cannot alter sales leads, bookings, or job cards. | `[CLIENT-EXPLICIT]` | Accounts Manager | **Missing** | No operational editing boundaries enforced on finance roles in backend routes. | `WBS-B.2.1` | `TEST-RBAC-01` | Phase 0 |
| `REQ-RBAC-04` | Sec 5.1 | Cashier cannot delete posted receipts, modify customer invoices, alter GL ledgers, or approve own refunds. | `[CLIENT-EXPLICIT]` | Cashier | **Missing** | No role check in `invoices.routes.js` or `workOrders.routes.js`. | `WBS-B.2.2` | `TEST-SCN-04` | Phase 0 |
| `REQ-RBAC-05` | Sec 5.1 | Sales Manager can oversee team bookings and reassign stock, but cannot post refunds or change GL accounts. | `[CLIENT-EXPLICIT]` | Sales Manager | **Missing** | No sales authorization policy configured. | `WBS-B.2.3` | `TEST-RBAC-02` | Phase 0 |
| `REQ-RBAC-06` | Sec 5.1, 5.2 | Salesperson can only view their own assigned leads, follow-ups, and bookings; cannot view other salespersons' confidential records or CNIC. | `[CLIENT-EXPLICIT]` | Salesperson | **Missing** | No salesperson row-level security or document access restriction. | `WBS-B.2.4` | `TEST-SCN-05` | Phase 0 |
| `REQ-RBAC-07` | Sec 5.1 | Service Advisor cannot adjust parts stock without a linked parts requisition on an active job card. | `[CLIENT-EXPLICIT]` | Service Advisor | **Missing** | Stock adjust API does not enforce role restriction. | `WBS-B.2.5` | `TEST-RBAC-03` | Phase 0 |
| `REQ-RBAC-08` | Sec 5.1, 5.2 | Body & Paint Advisor cannot edit mechanical job cards; Mechanical Advisor cannot edit B&P job cards. | `[CLIENT-EXPLICIT]` | B&P Advisor, Service Advisor | **Missing** | Work orders are unified; no departmental editing segregation. | `WBS-B.2.6` | `TEST-RBAC-04` | Phase 0 |
| `REQ-RBAC-09` | Sec 5.1 | Parts Storekeeper cannot modify sales records or finance ledgers; adjustments require manager sign-off. | `[CLIENT-EXPLICIT]` | Parts Storekeeper | **Missing** | No permission gate restricting parts staff from invoices. | `WBS-B.2.7` | `TEST-RBAC-05` | Phase 0 |
| `REQ-RBAC-10` | Sec 5.1 | Technicians can only view assigned job instructions and update progress; cannot view financial margins or approve estimates. | `[CLIENT-EXPLICIT]` | Technician | **Partially Implemented** | `SchedulePage.tsx` shows assignments; backend routes do not filter technician view. | `WBS-B.2.8` | `TEST-RBAC-06` | Phase 0 |
| `REQ-RBAC-11` | Sec 5.1 | System Administrator can manage users, roles, and configuration, but cannot silently alter financial entries. | `[CLIENT-EXPLICIT]` | System Administrator | **Missing** | Sysadmin currently inherits wildcard `['*']` access without specialized audit. | `WBS-B.2.9` | `TEST-SCN-06` | Phase 0 |
| `REQ-RBAC-12` | Sec 5.2 | Prevent cross-organization and unauthorized external access to customer records and attachments (`DEC-01`). | `[CLIENT-EXPLICIT]` | External / Unauthorized Users | **Missing** | Default workshop ID fallback permits unauthorized requests to access data in dev mode. | `WBS-B.3.1` | `TEST-SCN-08` | Phase 0 |
| `REQ-RBAC-13` | Sec 5.2 | When an employee leaves or transfers departments, deactivate account immediately while preserving historical attribution. | `[CLIENT-EXPLICIT]` | HR / Admin | **Partially Implemented** | `users.is_active` flag exists; historical FK references use cascade or set null. | `WBS-B.1.3` | `TEST-RBAC-07` | Phase 0 |

---

### 3.10 Audit Trail, Activity Logs & Security (Sections 6 & 7)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-AUD-01` | Sec 6 | Record user ID, role, department, timestamp, IP address, and action for every material transaction. | `[CLIENT-EXPLICIT]` | All Staff, Auditor | **Partially Implemented** | `audit_log` table exists; lacks department, IP address, and consistent trigger. | `WBS-B.4.1` | `TEST-AUD-01` | Phase 0 |
| `REQ-AUD-02` | Sec 6 | Retain previous (`old_values`) and updated (`new_values`) values for material modifications (bookings, vehicle allocations, finance, stock). | `[CLIENT-EXPLICIT]` | Auditor, Director | **Missing** | Current `audit_log` stores single `metadata` JSONB; does not store structured diffs. | `WBS-B.4.2` | `TEST-AUD-02` | Phase 0 |
| `REQ-AUD-03` | Sec 6 | Log all approvals, rejections, financial reversals, permission modifications, login attempts, and document accesses. | `[CLIENT-EXPLICIT]` | Auditor, Compliance | **Missing** | Logins and document views are not currently recorded in `audit_log`. | `WBS-B.4.3` | `TEST-AUD-03` | Phase 0 |
| `REQ-AUD-04` | Sec 6 | Audit logs must be tamper-proof and immutable; ordinary users and administrators cannot edit or delete audit logs. | `[CLIENT-EXPLICIT]` | System (Security) | **Missing** | No database rule or trigger preventing `UPDATE` or `DELETE` on `audit_log`. | `WBS-B.4.4` | `TEST-SCN-06` | Phase 0 |
| `REQ-AUD-05` | Sec 6 | Provide authorized audit log search, filtering, and export interface for Director and external auditors. | `[CLIENT-EXPLICIT]` | Director, Auditor | **Partially Implemented** | `GET /api/activity` exists; lacks advanced filtering by user, date, or entity type. | `WBS-B.4.5` | `TEST-AUD-04` | Phase 0 |
| `REQ-SEC-01` | Sec 7 | Protect customer CNICs, contact details, booking orders, and payment records with role-based authorization and encrypted storage (`DEC-08`). | `[CLIENT-EXPLICIT]` | Compliance, Customer | **Missing** | No field-level protection or encrypted storage for customer CNICs. | `WBS-B.3.2` | `TEST-SEC-01` | Phase 0 |
| `REQ-SEC-02` | Sec 7 | Enforce session timeout (15 mins idle is software-house `[RECOMMENDATION]`) and strong password complexity (min 8 chars, mixed case, numeric, special). | `[TECHNICAL-NECESSITY]` | All Users | **Partially Implemented** | Password min length 6 in `auth.routes.js:16`. JWT expires in 15m; lacks idle tracker. | `WBS-B.1.4` | `TEST-SEC-04` | Phase 0 |
| `REQ-SEC-03` | Sec 7 | Evaluate and plan Multi-Factor Authentication (MFA/TOTP) for privileged accounts (Director, Accounts Manager, SysAdmin). Subject to feasibility check. | `[RECOMMENDATION]` | Privileged Roles | **Missing** | No TOTP/2FA schema or verification in authentication module. Feasibility check planned. | `WBS-B.1.5` | `TEST-SEC-05` | Phase 0 |
| `REQ-SEC-04` | Sec 7 | Prevent cross-organization multi-tenant data leaks across subscriber records and external entities (`DEC-01`). | `[CLIENT-EXPLICIT]` | All Users | **Missing** | Dev bypass assigns default workshop ID. Must enforce strict tenant boundary. | `WBS-B.3.1` | `TEST-SCN-08` | Phase 0 |
| `REQ-SEC-05` | Sec 7 | Automated daily database backups, offsite copy, retention policy (30 days daily, 12 months monthly), and tested restore runbook. | `[TECHNICAL-NECESSITY]` | DevOps / Sysadmin | **Missing** | No automated backup script or restore verification test in repo. | `WBS-K.1.1` | `TEST-OPS-01` | Phase 7 |

---

### 3.11 Approval & Authorization Workflows (Section 8)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-APP-01` | Sec 8 | Vehicle sales booking cancellation, refund, and deduction requests must follow an authorized approval workflow. | `[CLIENT-EXPLICIT]` | Sales Manager, Director | **Missing** | No sales booking cancellation entity or workflow in codebase. | `WBS-I.1.1` | `TEST-APP-01` | Phase 5 |
| `REQ-APP-02` | Sec 8 | Vehicle stock re-allocation, delivery exceptions, and non-standard vehicle sales discounts require approval. | `[CLIENT-EXPLICIT]` | Sales Manager, Director | **Missing** | No vehicle allocation approval schema exists. | `WBS-I.1.2` | `TEST-APP-02` | Phase 5 |
| `REQ-APP-03` | Sec 8 | Dealership expense claims exceeding configured threshold (e.g. > PKR 25,000) require Accounts Manager / Director approval. | `[CLIENT-EXPLICIT]` | Accounts Manager, Director | **Missing** | `expenses` table has no approval status or approval workflow. | `WBS-I.1.3` | `TEST-APP-03` | Phase 1 |
| `REQ-APP-04` | Sec 8 | Cashier receipt reversals, payment cancellations, and ledger corrections require Accounts Manager approval. | `[CLIENT-EXPLICIT]` | Accounts Manager | **Missing** | No reversal approval logic implemented. | `WBS-I.1.4` | `TEST-SCN-04` | Phase 1 |
| `REQ-APP-05` | Sec 8 | Parts stock adjustments, manual write-offs, and quantity corrections require Parts Manager / Director approval. | `[CLIENT-EXPLICIT]` | Parts Manager, Director | **Implemented — QA/Acceptance Pending** | `stock_adjustment` approval category in `approvalEngine.js`; manager approval triggers `applyStockAdjustment`. | `WBS-I.1.5` | `TEST-PRT-05` | Phase 2 |
| `REQ-APP-06` | Sec 8 | Mechanical and B&P estimate discounts exceeding standard threshold (> 5%) require Service Manager approval. | `[CLIENT-EXPLICIT]` | Service Manager, B&P Manager | **Missing** | `estimates` table stores flat total without discount approval checks. | `WBS-I.1.6` | `TEST-APP-04` | Phase 3 |
| `REQ-APP-07` | Sec 8 | Customer credit sales and post-dated repair releases require Director authorization. | `[CLIENT-EXPLICIT]` | Accounts Manager, Director | **Missing** | No credit clearance flag in work orders or billing. | `WBS-I.1.7` | `TEST-APP-05` | Phase 1 |
| `REQ-APP-08` | Sec 8 | Every approval record must log requester ID, approver ID, timestamp, approval decision, reason, and transaction link. | `[CLIENT-EXPLICIT]` | System | **Partially Implemented** | `estimate_authorizations` exists in DB; lacks universal multi-domain approval table. | `WBS-I.2.1` | `TEST-APP-06` | Phase 0 |
| `REQ-APP-09` | Sec 8 | Prevent segregation of duties violations: a user cannot approve their own submission under any circumstance. | `[CLIENT-EXPLICIT]` | System (Security) | **Missing** | No check verifying `requester_id != approver_id` in authorization logic. | `WBS-I.2.2` | `TEST-SCN-04` | Phase 0 |

---

### 3.12 Acceptance & Demonstration Scenarios (Section 12)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-SCN-01` | Sec 12.1 | Scenario 1: Create customer & vehicle booking, record payment, issue receipt, invoice vehicle, record delivery. | `[CLIENT-EXPLICIT]` | Sales, Cashier, Accounts | **Missing** | Sales workflow absent. Needs end-to-end integration. | `WBS-H.1-4`, `WBS-D.2` | `TEST-SCN-01` | Phase 5 |
| `REQ-SCN-02` | Sec 12.2 | Scenario 2: Create mechanical job card, request/issue parts, record labor, invoice job, receive payment, update GL/stock. | `[CLIENT-EXPLICIT]` | Mechanical, Parts, Cashier | **Partially Implemented** | Work order and parts exist separately; lacks automated issuance & GL posting. | `WBS-F.1-4`, `WBS-E.3` | `TEST-SCN-02` | Phase 3 |
| `REQ-SCN-03` | Sec 12.3 | Scenario 3: Create B&P repair with insurance split, record paint/materials, complete QC, invoice split, deliver. | `[CLIENT-EXPLICIT]` | B&P, Insurance, Cashier | **Missing** | B&P module absent. Split invoicing absent. | `WBS-G.1-4` | `TEST-SCN-03` | Phase 4 |
| `REQ-SCN-04` | Sec 12.4 | Scenario 4: Cashier opening balance, multi-source receipts, daily closing, discrepancy detection, controlled reversal. | `[CLIENT-EXPLICIT]` | Cashier, Accounts Manager | **Missing** | Cashier session and reconciliation logic absent. | `WBS-D.1-4` | `TEST-SCN-04` | Phase 1 |
| `REQ-SCN-05` | Sec 12.5 | Scenario 5: Demonstrate Salesperson A cannot access Salesperson B's confidential leads, customer records, or CNIC. | `[CLIENT-EXPLICIT]` | Sales, Compliance | **Missing** | Row-level ownership filtering absent. | `WBS-B.2.4` | `TEST-SCN-05` | Phase 5 |
| `REQ-SCN-06` | Sec 12.6 | Scenario 6: Demonstrate ordinary users and admins cannot delete posted financial records or tamper with audit logs. | `[CLIENT-EXPLICIT]` | Auditor, Security | **Missing** | Immutability triggers and API restrictions absent. | `WBS-B.4.4`, `WBS-C.1.4` | `TEST-SCN-06` | Phase 0 |
| `REQ-SCN-07` | Sec 12.7 | Scenario 7: Demonstrate Director consolidated dashboard and seamless drill-down to underlying departmental vouchers. | `[CLIENT-EXPLICIT]` | Director / MD | **Partially Implemented** | Basic dashboard exists; lacks cross-dept drill-down to journal lines. | `WBS-J.1.1` | `TEST-SCN-07` | Phase 6 |
| `REQ-SCN-08` | Sec 12.8 | Scenario 8: Demonstrate cross-dealership and external unauthorized requests receive 403 Forbidden and trigger security alert. | `[CLIENT-EXPLICIT]` | Security, DevOps | **Missing** | Dev bypass must be eliminated in production builds. | `WBS-B.3.1` | `TEST-SCN-08` | Phase 0 |

---

### 3.13 Technical Deliverables & Operations (Sections 11 & 13)

| Requirement ID | Source Section | Requirement Statement & Acceptance Behavior | Type | Affected Dept & Role | Status | Code Evidence & Verification | Linked WBS | Linked Test / Scenario | Delivery Phase |
|---|---|---|---|---|---|---|---|---|---|
| `REQ-ADM-01` | Sec 11 | Central administration panel to manage staff logins, roles, permissions, departments, and approval limits. | `[CLIENT-EXPLICIT]` | System Administrator | **Partially Implemented** | `EmployeesPage.tsx` shows table; lacks granular permission checkboxes or limits. | `WBS-A.2.1` | `TEST-ADM-01` | Phase 0 |
| `REQ-ADM-02` | Sec 11 | Concurrent user performance for 50+ simultaneous dealership users with <500ms API response time. | `[TECHNICAL-NECESSITY]` | All Users | **Unverified** | No load test scripts currently in repository. | `WBS-K.2.1` | `TEST-PERF-01` | Phase 7 |
| `REQ-ADM-03` | Sec 11 | Strict input validation preventing duplicate customers (by phone/CNIC) and duplicate receipt numbers. | `[TECHNICAL-NECESSITY]` | All Users | **Partially Implemented** | Phone check in `customers.routes.js:160`; lacks unique constraint on CNIC/receipts. | `WBS-A.1.3` | `TEST-ADM-02` | Phase 0 |
| `REQ-ADM-04` | Sec 11 | Complete data export utility (JSON/CSV) ensuring subscribers own all data. | `[CLIENT-EXPLICIT]` | Director, Management | **Missing** | No bulk data export package in backend. | `WBS-K.3.1` | `TEST-ADM-03` | Phase 7 |
| `REQ-DEL-01` | Sec 13 | Provide module-wise implementation plan, milestones, and estimated delivery schedule with week ranges. | `[CLIENT-EXPLICIT]` | Delivery Lead | **Verified Implemented** | Delivered in `docs/planning/pitperks-dms-implementation-plan.md`. | `WBS-K.4.1` | `N/A` | Phase 0 |
| `REQ-DEL-02` | Sec 13 | Provide comprehensive user training manuals, SOPs, and administrator operating guides. | `[CLIENT-EXPLICIT]` | Training Lead | **Missing** | User manuals and SOPs to be generated during UAT. | `WBS-K.4.2` | `N/A` | Phase 7 |
| `REQ-DEL-03` | Sec 13 | Provide formal operational support documentation defining severity response times and bug-fix commitments. | `[CLIENT-EXPLICIT]` | Support Lead | **Verified Implemented** | Operational support framework documented in `docs/planning/pitperks-dms-decisions-and-risks.md`. | `WBS-K.4.3` | `N/A` | Phase 7 |

---

## 4. Legacy Data Migration & Mapping Strategy

### 4.1 PitPerks Schema Evolution to Dealership DMS Architecture

```mermaid
flowchart TD
    subgraph PitPerksLegacy["PitPerks Legacy Entities (Current Schema)"]
        LP_WS[workshops<br/>Single Workshop]
        LP_USR[users & memberships<br/>Roles: owner, tech]
        LP_CUST[customers<br/>full_name, phone]
        LP_VEH[vehicles<br/>registration, make, model]
        LP_WO[work_orders<br/>Generic Repair Order]
        LP_PRT[parts & purchase_orders<br/>stock, unit_cost]
        LP_INV[invoices & payments<br/>Simple Billing]
    end

    subgraph PitPerksTarget["PitPerks Dealership DMS (Target Schema)"]
        DMS_DEALER[organizations & departments<br/>Configurable Organization<br/>(Sales, Mech, B&P, Parts, Finance)]
        DMS_AUTH[users, roles, permissions<br/>Granular 7-Action RBAC<br/>Salesperson Scoping]
        DMS_CUST[customers & documents<br/>CNIC, Tax Status, File Storage]
        DMS_VEH[vehicles & commercial_stock<br/>Customer Fleet + Commercial VIN Stock]
        DMS_JC[mechanical_job_cards & bnp_job_cards<br/>Service & Accident Repair]
        DMS_INV[parts_master, locations, movements<br/>Multi-Store, WAC/FIFO, OEM Tagging]
        DMS_FIN[general_ledger, cashier_sessions<br/>Double-Entry GL, Multi-Payment Cashier]
    end

    LP_WS -->|Migrate & Scope| DMS_DEALER
    LP_USR -->|Enrich Roles| DMS_AUTH
    LP_CUST -->|Add CNIC & KYC| DMS_CUST
    LP_VEH -->|Split Customer vs Stock| DMS_VEH
    LP_WO -->|Migrate to Mechanical| DMS_JC
    LP_PRT -->|Assign Store & WAC| DMS_INV
    LP_INV -->|Backfill Journal Entries| DMS_FIN
```

### 4.2 Entity Mapping Rules

1. **Workshops $\rightarrow$ Organizations & Departments**:
   - `workshops.id = '00000000-0000-0000-0000-000000000001'` re-scoped as default primary organization.
   - Seed default department rows:
     - `DEP-SLS` (Vehicle Sales)
     - `DEP-MEC` (Mechanical Workshop)
     - `DEP-BNP` (Body & Paint)
     - `DEP-PRT` (Spare Parts)
     - `DEP-ACC` (Accounts & Finance)
2. **Users & Memberships $\rightarrow$ Departmental RBAC**:
   - Owner user `Hassan Ahmed` mapped to `Executive / Managing Director` with dealership-wide access.
   - Technician memberships updated with department foreign key `DEP-MEC`.
   - Permissions column migrated from JSON array to normalized `role_permissions` join table with action flags.
3. **Customers $\rightarrow$ Customer Profiles**:
   - Preserve all existing records in `customers` table (`0 rows` currently after cleanup).
   - Add columns: `cnic` (encrypted, unique), `ntn`, `filer_status`, `address_line2`, `emergency_contact`.
4. **Vehicles $\rightarrow$ Customer Vehicles vs. Commercial Vehicle Stock**:
   - Existing `vehicles` table preserved strictly for customer-owned vehicles visiting for service.
   - Create new `commercial_vehicle_stock` table for new inventory carrying VIN, Engine Number, Color, PDI status, and booking allocation status.
5. **Work Orders $\rightarrow$ Mechanical Job Cards**:
   - Existing `work_orders` table retained as `job_cards` with `department_id = 'DEP-MEC'`.
   - Statuses mapped: `checked_in` $\rightarrow$ `Checked In`, `in_progress` $\rightarrow$ `In Progress`, `completed` $\rightarrow$ `Ready for QC`.
6. **Parts $\rightarrow$ Multi-Location Parts Master**:
   - Preserve existing `parts` catalog. Add OEM categorization and assign default warehouse location `Main Store` (`LOC-MAIN-01`).
7. **Invoices $\rightarrow$ General Ledger Migration**:
   - For all legacy paid invoices, generate retrospective balancing journal entries:
     - $\text{Debit: Cash/Bank Account (1010)}$
     - $\text{Credit: Service Labor Revenue (4010)} \text{ and Spare Parts Revenue (4020)}$

---

## 5. Decision & Ambiguity Register

For the authoritative decision register, consequences, and approval statuses, see [pitperks-dms-decisions-and-risks.md](pitperks-dms-decisions-and-risks.md).

| Decision ID | Spec Section | Topic & Question | Options Considered | Recommended Decision & Rationale | Blocked WBS Tasks | Sign-off Status |
|---|---|---|---|---|---|---|
| `DEC-00` | Scope | **Product Identity**: Commissioned client solution vs independent product? | **A**: Client contract.<br/>**B**: Independent PitPerks product. | **Option B (Independent PitPerks)**. Source document used as domain feature reference. | None | **Confirmed by Owner (`@aim1sh`)** |
| `DEC-01` | Sec 1, 7 | **PitPerks Tenancy & Deployment Model**: Dedicated database vs multi-tenant SaaS? | **A**: Multi-tenant SaaS with row-level security.<br/>**B**: Dedicated single-tenant database instance.<br/>**C**: Hybrid. | **Option A (Multi-Tenant SaaS with Strict Row-Level Security)** for scalable product hosting. | `TASK-A.1.1.1` to `TASK-A.1.1.4` | **Pending Owner Approval** |
| `DEC-02` | Sec 2.1 | **General Ledger Posting Trigger**: Real-time synchronous posting vs asynchronous batch? | **A**: Real-time synchronous.<br/>**B**: Async queue.<br/>**C**: End-of-day batch. | **Option A (Real-Time Synchronous)** inside DB transaction. Guarantees subledger/GL balance integrity. | `TASK-C.1.1.3` | **Pending Owner Approval** |
| `DEC-03` | Sec 2.1, 10 | **Taxation Policies & Regional Compliance**: Hardcoded tax rates vs configurable rules engine (PRA 16%, GST)? | **A**: Hardcoded.<br/>**B**: Configurable engine.<br/>**C**: Manual entry. | **Option B (Configurable Rules Engine)** with department presets (PRA 16% on labor, GST on vehicles). | `TASK-C.1.1.2`, `TASK-F.3.1.3` | **Pending Owner Approval** |
| `DEC-04` | Sec 2.2 | **Inventory Costing Valuation**: Weighted Average Costing (WAC) vs FIFO for spare parts? | **A**: FIFO.<br/>**B**: WAC.<br/>**C**: Standard price. | **Option B (Weighted Average Costing)** per IAS 2 and auto 3S industry standard. | `TASK-E.2.1.2` | **Pending Owner Approval** |
| `DEC-05` | Sec 2.4 | **Body & Paint Split Billing**: Dual linked invoices vs single split invoice? | **A**: Single invoice.<br/>**B**: Dual linked invoices.<br/>**C**: Offline tracking. | **Option B (Dual Linked Invoices)**. Enables independent insurance credit aging without blocking customer delivery. | `TASK-G.2.1.3` | **Pending Owner Approval** |
| `DEC-06` | Sec 2.5 | **Vehicle Sales Terminology**: Separation between sales bookings and workshop service appointments. | **A**: Overload table.<br/>**B**: Clean physical separation. | **Option B (Physical Separation)**: `service_appointments` for workshop; `sales_bookings` for new vehicle sales. | `TASK-H.2.1.1` | **Pending Owner Approval** |
| `DEC-07` | Sec 3 | **Cashier Daily Closing Discrepancies**: Permissible tolerance for cash drawer variance at closing? | **A**: Zero tolerance.<br/>**B**: Soft stop with approval.<br/>**C**: Auto write-off. | **Option B (Recorded Discrepancy with Manager Approval)** posting to `Cash Short/Over (5090)`. | `TASK-D.3.1.1` | **Pending Owner Approval** |
| `DEC-08` | Sec 5, 7 | **Customer CNIC Storage & Signed URLs**: Cloud object storage vs database bytea? | **A**: Unencrypted disk.<br/>**B**: Database bytea.<br/>**C**: Encrypted S3/MinIO. | **Option C (Encrypted Object Storage with Signed URLs)** with 15-minute expiry and audit logging. | `TASK-B.2.1.2` | **Pending Owner Approval** |
| `DEC-09` | Sec 8 | **Walk-in Intake Policy (Issue #50)**: Walk-in service intakes — retrospective booking vs decoupled entity? | **A**: Synthetic booking.<br/>**B**: Decoupled work order. | **Option B (Decoupled Work Order)** with calendar view overlay for accurate arrival analytics. | `TASK-F.1.1.3` | **Pending Owner Approval** |
| `DEC-10` | Sec 10 | **Dealership Profitability Basis**: Gross margin definition on Director dashboard? | **A**: Revenue - Parts.<br/>**B**: Standard Gross Margin.<br/>**C**: Full overhead absorption. | **Option B (Documented Gross Margin)**: Parts Revenue - WAC Cost; Labor Revenue - Direct Labor Allocation. | `TASK-J.1.1.2` | **Pending Owner Approval** |

