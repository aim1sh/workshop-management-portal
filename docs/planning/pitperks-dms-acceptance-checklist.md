# PitPerks Management System — Release Acceptance Test Checklists & End-to-End Scenarios

**Document Reference**: `PP-DMS-ACC-001`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Reference Document**: Features informed by *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"* (Section 12 Scenarios 1–8)  
**System**: PitPerks Platform  
**Author**: Delivery Lead & Software Architect  
**Status**: Release Baseline Pending Milestone Sign-off  

---

## 1. Release Acceptance Testing Protocol & Governance

This document establishes the official test specifications and verification checklists for all **8 Release Acceptance Scenarios** derived from Section 12 of the reference specification.

### Execution Standard
- **Test Environment**: Isolated Staging Environment (`https://staging.pitperks.local`).
- **Test Execution**: Conducted collaboratively by Product Lead, QA Lead, and Designated Department / Role Testers.
- **Pass Criteria**: 100% of Positive Steps, Negative Edge Cases, and Audit Records must pass without code intervention during execution.
- **Sign-Off Requirements**: Formal sign-off on each scenario by the designated QA Lead and Product Owner (`@aim1sh`).

---

## 2. Detailed Acceptance Test Specifications

---

### Scenario 1: Vehicle Sales Booking to Invoicing & Customer Delivery

- **Scenario ID**: `TEST-SCN-01`
- **Specification Source**: Reference Section 12.1
- **Traceability**: `REQ-SLS-05`, `REQ-SLS-08`, `REQ-SLS-10`, `REQ-SLS-12`, `REQ-SLS-13`, `REQ-CSH-04`, `REQ-INT-01`, `REQ-INT-02`
- **WBS Packages**: `WBS-H.1.1`, `WBS-H.2.1`, `WBS-H.3.1`, `WBS-D.2.1`, `WBS-C.1.1`
- **Delivery Phase**: Phase 5 (Vehicle Sales Management)
- **Primary Roles Involved**: Salesperson (`sales.tariq`), Cashier (`cashier.zain`), Sales Manager (`sales.manager`), Accounts Manager (`accounts.head`), Customer (`Tariq Mahmood`).

#### Prerequisites & Synthetic Fixtures
- Active dealership/organization staff accounts created and assigned to `DEP-SLS` and `DEP-ACC`.
- Cashier shift opened for terminal `TERM-01`.
- Commercial vehicle stock record present in `dealership_vehicle_stock`:
  - Model: `Apex Cruiser 1.5T DCT`, Variant: `Top-line`, Exterior Color: `Phantom Grey`, Interior: `Black/Red`.
  - VIN: `1HGCR2F83HA000123`, Engine Number: `SQRE4T15C-987654`, Cost Price: `PKR 6,800,000`, Retail Price: `PKR 7,500,000`.
  - Stock Status: `unallocated`, Location: `Showroom Display`.

#### Step-by-Step Execution Checklist

##### Positive Path (End-to-End Workflow)
- [ ] **Step 1.1 (Customer Lead & KYC)**:
  - Log in as Salesperson `sales.tariq`. Navigate to `/sales/leads`.
  - Click **New Lead**. Enter Name: `Tariq Mahmood`, Phone: `0300 8765432`, City: `Faisalabad`, Interested Model: `Apex Cruiser`.
  - Attach customer CNIC scan (`cnic_tariq_front.pdf`, `cnic_tariq_back.pdf`).
  - *Expected Result*: Lead created with ID `LEAD-2026-0042`. CNIC stored in encrypted vault.
- [ ] **Step 1.2 (Sales Booking Creation)**:
  - From lead view, click **Create Booking Order**.
  - System opens Booking Wizard. Select Model: `Apex Cruiser`, Variant: `Top-line`, Exterior Color: `Phantom Grey`.
  - Total Price: `PKR 7,500,000`. Minimum Deposit Required: `PKR 1,500,000`.
  - Click **Submit Booking Order**.
  - *Expected Result*: Booking created with sequential ID `PP-SLS-2026-0015`. Status set to `pending_deposit`.
- [ ] **Step 1.3 (Deposit Collection & Money Receipt)**:
  - Log in as Cashier `cashier.zain`. Open `/cashier/terminal`.
  - Click **Receive Payment**. Search for Booking `PP-SLS-2026-0015`.
  - Select Payment Method: `Pay Order`. Bank Name: `Meezan Bank Faisalabad`, PO Number: `PO-88776655`, Amount: `PKR 1,500,000`.
  - Click **Confirm Receipt**.
  - *Expected Result*: Sequential Money Receipt `PP-REC-2026-0104` generated. Booking status transitions to `confirmed`.
  - *Ledger Verification*: Double-entry journal posted:
    - $\text{Debit: In-Transit Clearing Bank Account (1012): PKR 1,500,000}$
    - $\text{Credit: Customer Advance Booking Liability (2020): PKR 1,500,000}$
- [ ] **Step 1.4 (Commercial Vehicle Allocation)**:
  - Log in as Sales Manager `sales.manager`. Navigate to `/sales/bookings/PP-SLS-2026-0015`.
  - Click **Allocate Vehicle**. System displays matching unallocated stock.
  - Select VIN `1HGCR2F83HA000123`. Click **Confirm Allocation**.
  - *Expected Result*: Vehicle stock status changes from `unallocated` to `allocated`. Booking status updates to `allocated`.
- [ ] **Step 1.5 (Balance Clearance & Official Sales Tax Invoicing)**:
  - Customer brings remaining balance `PKR 6,000,000` via Online IBFT (`FT2631589745`).
  - Cashier posts receipt `PP-REC-2026-0105`. Total amount paid = `PKR 7,500,000`. Outstanding balance = `0`.
  - Log in as Accounts Manager `accounts.head`. Open booking and click **Generate Sales Tax Invoice**.
  - *Expected Result*: Official Vehicle Sales Tax Invoice generated.
  - *Ledger Verification*: Double-entry journal posted:
    - $\text{Debit: Customer Advances (2020): PKR 7,500,000}$
    - $\text{Debit: Cost of Goods Sold - Vehicles (5010): PKR 6,800,000}$
    - $\text{Credit: Commercial Vehicle Inventory Asset (1060): PKR 6,800,000}$
    - $\text{Credit: Vehicle Sales Revenue (4001): PKR 6,355,932}$
    - $\text{Credit: Federal Sales Tax Payable (2050): PKR 1,144,068}$
- [ ] **Step 1.6 (PDI Sign-Off, Gate Pass & Physical Delivery)**:
  - Delivery Specialist conducts Pre-Delivery Inspection; marks all 25 PDI checklist items `Passed`.
  - Click **Confirm Delivery**. Customer signs digital delivery certificate.
  - System generates printable **Delivery Gate Pass** with QR validation.
  - Vehicle stock status updates to `delivered`. Booking status updates to `completed`.

##### Negative & Edge Case Tests
- [ ] **Negative 1.A (Premature Invoicing)**: Attempt to generate Sales Tax Invoice while balance due is `> 0`. System blocks action with error: *"Cannot invoice vehicle: Outstanding balance of PKR X,XXX,XXX must be cleared first."*
- [ ] **Negative 1.B (Double VIN Allocation)**: In a secondary session, attempt to allocate VIN `1HGCR2F83HA000123` to another booking. System returns 409 Conflict: *"Vehicle VIN is already allocated to booking PP-SLS-2026-0015."*
- [ ] **Negative 1.C (Gate Exit without Payment)**: Security gate scans gate pass QR code for an un-invoiced or unsettled vehicle. System displays RED alert: *"GATE PASS INVALID: Vehicle not cleared for exit."*

---

### Scenario 2: Mechanical Job Card, Parts Issuance, Labor & Accounts Clearance

- **Scenario ID**: `TEST-SCN-02`
- **Specification Source**: Reference Section 12.2
- **Traceability**: `REQ-MEC-03`, `REQ-MEC-05`, `REQ-MEC-07`, `REQ-MEC-08`, `REQ-MEC-12`, `REQ-PRT-03`, `REQ-CSH-04`, `REQ-INT-03`, `REQ-INT-04`
- **WBS Packages**: `WBS-F.1.1`, `WBS-F.2.1`, `WBS-F.3.1`, `WBS-E.3.1`, `WBS-D.2.1`, `WBS-C.1.1`
- **Delivery Phase**: Phase 3 (Mechanical Workshop)
- **Primary Roles Involved**: Service Advisor (`advisor.ahmed`), Parts Storekeeper (`parts.bilal`), Technician (`tech.ali`), Cashier (`cashier.zain`), Customer (`Kamran Khan`).

#### Prerequisites & Synthetic Fixtures
- Customer `Kamran Khan` registered with vehicle `Summit X70`, Plate `FD-8899`, Current Mileage: `20,150 km`.
- Spare Parts in Workshop Staging store (`LOC-MEC`):
  - Oil Filter (`SKU-GEN-OF01`): 15 on hand, Unit Cost: `PKR 1,800`, Retail: `PKR 2,400`.
  - Fully Synthetic Engine Oil 4L (`SKU-GEN-LUB04`): 20 cans on hand, Unit Cost: `PKR 7,500`, Retail: `PKR 9,500`.

#### Step-by-Step Execution Checklist

##### Positive Path (End-to-End Workflow)
- [ ] **Step 2.1 (Fast Intake & Estimate Formulating)**:
  - Advisor `advisor.ahmed` opens `/work-orders/new`. Enters plate `FD-8899`.
  - Async search populates vehicle and owner profile in <500ms.
  - Enters Odometer: `20,150 km`, Fuel: `1/2 Tank`, Complaint: *"Scheduled 20,000 km Periodic Service + Front Brake squeak"*.
  - Adds Labor Operation: `20,000 km Periodic Maintenance Service` (`PKR 4,500`).
  - Adds Parts Estimate: 1x Oil Filter (`PKR 2,400`), 1x Engine Oil 4L (`PKR 9,500`).
  - Total Estimate: `PKR 16,400` + PRA Sales Tax (16% on labor = `PKR 720`) = `PKR 17,120`.
  - Click **Submit & Send for Customer Approval**.
  - *Expected Result*: Job Card created as `PP-MEC-2026-0089`. Status: `awaiting_approval`.
- [ ] **Step 2.2 (Customer Approval & Bay Allocation)**:
  - Advisor records customer approval (Customer verbally approved in person; clicks **Record In-Person Approval**).
  - Assigns Technician `tech.ali` and Bay `Bay 2 (Quick Lube)`.
  - Click **Start Diagnosis / Work**.
  - *Expected Result*: Status transitions to `in_progress`. Bay 2 lights up on Workboard Kanban.
- [ ] **Step 2.3 (Parts Requisition & Automated Stock Deduction)**:
  - Technician requests 1x Oil Filter and 1x Engine Oil 4L via Job Card interface.
  - Storekeeper `parts.bilal` opens Parts Dispensing view. Reviews requisition for `PP-MEC-2026-0089`.
  - Clicks **Dispense & Issue Parts**.
  - *Expected Result*:
    - `part_location_stocks` for `LOC-MEC` decrements: Oil Filter from 15 to 14; Oil from 20 to 19.
    - `stock_movements` logs issue linked to work order `PP-MEC-2026-0089`.
    - Parts lines automatically attached as billable items on Job Card invoice summary.
- [ ] **Step 2.4 (Quality Control Sign-Off)**:
  - Technician completes oil replacement and brake inspection; clicks **Submit for Quality Inspection**.
  - Workshop Supervisor verifies inspection checklist; clicks **Approve Quality Check**.
  - *Expected Result*: Status transitions to `ready_for_invoicing`.
- [ ] **Step 2.5 (Service Invoicing & Ledger Posting)**:
  - Advisor clicks **Generate Service Invoice**.
  - *Expected Result*: Sequential invoice `PP-INV-2026-0155` generated.
  - *Ledger Verification*: Double-entry journal posted:
    - $\text{Debit: Accounts Receivable - Retail Customers (1050): PKR 17,120}$
    - $\text{Debit: Cost of Goods Sold - Spare Parts (5020): PKR 9,300 (1,800 + 7,500)}$
    - $\text{Credit: Spare Parts Inventory Asset (1070): PKR 9,300}$
    - $\text{Credit: Workshop Labor Revenue (4010): PKR 4,500}$
    - $\text{Credit: Spare Parts Revenue (4020): PKR 11,900}$
    - $\text{Credit: Provincial Sales Tax Payable (PRA) (2050): PKR 720}$
- [ ] **Step 2.6 (Cashier Payment Settlement & Gate Pass)**:
  - Customer approaches Cashier counter. Cashier receives `PKR 17,120` in Cash.
  - Cashier issues money receipt `PP-REC-2026-0106`. Invoice marked `Paid`.
  - System auto-generates Gate Pass `GP-MEC-0155`. Vehicle marked `Delivered`.

##### Negative & Edge Case Tests
- [ ] **Negative 2.A (Bypassing Customer Approval)**: Attempt to issue parts or advance Job Card to In Progress while status is `awaiting_approval`. System blocks action: *"Business Rule Error: Customer must approve estimate before parts can be issued or work commenced."*
- [ ] **Negative 2.B (Negative Stock Block)**: Attempt to issue 25 cans of engine oil when only 19 exist. System rejects transaction: *"Inventory Error: Insufficient stock in Workshop location (Available: 19, Requested: 25)."*
- [ ] **Negative 2.C (Gate Exit without Payment)**: Customer attempts to leave without paying; Gate Pass shows `UNPAID` and exit is refused.

---

### Scenario 3: Body & Paint Repair with Insurance Split Billing & Material Tracking

- **Scenario ID**: `TEST-SCN-03`
- **Specification Source**: Reference Section 12.3
- **Traceability**: `REQ-BNP-01`, `REQ-BNP-03`, `REQ-BNP-04`, `REQ-BNP-05`, `REQ-BNP-09`, `REQ-BNP-10`, `REQ-INT-05`, `REQ-INT-06`
- **WBS Packages**: `WBS-G.1.1`, `WBS-G.2.1`, `WBS-E.3.1`, `WBS-D.2.1`, `WBS-C.1.1`
- **Delivery Phase**: Phase 4 (Body & Paint)
- **Primary Roles Involved**: B&P Advisor (`bnp.raza`), Insurance Surveyor (`surveyor.efu`), B&P Painter (`tech.asif`), Cashier (`cashier.zain`), Customer (`Hamza Ali`).

#### Prerequisites & Synthetic Fixtures
- Active insurance company record in DB: `EFU General Insurance Ltd.` (Subledger Account `1052`).
- Accidental Apex Cruiser, Plate `LEA-4455`, damaged left front fender, driver door, and front bumper.

#### Step-by-Step Execution Checklist

##### Positive Path (End-to-End Workflow)
- [ ] **Step 3.1 (Accident Intake & 2D Damage Diagram)**:
  - Advisor `bnp.raza` opens `/body-and-paint/new`.
  - Selects customer `Hamza Ali` and vehicle `LEA-4455`.
  - On the interactive 2D damage diagram, clicks: Front Bumper (`Repair & Paint`), Left Front Fender (`Replace & Paint`), Driver Door (`Dent & Blend`).
  - Uploads 4 collision photos. Selects Claim Type: `Comprehensive Insurance`. Insurer: `EFU General Insurance`. Claim #: `EFU-CLM-9921`.
  - *Expected Result*: Job card created as `PP-BNP-2026-0034`.
- [ ] **Step 3.2 (Surveyor Negotiation & Split Formulation)**:
  - EFU Insurance Surveyor inspects vehicle at workshop.
  - Advisor enters surveyor assessment:
    - New Left Fender: `PKR 35,000` (Insurance covers 90%; Customer 10% depreciation = `PKR 3,500`).
    - Bumper Repair & Paint Labor: `PKR 15,000` (Insurance covers 100%).
    - Door Denting & Blending Labor: `PKR 18,000` (Insurance covers 100%).
    - Policy Deductible: `PKR 5,000` payable by customer.
  - Calculated Split:
    - **Insurance Liability**: `PKR 31,500` (Fender) + `PKR 33,000` (Labor) - `PKR 5,000` (Deductible) = **`PKR 59,500`**.
    - **Customer Liability**: `PKR 3,500` (Depreciation) + `PKR 5,000` (Deductible) = **`PKR 8,500`**.
  - Advisor uploads signed surveyor approval document. Status updates to `insurance_approved`.
- [ ] **Step 3.3 (Denting, Prep & Paint Booth Consumables)**:
  - Job moves through Denting Stall $\rightarrow$ Prep Bay $\rightarrow$ Paint Booth.
  - Painter records consumed materials: 1.5L Grey Basecoat (`PKR 6,000`), 1L Clear Coat (`PKR 3,500`).
  - Storekeeper dispenses materials; inventory accounts reflect paint consumption against `PP-BNP-2026-0034`.
- [ ] **Step 3.4 (Dual Split Invoicing & Ledger Update)**:
  - Supervisor approves Final Inspection. Advisor clicks **Generate Split Invoices**.
  - *Expected Result*: System generates two linked invoices:
    1. **Invoice 1 (`PP-INV-2026-0156-INS`)**: Billed to `EFU General Insurance Ltd.`. Amount: `PKR 59,500`. Terms: `30 Days Net`.
    2. **Invoice 2 (`PP-INV-2026-0156-CUST`)**: Billed to `Hamza Ali`. Amount: `PKR 8,500`. Terms: `Immediate / Gate Clearance`.
  - *Ledger Verification*:
    - $\text{Debit: Insurance Company AR (1052 - EFU): PKR 59,500}$
    - $\text{Debit: Customer AR (1050 - Hamza Ali): PKR 8,500}$
    - $\text{Credit: B&P Labor Revenue (4030): PKR 33,000}$
    - $\text{Credit: B&P Parts Revenue (4031): PKR 35,000}$
- [ ] **Step 3.5 (Deductible Settlement & Customer Delivery)**:
  - Customer pays `PKR 8,500` at Cashier counter. Cashier issues receipt `PP-REC-2026-0107`.
  - Customer invoice balance = `0`. System generates Vehicle Delivery Gate Pass.
  - Vehicle released to customer while Insurance Invoice remains active in Accounts 30-day aging.

##### Negative & Edge Case Tests
- [ ] **Negative 3.A (Cross-Module Edit Block)**: Service Advisor from Mechanical Department attempts to edit B&P Job Card `PP-BNP-2026-0034`. System returns 403 Forbidden: *"Access Denied: Mechanical staff cannot edit Body & Paint job cards."*
- [ ] **Negative 3.B (Gate Exit Block on Customer Deductible Unpaid)**: Customer attempts to claim vehicle without paying `PKR 8,500` deductible. Gate Pass validation returns: *"RELEASE FORBIDDEN: Customer deductible of PKR 8,500 remains unpaid."*

---

### Scenario 4: Cashier Opening, Transaction Processing, Closing & Controlled Reversal

- **Scenario ID**: `TEST-SCN-04`
- **Specification Source**: Reference Section 12.4
- **Traceability**: `REQ-CSH-03`, `REQ-CSH-06`, `REQ-CSH-07`, `REQ-CSH-08`, `REQ-CSH-09`, `REQ-CSH-10`, `REQ-CSH-11`, `REQ-INT-07`, `REQ-INT-08`
- **WBS Packages**: `WBS-D.1.1`, `WBS-D.2.1`, `WBS-D.3.1`, `WBS-C.1.1`
- **Delivery Phase**: Phase 1 (Accounts & Cashier Core)
- **Primary Roles Involved**: Cashier (`cashier.zain`), Accounts Manager (`accounts.head`).

#### Prerequisites & Synthetic Fixtures
- Cashier `cashier.zain` assigned to terminal `TERM-01`. Zero active open session.
- Two open unpaid invoices:
  - Mechanical Invoice `INV-001` (Amount: `PKR 12,000`).
  - Parts Counter Invoice `INV-002` (Amount: `PKR 4,500`).

#### Step-by-Step Execution Checklist

##### Positive Path (End-to-End Workflow)
- [ ] **Step 4.1 (Daily Shift Opening)**:
  - Cashier logs in. Opens `/cashier/terminal`.
  - Clicks **Open Shift**. Counts opening cash: 2x 5000 notes = `PKR 10,000`. Enters `PKR 10,000`.
  - *Expected Result*: Session `SESS-2026-0012` active. Status banner displays: *"Shift Active: Opened at [Timestamp]"*.
- [ ] **Step 4.2 (Processing Multi-Source Receipts)**:
  - Processes cash payment for `INV-001`: `PKR 12,000`. Issues Receipt `REC-0110`.
  - Processes cash payment for `INV-002`: `PKR 4,500`. Issues Receipt `REC-0111`.
  - System calculated cash in drawer: $10,000 \text{ (Opening)} + 12,000 + 4,500 = \text{\textbf{PKR 26,500}}$.
- [ ] **Step 4.3 (Controlled Reversal Request & Approval)**:
  - Cashier mistakenly entered `PKR 4,500` against `INV-002` instead of another customer's bill.
  - Cashier clicks **Request Reversal** on `REC-0111`. Enters Reason: *"Payment recorded against incorrect invoice number"*.
  - Status of `REC-0111` updates to `pending_reversal`.
  - Accounts Manager `accounts.head` logs in. Reviews reversal queue.
  - Clicks **Approve Reversal**.
  - *Expected Result*:
    - Receipt `REC-0111` marked `reversed` (never deleted).
    - Original invoice `INV-002` reverts to `unpaid` with balance `PKR 4,500`.
    - Expected cash in drawer updates to: $26,500 - 4,500 = \text{\textbf{PKR 22,000}}$.
    - Reversing journal voucher posted to General Ledger.
- [ ] **Step 4.4 (Daily Closing & Physical Reconciliation)**:
  - End of business day. Cashier clicks **Close Shift & Reconcile**.
  - System presents Cash Denomination Sheet.
  - Cashier counts physical cash: 4x 5000 notes (`PKR 20,000`) + 2x 1000 notes (`PKR 2,000`) = Total Physical Cash: `PKR 22,000`.
  - Calculated Expected Cash: `PKR 22,000`. Discrepancy: `PKR 0.00`.
  - Click **Submit & Close Session**.
  - *Expected Result*: Session `SESS-2026-0012` closed. Closing report generated and signed by Cashier and Accounts Manager.

##### Negative & Edge Case Tests
- [ ] **Negative 4.A (Prohibited Direct Deletion)**: Cashier or System Admin attempts to send `DELETE /api/cashier/receipts/REC-0110`. System returns 405 Method Not Allowed: *"Financial Compliance Error: Posted receipts cannot be deleted. An authorized reversal voucher is required."*
- [ ] **Negative 4.B (Cashier Self-Approval Block)**: Cashier attempts to approve their own reversal request via API call `POST /api/cashier/receipts/REC-0111/reverse`. System blocks request: *"Segregation of Duties Violation: Requester cannot approve their own financial reversal."*
- [ ] **Negative 4.C (Closing with Discrepancy)**: Physical count entered is `PKR 21,500` (PKR 500 short). System prevents silent overwrite; flags `Discrepancy: -PKR 500.00` and requires mandatory explanatory remarks and Manager approval sign-off before closing.

---

### Scenario 5: Salesperson Confidentiality & Cross-Representative Access Denial

- **Scenario ID**: `TEST-SCN-05`
- **Specification Source**: Reference Section 12.5
- **Traceability**: `REQ-SLS-01`, `REQ-SLS-04`, `REQ-RBAC-06`, `REQ-SEC-01`
- **WBS Packages**: `WBS-H.1.1`, `WBS-B.2.1`, `WBS-B.3.1`
- **Delivery Phase**: Phase 5 (Vehicle Sales Management)
- **Primary Roles Involved**: Salesperson A (`sales.usman`), Salesperson B (`sales.fatima`), Sales Manager (`sales.manager`).

#### Prerequisites & Synthetic Fixtures
- Salesperson A (`sales.usman`) has assigned lead `LEAD-101` for Customer `Muhammad Bilal`, interested in Summit T2, with uploaded CNIC file `bilal_cnic.pdf`.
- Salesperson B (`sales.fatima`) has assigned lead `LEAD-102` for Customer `Ayesha Malik`.

#### Step-by-Step Execution Checklist

##### Positive & Boundary Verification Checklist
- [ ] **Step 5.1 (Ownership Scoping on List Views)**:
  - Log in as Salesperson B (`sales.fatima`). Navigate to `/sales/leads`.
  - *Expected Result*: Table displays `LEAD-102` (Ayesha Malik). `LEAD-101` (Muhammad Bilal) is completely absent from the DOM, network response, and search results.
- [ ] **Step 5.2 (Direct URL Access Denial)**:
  - While logged in as `sales.fatima`, enter direct URL: `/sales/leads/LEAD-101` in browser address bar.
  - *Expected Result*: Screen displays 404 / 403 Forbidden: *"Access Denied: You are not authorized to view this confidential customer record."*
- [ ] **Step 5.3 (API Direct Identifier Probing)**:
  - Issue direct API call using `sales.fatima`'s JWT: `GET /api/sales/leads/LEAD-101`.
  - *Expected Result*: Backend returns HTTP 403 Forbidden: `{"code": "FORBIDDEN", "message": "Access restricted to lead owner or sales manager."}`.
- [ ] **Step 5.4 (Confidential CNIC Document Access Denial)**:
  - Issue direct download request using `sales.fatima`'s session: `GET /api/documents/bilal_cnic.pdf`.
  - *Expected Result*: Backend returns HTTP 403 Forbidden.
  - *Audit Verification*: `audit_log` records security event:
    - User: `sales.fatima`, Action: `UNAUTHORIZED_DOCUMENT_ACCESS_ATTEMPT`, Target: `bilal_cnic.pdf`, Timestamp: `[Now]`, IP: `192.168.1.45`.
- [ ] **Step 5.5 (Manager Overview Verification)**:
  - Log in as Sales Manager `sales.manager`. Navigate to `/sales/leads`.
  - *Expected Result*: Both `LEAD-101` (Usman) and `LEAD-102` (Fatima) are visible. Sales Manager can reassign lead if required.

---

### Scenario 6: Ordinary User Immutability & Audit Trail Tamper Resistance

- **Scenario ID**: `TEST-SCN-06`
- **Specification Source**: Reference Section 12.6
- **Traceability**: `REQ-AUD-04`, `REQ-ACC-08`, `REQ-CSH-07`, `REQ-RBAC-11`
- **WBS Packages**: `WBS-B.3.1`, `WBS-C.1.1`, `WBS-D.1.1`
- **Delivery Phase**: Phase 0 & Phase 1
- **Primary Roles Involved**: Ordinary Staff (`tech.ali`, `cashier.zain`), System Administrator (`admin.user`).

#### Step-by-Step Execution Checklist
- [ ] **Step 6.1 (Attempting API Edit of Posted Invoice)**:
  - Using a Service Advisor token, send request: `PATCH /api/invoices/PP-INV-2026-0155` with body `{"amount": 1000}`.
  - *Expected Result*: HTTP 403 / 422: *"Financial Compliance Error: Posted invoice amounts cannot be modified. Issue a credit note to adjust."*
- [ ] **Step 6.2 (Attempting SQL Update on Audit Log)**:
  - In PostgreSQL console or via backend SQL injection test:
    `UPDATE audit_log SET action = 'ALTERED' WHERE id = 1;`
  - *Expected Result*: PostgreSQL aborts statement with trigger error:
    `ERROR: Audit records are immutable and cannot be updated or deleted.`
- [ ] **Step 6.3 (Attempting SQL Delete on Audit Log)**:
  - In PostgreSQL console:
    `DELETE FROM audit_log WHERE id = 1;`
  - *Expected Result*: PostgreSQL aborts statement:
    `ERROR: Audit records are immutable and cannot be updated or deleted.`
- [ ] **Step 6.4 (Attempting Admin Tampering)**:
  - Log in as System Administrator `admin.user`. Open `/admin/audit-logs`.
  - Verify that the UI offers Search and Export buttons only. Zero "Delete", "Clear Logs", or "Edit" buttons exist in UI or API routes.

---

### Scenario 7: Director Executive Consolidated Dashboard & Drill-down

- **Scenario ID**: `TEST-SCN-07`
- **Specification Source**: Reference Section 12.7
- **Traceability**: `REQ-DIR-01`, `REQ-DIR-02`, `REQ-DIR-07`, `REQ-DIR-08`, `REQ-REP-01`
- **WBS Packages**: `WBS-J.1.1`, `WBS-C.3.1`
- **Delivery Phase**: Phase 6 (Director Executive BI)
- **Primary Roles Involved**: Managing Director (`director.hassan`).

#### Step-by-Step Execution Checklist
- [ ] **Step 7.1 (Executive Dashboard Load & KPI Integrity)**:
  - Log in as Managing Director `director.hassan`. Navigate to `/director/dashboard`.
  - System renders consolidated screen displaying:
    - **Vehicle Sales**: Month-to-date bookings (e.g. 15), Deliveries (e.g. 11), Vehicle Stock on Hand (24 units), Total Sales Revenue (`PKR 82,500,000`).
    - **Mechanical Service**: Active Jobs (8), Billed Labor (`PKR 450,000`), Parts Billed (`PKR 980,000`).
    - **Body & Paint**: Active Accident Jobs (5), Insurance Claims Pending (`PKR 1,420,000`).
    - **Spare Parts**: Inventory Valuation (`PKR 14,850,000`), Stockouts (3).
    - **Finance & Cash**: Bank Balance (`PKR 42,100,000`), Cash Drawer (`PKR 125,000`), Net Operating Margin.
- [ ] **Step 7.2 (Transactional Drill-down to Source Vouchers)**:
  - Click on "Mechanical Service Parts Billed: `PKR 980,000`".
  - *Expected Result*: System opens modal/filtered list showing the exact 42 job card line items and corresponding store issuance vouchers backing that figure.
  - Click on voucher `PP-MEC-2026-0089`; system opens the original job card and invoice record.
- [ ] **Step 7.3 (Profitability Basis Verification)**:
  - Inspect the Net Operating Profit KPI widget.
  - Hover or click on the **Accounting Basis** info tag.
  - *Expected Result*: System explicitly renders:
    $$\text{Gross Margin} = \text{Revenue} - \text{Direct Parts WAC Cost} - \text{Direct Technician Labor Cost}$$
    $$\text{Net Profit} = \text{Gross Margin} - \text{Operating Expenses (Allocated Overheads)}$$

---

### Scenario 8: Cross-Dealership & External Unauthorized Access Denial

- **Scenario ID**: `TEST-SCN-08`
- **Specification Source**: Reference Section 12.8
- **Traceability**: `REQ-SEC-04`, `REQ-RBAC-12`
- **WBS Packages**: `WBS-B.1.1`, `WBS-B.3.1`
- **Delivery Phase**: Phase 0 (Foundation)
- **Primary Roles Involved**: External Unauthorized User, Network Penetration Tester.

#### Step-by-Step Execution Checklist
- [ ] **Step 8.1 (Unauthenticated Request)**:
  - Send curl request from external IP without headers:
    `curl -i https://staging.pitperks.local/api/customers`
  - *Expected Result*: HTTP 401 Unauthorized (`{"error": "Authentication token missing or invalid"}`).
- [ ] **Step 8.2 (Forged Tenant Header Probing)**:
  - Send request with valid token but injecting malicious workshop header:
    `curl -i -H "Authorization: Bearer [ValidToken]" -H "x-workshop-id: 99999999-9999-9999-9999-999999999999" https://staging.pitperks.local/api/sales/bookings`
  - *Expected Result*: Backend validates user membership against injected dealership ID; returns HTTP 403 Forbidden: *"User does not hold active membership in requested dealership tenant."*
- [ ] **Step 8.3 (Security Incident Audit Logging)**:
  - Inspect `audit_log`. Verify an entry exists with action `CROSS_TENANT_ACCESS_DENIED`, recording client IP, requesting user ID, and attempted tenant target.
