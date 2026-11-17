# PitPerks Management System — Phased Implementation Plan & Business Rule Architecture

**Document Reference**: `PP-DMS-IMP-001`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Reference Document**: Features informed by *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"*  
**Author**: Delivery Lead & Software Architect  
**Product Governance**: `@aim1sh` (Product Owner)  
**Status**: Formal Baseline with Confirmed Product Identity  

---

## 1. Integrated Departmental Contracts & Business Rule Matrix

Before scheduling implementation phases, all cross-departmental integration events, stock movements, and financial postings must be formally specified.

### 1.1 Departmental Event Integration Specifications

```mermaid
sequenceDiagram
    autonumber
    actor Cust as Customer / Buyer
    actor Adv as Sales / Service Advisor
    participant Ops as Operational Engine (Sales / Service / B&P)
    participant Prt as Parts Store (Inventory)
    participant Csh as Cashier Terminal
    participant Acc as Accounts & General Ledger

    Note over Ops,Acc: Flow 1: Sales Vehicle Booking to Cashier & Ledger
    Adv->>Ops: Create Sales Booking (Model, Variant, Total Price)
    Ops->>Csh: Generate Payment Voucher (Deposit Required)
    Cust->>Csh: Submit Payment (Cash / Pay Order / IBFT)
    Csh->>Acc: Post Receipt & Update Ledger (Dr Cash 1010, Cr Customer Advance 2020)
    Acc-->>Ops: Booking Marked "Confirmed / Active"

    Note over Ops,Acc: Flow 2: Mechanical / B&P Service to Parts & Billing
    Adv->>Ops: Open Job Card & Request Spare Parts
    Ops->>Prt: Check Staging Stock & Reserve
    Prt->>Ops: Issue Parts to Job Card (Stock decrements automatically)
    Adv->>Ops: Complete Repair & Inspection Checklist
    Ops->>Acc: Generate Service Invoice (Labor + Consumed Parts)
    Cust->>Csh: Settle Invoice Balance
    Csh->>Acc: Post Receipt & Release Gate Pass (Dr Cash 1010, Cr AR 1050)
```

#### Event Mapping Table

| Integration Event | Triggering Module | Source Record | Stock Movement Effect | Financial / Ledger Effect | Required Approval | Failure Recovery / Rollback |
|---|---|---|---|---|---|---|
| **E-01: Vehicle Booking Deposit** | Vehicle Sales | `sales_bookings` | None | $\text{Dr Cash/Bank (1010/1012)}$<br/>$\text{Cr Customer Advance (2020)}$ | None (Standard) | Atomic DB Transaction. On failure, receipt is voided; booking remains `pending_payment`. |
| **E-02: Vehicle Invoicing & Delivery** | Vehicle Sales | `sales_bookings` | Decrements `dealership_vehicle_stock` (Status: `delivered`) | $\text{Dr Cust Advance (2020)}$<br/>$\text{Dr COGS - Vehicles (5010)}$<br/>$\text{Cr Vehicle Sales Rev (4001)}$<br/>$\text{Cr Vehicle Inventory (1060)}$<br/>$\text{Cr Sales Tax (2050)}$ | Sales Manager & Accounts Clearance | Verification of full payment required. If unallocated or unpaid, invoice generation aborts. |
| **E-03: Job Card Parts Issuance** | Mechanical / B&P | `work_orders` / `bnp_job_cards` | Decrements `part_location_stocks` in workshop location | Added to Work Order invoice line items as work-in-progress cost | Storekeeper sign-off | Checks on-hand stock $\ge$ requested quantity. Blocks issuance if negative stock would result. |
| **E-04: Service Invoice Generation** | Mechanical Service | `work_orders` | Consumed parts finalized | $\text{Dr Accounts Receivable (1050)}$<br/>$\text{Dr COGS - Parts (5020)}$<br/>$\text{Cr Labor Revenue (4010)}$<br/>$\text{Cr Parts Revenue (4020)}$<br/>$\text{Cr Inventory Asset (1070)}$<br/>$\text{Cr PRA Sales Tax (2050)}$ | Service Advisor | If line item pricing fails, invoice creation rolls back; job card remains `ready_for_invoice`. |
| **E-05: B&P Split Invoicing** | Body & Paint | `bnp_job_cards` | Consumed paint & parts finalized | **Invoice 1 (Insurance)**:<br/>$\text{Dr Insurance AR (1052)}$<br/>$\text{Cr B&P Revenue (4030)}$<br/>**Invoice 2 (Customer)**:<br/>$\text{Dr Customer AR (1050)}$<br/>$\text{Cr B&P Deductible Rev (4031)}$ | B&P Manager, Insurance Surveyor | Both invoices generated in single transaction. If either invoice fails, transaction rolls back. |
| **E-06: Cashier Daily Shift Closing** | Cashier | `cashier_sessions` | None | If Discrepancy:<br/>$\text{Dr/Cr Cash Short/Over (5090)}$<br/>$\text{Cr/Dr Cash Drawer (1011)}$ | Accounts Manager approval if discrepancy $>0$ | Shift status cannot be marked `closed` if physical denomination count is empty. |

---

### 1.2 Proposed State Transition Machines

#### 1. Vehicle Sales Booking Lifecycle
$$\text{Draft} \xrightarrow{\text{Submit}} \text{Pending Payment} \xrightarrow{\text{Deposit Paid}} \text{Confirmed} \xrightarrow{\text{Allocate VIN}} \text{Allocated} \xrightarrow{\text{Full Payment}} \text{Invoiced} \xrightarrow{\text{PDI Sign-off}} \text{Delivered}$$
- **Exceptional / Hold Paths**:
  - `Confirmed / Allocated` $\xrightarrow{\text{Cancellation Request}}$ `Pending Cancellation Approval` $\xrightarrow{\text{Director Approved}}$ `Cancelled / Refund Pending` $\xrightarrow{\text{Cashier Payout}}$ `Refunded`.
  - `Allocated` $\xrightarrow{\text{Re-allocation Request}}$ `Pending Allocation Change` $\xrightarrow{\text{Sales Manager Approved}}$ `Allocated to New Booking`.

#### 2. Mechanical Job Card Lifecycle
$$\text{Checked In} \xrightarrow{\text{Technician Assigned}} \text{Diagnosing} \xrightarrow{\text{Estimate Formulated}} \text{Awaiting Approval} \xrightarrow{\text{Customer Approved}} \text{In Progress} \xrightarrow{\text{Work Complete}} \text{Quality Check} \xrightarrow{\text{QC Passed}} \text{Ready for Invoicing} \xrightarrow{\text{Invoiced}} \text{Ready for Pickup} \xrightarrow{\text{Settled & Gate Pass}} \text{Delivered}$$
- **Exceptional / Hold Paths**:
  - `Awaiting Approval` $\xrightarrow{\text{Customer Declines Estimate}}$ `Declined / Re-estimate Required` or `Released without Repair (Inspection Fee Only)`.
  - `In Progress` $\xrightarrow{\text{Parts Stockout Detected}}$ `Waiting for Parts` $\xrightarrow{\text{GRN Parts Received}}$ `In Progress`.

#### 3. Body & Paint Insurance Repair Lifecycle
$$\text{Intake & Damage Tagged} \xrightarrow{\text{Surveyor Inspected}} \text{Estimate Submitted} \xrightarrow{\text{Insurance Approved}} \text{Denting / Frame} \xrightarrow{\text{Prep Stall}} \text{Paint Booth & Curing} \xrightarrow{\text{Detailing}} \text{Final QC} \xrightarrow{\text{Split Invoiced}} \text{Deductible Settled} \xrightarrow{\text{Gate Pass Issued}} \text{Vehicle Delivered}$$

#### 4. Cashier Shift Session Lifecycle
$$\text{Opening Declared} \xrightarrow{\text{Shift Active (Transacting)}} \text{Count Submitted} \xrightarrow{\text{Reconciled}} \text{Closed}$$
- If variance exists: $\text{Count Submitted} \xrightarrow{\text{Discrepancy Flagged}} \text{Manager Sign-Off Required} \xrightarrow{\text{Approved with Adjustment}} \text{Closed}$.

---

### 1.3 Handling Practical Operational Edge Cases

1. **Estimate Declined by Customer**:
   - The job card cannot advance to `in_progress`.
   - The advisor can either revise the estimate (removing non-essential line items) or trigger "Close without Repair", generating a minimal diagnostics/inspection fee invoice.
2. **Work-in-Progress Job Holds**:
   - If an unexpected mechanical defect is uncovered during repair, the technician flags `Job Hold — Additional Work Found`.
   - An supplementary estimate is spawned. The job card remains on hold until the customer approves the incremental cost.
3. **Customer Parts Return / Job Card Surplus**:
   - If a parts box was opened but part unneeded, the technician initiates a `Job Card Parts Return`.
   - The storekeeper inspects and restocks the item; the system automatically removes the line item from the active job card and decrements work-in-progress cost.
4. **Correction of Posted Accounting Records**:
   - Deletion of posted invoices, receipts, or journal vouchers is strictly prohibited at both the API and database levels.
   - Any correction requires an official `Credit Note` (for invoices) or `Authorized Reversal Voucher` (for receipts), cross-referencing the original document ID and audited with user, timestamp, and reason.

---

## 2. Indicative Development Phasing

The implementation is structured into **8 sequential phases** designed to deploy foundational access control and financial ledgers early, ensuring operational modules build on robust accounting and audit contracts.

```mermaid
flowchart TD
    P0["Phase 0: Foundation, RBAC, Dealership Isolation & Audit (Weeks 1-2)"]
    P1["Phase 1: Accounts, Finance & Cashier Core (Weeks 3-5)"]
    P2["Phase 2: Parts Master & Inventory Management (Weeks 6-8)"]
    P3["Phase 3: Mechanical Workshop Evolution (Weeks 9-11)"]
    P4["Phase 4: Body & Paint Distinct Operations & Insurance (Weeks 12-14)"]
    P5["Phase 5: Vehicle Sales Management System (Weeks 15-18)"]
    P6["Phase 6: Director Executive Dashboard & BI (Weeks 19-20)"]
    P7["Phase 7: Hardening, Data Migration, UAT & Go-Live (Weeks 21-22)"]

    P0 --> P1
    P1 --> P2
    P2 --> P3
    P3 --> P4
    P1 --> P5
    P3 --> P6
    P4 --> P6
    P5 --> P6
    P6 --> P7
```

---

### Phase 0: Organization Hierarchy, Access Control, Confidentiality & Audit Foundation

> 📄 **Active Phase Checklist & Specification**: See [`pitperks-phase-0-implementation-plan.md`](pitperks-phase-0-implementation-plan.md) for atomic checklists, technical schemas, API contracts, and PR delivery packages.

- **Objective**: Establish PitPerks multi-department organization structure (Sales, Mechanical Workshop, Body & Paint, Spare Parts, Accounts & Finance), eliminate development security bypasses, enforce strict 7-action RBAC, build encrypted document vault, and activate immutable audit logging.
- **Included Requirements**: `REQ-STR-01` to `REQ-STR-06`, `REQ-RBAC-01` to `REQ-RBAC-13`, `REQ-AUD-01` to `REQ-AUD-05`, `REQ-SEC-01` to `REQ-SEC-04`, `REQ-APP-08`, `REQ-APP-09`, `REQ-ADM-01`.
- **WBS Packages**: `WBS-A.1.1`, `WBS-A.1.2`, `WBS-A.2.1`, `WBS-B.1.1`, `WBS-B.2.1`, `WBS-B.3.1`, `WBS-I.1.1`.
- **Entry Conditions**: Clean git baseline on `main`; PostgreSQL database accessible.
- **Parallel Work Streams**:
  - *Stream 1*: Database migrations for organization departments, normalized RBAC, encrypted documents, and audit triggers.
  - *Stream 2*: Frontend login page, session timeout listener, and administration user console.
- **Test Work**:
  - Test suite `test/auth-rbac.test.js`: Proves 401 on missing token, 403 on role violation, and immutability of audit log.
- **Demonstration Script**:
  1. Log in as System Administrator; create a new Salesperson account.
  2. Verify deactivating the account immediately blocks subsequent API requests.
  3. Attempt to delete an audit log row via direct SQL; verify PostgreSQL trigger blocks the operation.
- **Exit Criteria**: 100% test pass on RBAC and audit; zero unauthenticated endpoints accessible without valid token.
- **Effort Range**: 2 Weeks (10 Working Days) | 26 Story Points | Risks: Disruption of legacy frontend dev workflow.

---

### Phase 1: Accounts, Finance Core & Cashier Management

- **Objective**: Deploy double-entry General Ledger, Chart of Accounts, operating expense workflow, Cashier shift session management, multi-instrument receipting, and shift reconciliation.
- **Included Requirements**: `REQ-ACC-01` to `REQ-ACC-12`, `REQ-CSH-01` to `REQ-CSH-12`, `REQ-APP-03`, `REQ-APP-04`.
- **WBS Packages**: `WBS-C.1.1`, `WBS-C.2.1`, `WBS-C.3.1`, `WBS-D.1.1`, `WBS-D.2.1`, `WBS-D.3.1`.
- **Entry Conditions**: Phase 0 completed; department hierarchy and RBAC operational.
- **Parallel Work Streams**:
  - *Stream 1*: Double-entry General Ledger engine, journal balancing validation, trial balance queries.
  - *Stream 2*: Cashier terminal UI, shift opening/closing modal, receipt voucher generator.
- **Test Work**:
  - Test suite `test/finance-cashier.test.js`: Validates debit/credit balancing, sequential receipt numbering, and segregation of duties on reversals.
- **Demonstration Script**:
  1. Cashier opens daily shift declaring PKR 10,000 opening cash.
  2. Cashier issues official receipt for customer advance; verify journal entry auto-posts.
  3. Attempt self-approval of a receipt reversal; verify system rejects with 403.
  4. Perform daily shift closing with physical denomination count; verify discrepancy detection.
- **Exit Criteria**: All receipts post double-entry vouchers; cashier closing reconciles without silent overwrites.
- **Effort Range**: 3 Weeks (15 Working Days) | 36 Story Points | Risks: Accounting policy validation delays.

---

### Phase 2: Spare Parts Catalog, Multi-Store Inventory & Purchasing

- **Objective**: Implement multi-make parts master catalog with OEM tagging, multi-store warehouse locations, purchase orders, Goods Receipt Notes (GRN) with Weighted Average Costing (WAC), and approval-gated adjustments.
- **Included Requirements**: `REQ-PRT-01` to `REQ-PRT-14`, `REQ-APP-05`.
- **WBS Packages**: `WBS-E.1.1`, `WBS-E.2.1`, `WBS-E.3.1`.
- **Entry Conditions**: Phase 1 completed; Chart of Accounts seeded with inventory asset accounts.
- **Parallel Work Streams**:
  - *Stream 1*: Multi-location bin storage schema, WAC recalculation engine, GRN accounts payable integration.
  - *Stream 2*: Inventory UI location tabs, stock adjustment workflow, purchase order management.
- **Test Work**:
  - Test suite `test/inventory-wac.test.js`: Proves WAC updates accurately across varying purchase prices; verifies negative stock prevention.
- **Demonstration Script**:
  1. Create PO for 10 oil filters at PKR 1,500; receive via GRN into Main Store; verify WAC and AP ledger entry.
  2. Transfer 5 filters to Workshop Dispensing location.
  3. Submit stock adjustment request for damaged filter; approve via Parts Manager login; verify inventory ledger reduction.
- **Exit Criteria**: Parts on hand accurately tracked per store; GRN automatically updates inventory asset and AP liability.
- **Effort Range**: 3 Weeks (15 Working Days) | 32 Story Points | Risks: Parts catalog data cleansing.

---

### Phase 3: Service Management — Mechanical Workshop Evolution

- **Objective**: Refactor PitPerks work orders into specialized Mechanical Job Cards, technician bay allocation, service package explosion, warranty claim tagging, and gate pass release.
- **Included Requirements**: `REQ-MEC-01` to `REQ-MEC-13`, `REQ-APP-06`.
- **WBS Packages**: `WBS-F.1.1`, `WBS-F.2.1`, `WBS-F.3.1`.
- **Entry Conditions**: Phase 2 completed; parts dispensing service operational.
- **Parallel Work Streams**:
  - *Stream 1*: Fast intake autocomplete optimization, job card finite state machine, labor operation billing.
  - *Stream 2*: Kanban Workboard bay view, QC inspection checklist, gate pass printable layout.
- **Test Work**:
  - Test suite `test/mechanical-service.test.js`: Validates Scenario 2 (Check-in $\rightarrow$ Parts Issue $\rightarrow$ Labor $\rightarrow$ Invoice $\rightarrow$ Cashier $\rightarrow$ Gate Pass).
- **Demonstration Script**:
  1. Perform rapid intake of test vehicle (<90s) via async plate search.
  2. Select 10,000 km Periodic Maintenance package; verify labor and parts populate.
  3. Issue parts from Workshop store; advance job through QC.
  4. Generate invoice; settle via Cashier; print official Gate Pass.
- **Exit Criteria**: Full execution of Release Acceptance Scenario 2; gate pass generated only upon full invoice clearance.
- **Effort Range**: 3 Weeks (15 Working Days) | 34 Story Points | Risks: Complex bay scheduling requirements.

---

### Phase 4: Body & Paint Distinct Operations & Insurance Billing

- **Objective**: Deploy independent Body & Paint module, collision damage diagramming, insurance case tracking, surveyor estimates, paint/material dispensing, and split invoicing.
- **Included Requirements**: `REQ-BNP-01` to `REQ-BNP-11`.
- **WBS Packages**: `WBS-G.1.1`, `WBS-G.2.1`.
- **Entry Conditions**: Phase 3 completed; parts catalog and cashier operational.
- **Parallel Work Streams**:
  - *Stream 1*: Interactive damage canvas, insurance company master, split invoicing engine.
  - *Stream 2*: B&P Kanban workflow (Denting $\rightarrow$ Prep $\rightarrow$ Paint Booth $\rightarrow$ Detailing), paint consumables tracking.
- **Test Work**:
  - Test suite `test/body-and-paint.test.js`: Validates Scenario 3 (Insurance split billing, paint consumption, separate AR balances).
- **Demonstration Script**:
  1. Open B&P Job Card; record damage on 2D vehicle diagram; attach accident photos.
  2. Record insurance claim with insurance partner; configure 10% customer deductible.
  3. Record paint booth material issuance.
  4. Generate split invoice; verify separate invoices for Insurer (credit terms) and customer (due on delivery).
- **Exit Criteria**: Full execution of Release Acceptance Scenario 3; mechanical and B&P operations completely segregated.
- **Effort Range**: 3 Weeks (15 Working Days) | 32 Story Points | Risks: Insurer depreciation rule variations.

---

### Phase 5: Vehicle Sales Management System

- **Objective**: Build commercial vehicle stock management, confidential sales lead pipeline, vehicle sales booking orders, VIN allocation engine, sales tax invoicing, and delivery sign-off.
- **Included Requirements**: `REQ-SLS-01` to `REQ-SLS-14`, `REQ-APP-01`, `REQ-APP-02`.
- **WBS Packages**: `WBS-H.1.1`, `WBS-H.2.1`, `WBS-H.3.1`.
- **Entry Conditions**: Phase 1 completed; cashier and GL operational.
- **Parallel Work Streams**:
  - *Stream 1*: Commercial vehicle stock inventory (VIN/Engine #), atomic allocation engine, sales tax invoice generator.
  - *Stream 2*: Sales Lead Kanban, Customer KYC & Document Vault, Sales Booking Detail workspace.
- **Test Work**:
  - Test suite `test/vehicle-sales.test.js`: Validates Scenario 1 (Booking $\rightarrow$ Cashier Deposit $\rightarrow$ Allocation $\rightarrow$ Invoicing $\rightarrow$ Delivery) and Scenario 5 (Salesperson confidentiality).
- **Demonstration Script**:
  1. Salesperson logs in; records lead for commercial vehicle model; uploads customer CNIC copy.
  2. Create Sales Booking Order; customer pays deposit at Cashier.
  3. Sales Manager allocates specific VIN from incoming stock.
  4. Full payment settled; generate Vehicle Sales Tax Invoice; complete PDI and Delivery Gate Pass.
  5. Demonstrate Salesperson B cannot view Salesperson A's customer records or CNIC.
- **Exit Criteria**: Full execution of Release Acceptance Scenario 1 and Scenario 5; zero cross-salesperson data leaks.
- **Effort Range**: 4 Weeks (20 Working Days) | 42 Story Points | Risks: Large new functional footprint.

---

### Phase 6: Director Executive Dashboard & Dealership BI

- **Objective**: Deliver consolidated Director executive dashboard covering all 5 departments, real-time KPI metrics, transactional drill-downs, and exportable financial reports.
- **Included Requirements**: `REQ-DIR-01` to `REQ-DIR-09`, `REQ-REP-01` to `REQ-REP-07`.
- **WBS Packages**: `WBS-J.1.1`.
- **Entry Conditions**: Operational data flowing from Phases 1, 2, 3, 4, and 5.
- **Parallel Work Streams**:
  - *Stream 1*: Cross-departmental aggregation backend queries, indexing, and drill-down voucher resolvers.
  - *Stream 2*: Executive UI widgets, financial ratio visualizations, and Excel/PDF statement generators.
- **Test Work**:
  - Test suite `test/director-bi.test.js`: Validates Scenario 7 (Executive metrics match underlying operational ledgers).
- **Demonstration Script**:
  1. Managing Director logs in; reviews consolidated dealership dashboard.
  2. Inspects workshop revenue tile; clicks drill-down to inspect underlying mechanical and B&P invoices.
  3. Verifies sales conversion metric matches live booking orders.
  4. Exports complete Dealership Monthly Summary to Excel.
- **Exit Criteria**: Full execution of Acceptance Scenario 7; all dashboard metrics reconcile 100% to source records.
- **Effort Range**: 2 Weeks (10 Working Days) | 22 Story Points | Risks: Query performance on large historical datasets.

---

### Phase 7: Production Operations, Data Migration, UAT & Go-Live Handover

- **Objective**: Execute data migration, configure automated backups, perform disaster recovery restoration drill, conduct staff training, execute formal UAT sign-off, and launch live DMS.
- **Included Requirements**: `REQ-ADM-02`, `REQ-ADM-04`, `REQ-DEL-01` to `REQ-DEL-03`, `REQ-OBJ-01` to `REQ-OBJ-04`.
- **WBS Packages**: `WBS-K.1.1`.
- **Entry Conditions**: All functional modules and Director dashboard fully verified.
- **Parallel Work Streams**:
  - *Stream 1*: Production infrastructure deployment (Docker, Nginx, SSL, daily automated backup cron).
  - *Stream 2*: User training sessions (Sales, Service, B&P, Parts, Cashier, Accounts) and operating manuals.
- **Test Work**:
  - Full regression test executing all 8 Client Acceptance Scenarios sequentially on production staging instance.
  - Disaster recovery restore drill from backup file.
- **Demonstration Script**:
  1. Execute formal client sign-off run of Scenarios 1 through 8 with Dealership General Manager and Department Heads.
  2. Execute automated backup script; wipe staging DB; restore from archive and verify 100% data integrity.
- **Exit Criteria**: Formal client acceptance signed; all 8 acceptance scenarios passed; production system live.
- **Effort Range**: 2 Weeks (10 Working Days) | 20 Story Points | Risks: Staff adoption and change management.

---

## 3. Delivery Team Assumptions & Schedule Range

### 3.1 Recommended Dealership Delivery Team
- **1x Delivery Lead / Lead Architect**: Technical governance, client reviews, architecture integrity, acceptance verification.
- **1x Senior Full-Stack Engineer (Backend / Accounting Focus)**: General Ledger, Cashier, Inventory WAC, Security RBAC.
- **1x Full-Stack Engineer (Frontend / Workflow Focus)**: Sales UI, Kanban Workboards, B&P Damage Canvas, Forms.
- **1x QA Automation Engineer**: End-to-end regression suites, scenario test automation, security penetration checks.
- **1x Dealership Domain Specialist / Implementation Consultant (Part-time)**: SOP formulation, staff training, UAT liaison.

### 3.2 Indicative Timeline Range

| Phase | Description | Indicative Schedule | Estimated Effort (SP) | Target Deliverables | Blocked by Decisions |
|---|---|---|---|---|---|
| **Phase 0** | Organization, RBAC, Security & Audit Foundation | **Weeks 1–2** | 26 SP | Department hierarchy, 7-action RBAC, immutable audit log | `DEC-01`, `DEC-08` |
| **Phase 1** | Accounts, General Ledger & Cashier Management | **Weeks 3–5** | 36 SP | Double-entry GL, Chart of Accounts, Cashier shift closing | `DEC-02`, `DEC-03`, `DEC-07` |
| **Phase 2** | Spare Parts Catalog & Multi-Store Inventory | **Weeks 6–8** | 32 SP | Parts master, multi-location stock, WAC, GRN | `DEC-04` |
| **Phase 3** | Mechanical Workshop Service Evolution | **Weeks 9–11** | 34 SP | Rapid intake, Job Cards, Service packages, Gate passes | `DEC-09` |
| **Phase 4** | Body & Paint Operations & Insurance Split | **Weeks 12–14** | 32 SP | 2D damage canvas, insurance cases, dual split billing | `DEC-05` |
| **Phase 5** | Vehicle Sales Management System | **Weeks 15–18** | 42 SP | Leads CRM, commercial stock by VIN, booking orders | `DEC-06` |
| **Phase 6** | Executive Director Dashboard & Dealership BI | **Weeks 19–20** | 22 SP | Consolidated executive BI, transactional drill-downs | `DEC-10` |
| **Phase 7** | Operations, DR Testing, Training & Release Handover | **Weeks 21–22** | 20 SP | Release sign-off, DR drill, training materials, production cutover | None |
| **Total** | **Complete PitPerks DMS Delivery** | **22 Weeks** | **244 SP** | **Integrated Dealership & Workshop Management System** | — |

> [!IMPORTANT] Roadmap Assumptions & Effort vs. Elapsed Time Distinction
> - **Effort vs. Elapsed Time**: The total engineering effort across all phases is estimated at **244 Story Points** (equivalent to approximately **160 person-days** of net focused development and automated testing).
> - **Calendar Roadmap (22 Weeks)**: The 22-week schedule assumes a dedicated 4-person engineering team described in Section 3.1 operating concurrently across backend, frontend, and QA streams with standard two-week sprint cadences.
> - **Product Governance & Review Latency**: The timeline assumes product owner (`@aim1sh`) review and sign-off on architectural and policy decisions (`DEC-01` through `DEC-10`) within standard sprint review cycles (approx. 3 business days). Extended review cycles or delayed decisions will shift dependent phases along the critical path.
> - **Sequential or Reduced Resourcing**: If the project is staffed with fewer engineers or executed sequentially by individual contributors, calendar duration will scale proportionately while total story point effort remains constant.

