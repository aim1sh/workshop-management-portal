# Gateway Motors Faisalabad | Jetour Dealership — Decision Register, Accounting Policies & Risk Matrix

**Document Reference**: `GW-DMS-DEC-001`  
**Dealership**: Gateway Motors Faisalabad (Authorized 3S Dealership: Jetour Pakistan)  
**System**: Dealer Management System (DMS)  
**Author**: Delivery Lead & Dealership Software Architect  
**Status**: Formal Baseline Pending Scope Approval  

---

## 1. Architectural & Operational Decision Register

This register documents all technical decisions, qualifications, ambiguous terms, and architectural forks identified during requirements analysis. Every decision is mapped to the specific WBS tasks it blocks until owner sign-off is recorded.

| Decision ID | Source Section | Decision Topic | Problem Statement & Context | Options Considered | Analysis, Trade-offs & Consequences | Recommended Decision & Rationale | Blocked WBS Tasks | Responsible Authority | Sign-off Status |
|---|---|---|---|---|---|---|---|---|---|
| `DEC-01` | Sec 1, 7 | **Dealership Tenancy Model** | Should the system run as a shared multi-tenant SaaS database or as a dedicated isolated instance for Gateway Motors Faisalabad? | **A**: Shared multi-tenant database.<br/>**B**: Dedicated single-tenant database instance.<br/>**C**: Schema-per-tenant. | Shared multi-tenant reduces server hosting costs but creates catastrophic risk of data leakage (customer CNICs, sales leads, financial margins) across dealerships if application query filters fail. Dedicated instance provides physical database isolation and independent backup control. | **Option B: Dedicated Single-Tenant Instance** for Gateway Motors Faisalabad. Maintain `dealership_id` column in schema to enable future multi-branch consolidation without code rewrites. | `TASK-A.1.1.1` to `TASK-A.1.1.4` | Dealership Managing Director / Delivery Lead | **Pending Approval** |
| `DEC-02` | Sec 2.1 | **General Ledger Posting Trigger** | When should operational transactions (invoices, parts issues, receipts) post to the double-entry General Ledger? | **A**: Real-time synchronous posting inside the operational DB transaction.<br/>**B**: Asynchronous queue-based posting.<br/>**C**: End-of-day batch journal posting. | Real-time synchronous posting guarantees that the operational records and financial ledgers never diverge; if an accounting rule fails, the entire transaction rolls back cleanly. Batch posting delays financial visibility and introduces reconciliation discrepancies. | **Option A: Real-Time Synchronous Posting**. Enforce double-entry debit/credit balancing within the operational transaction. | `TASK-C.1.1.3` | Accounts Manager / Finance Lead | **Pending Approval** |
| `DEC-03` | Sec 2.1, 10 | **Taxation Policies & Regional Compliance** | How should provincial sales tax on services (PRA) and federal sales tax on vehicles (FBR GST) be computed? | **A**: Hardcoded tax percentages.<br/>**B**: Configurable tax rules engine per department.<br/>**C**: Manual tax entry by cashier. | In Pakistan, service tax (Punjab Revenue Authority - PRA) is typically 16%, while sales tax on vehicles and withholding taxes vary based on filer/non-filer status (FBR Active Taxpayer List). Hardcoding leads to immediate obsolescence on tax code amendments. | **Option B: Configurable Tax Rules Engine** with department presets (PRA 16% on mechanical/B&P labor; FBR GST on commercial vehicles). | `TASK-C.1.1.2`, `TASK-F.3.1.3` | Dealership Tax Advisor / Accounts Manager | **Pending Approval** |
| `DEC-04` | Sec 2.2 | **Spare Parts Inventory Costing Model** | Should Jetour spare parts inventory be valued using FIFO or Weighted Average Costing (WAC)? | **A**: First-In-First-Out (FIFO).<br/>**B**: Weighted Average Costing (WAC).<br/>**C**: Standard / List Price costing. | FIFO requires complex batch tracking for hundreds of identical consumable fasteners, gaskets, and filters. WAC is the recognized automotive 3S standard in Pakistan, simplifies receipt revaluation, and complies with IAS 2 (Inventories). | **Option B: Weighted Average Costing (WAC)**. Automatically recalculate average unit cost upon each Goods Receipt Note (GRN). | `TASK-E.2.1.2` | Accounts Manager / Parts Manager | **Pending Approval** |
| `DEC-05` | Sec 2.4 | **Body & Paint Split Billing Architecture** | How should Body & Paint invoices be structured between the insurance company claim and customer deductible? | **A**: Single invoice with two payer columns.<br/>**B**: Dual linked invoices (Invoice A to Insurance Company, Invoice B to Customer).<br/>**C**: Single invoice with offline insurance recovery tracking. | A single invoice makes it impossible to age insurance receivables independently from customer cash settlement. Dual linked invoices allow the customer to pay their deductible at Cashier and take vehicle delivery via Gate Pass while the insurance claim remains in 30-60 day corporate receivables. | **Option B: Dual Linked Invoices** sharing the parent Job Card reference and linked in General Ledger. | `TASK-G.2.1.3`, `TASK-G.4.1.1` | B&P Manager / Accounts Manager | **Pending Approval** |
| `DEC-06` | Sec 2.5 | **Distinction Between Sales and Workshop Bookings** | Current PitPerks uses a single `bookings` table for service appointments. How should Vehicle Sales Bookings be modeled? | **A**: Overload `bookings` table with a `booking_type` discriminator.<br/>**B**: Clean physical separation: `sales_bookings` and `service_appointments`. | Overloading creates massive schema pollution, confusing status workflows (`Checked In` vs. `Allocated`), and severe risk of permission bypasses between salespersons and service advisors. Physical separation ensures domain purity and strict RBAC isolation. | **Option B: Complete Physical Separation** into `sales_bookings` and `service_appointments`. | `TASK-H.2.1.1`, `TASK-H.2.2.1` | Lead Architect / Sales Manager | **Pending Approval** |
| `DEC-07` | Sec 3 | **Cashier Daily Closing Tolerance & Discrepancies** | What policy governs cash drawer discrepancies detected during daily cashier closing? | **A**: Zero tolerance (hard stop) — cashier cannot close shift if variance $\neq 0$.<br/>**B**: Recorded discrepancy with mandatory reason and manager sign-off.<br/>**C**: Automatic write-off. | Hard stops prevent shift handovers when small change differences occur in cash-heavy environments. Automatic write-off invites fraud. Recording discrepancies with manager approval maintains strict auditability and allows end-of-day ledger reconciliation. | **Option B: Recorded Discrepancy with Manager Approval**, posting to `Cash Short/Over Account (5090)`. | `TASK-D.3.1.1`, `TASK-D.4.2.1` | Accounts Manager / Director | **Pending Approval** |
| `DEC-08` | Sec 5, 7 | **Customer CNIC Storage & Access Control** | How should customer CNIC scans and booking attachments be stored and secured? | **A**: Unencrypted local disk storage.<br/>**B**: Database bytea columns.<br/>**C**: Encrypted object storage (S3/MinIO) with short-lived presigned URLs. | Unencrypted disk violates Sec 7. Database bytea causes massive database bloat and performance degradation. Encrypted object storage with short-lived signed URLs (15m expiry) ensures high security, scalability, and strict access logging. | **Option C: Encrypted Object Storage with Signed URLs** and mandatory audit logging on every download. | `TASK-B.2.1.2`, `TASK-H.2.3.1` | Lead Architect / Security Lead | **Pending Approval** |
| `DEC-09` | Sec 8 | **Walk-in Intake Policy (Issue #50)** | When an advisor creates an unscheduled walk-in intake, should the system insert a retrospective booking? | **A**: Retrospective completed booking created for calendar reporting.<br/>**B**: Work orders remain independent entities without touching bookings table. | Inserting synthetic bookings pollutes real appointment analytics (lead time, no-show rates). Decoupled work orders reflect operational truth. Overview and calendar reporting can overlay check-ins via unified query. | **Option B: Independent Decoupled Entities** with calendar view aggregation overlay. | `TASK-F.1.1.3` | Service Manager / Director | **Pending Approval** |
| `DEC-10` | Sec 10 | **Dealership Profitability Calculation Basis** | What exact accounting basis should be displayed for gross and net profit figures on the Director dashboard? | **A**: Gross Revenue minus Parts Purchase Cost.<br/>**B**: Comprehensive IAS Gross Margin: Revenue minus Direct Parts WAC and Direct Technician Labor.<br/>**C**: Net Operating Profit including allocated overheads. | Simple revenue minus parts cost misrepresents service profitability by ignoring technician labor cost and workshop supplies. Displaying standard Gross Margin with expandable drill-down ensures accurate executive decision-making. | **Option B: Documented Gross Margin** (Parts Revenue - WAC Cost; Labor Revenue - Direct Labor Allocation) and Net Operating Profit. | `TASK-J.1.1.2`, `TASK-J.3.2.1` | Director / Accounts Manager | **Pending Approval** |

---

### 1.1 Decision-to-Task Blocking Summary

```mermaid
flowchart LR
    DEC01[DEC-01: Tenancy Model] -->|blocks| T_TENANT[Phase 0: Multi-Tenant Isolation Tasks]
    DEC02[DEC-02: GL Posting Trigger] -->|blocks| T_GL[Phase 1: Real-Time Ledger Triggers]
    DEC03[DEC-03: Taxation Engine] -->|blocks| T_TAX[Phase 1: Tax Rules & Billing Engine]
    DEC04[DEC-04: Inventory Costing] -->|blocks| T_WAC[Phase 2: Parts WAC Costing Algorithm]
    DEC05[DEC-05: B&P Dual Invoices] -->|blocks| T_BNP_BILL[Phase 4: Split Billing Architecture]
    DEC06[DEC-06: Sales vs Workshop] -->|blocks| T_SALES_SCH[Phase 5: Sales Bookings Schema]
    DEC07[DEC-07: Cashier Variance] -->|blocks| T_CSH_VAR[Phase 1: Cash Drawer Closing Logic]
    DEC08[DEC-08: CNIC Storage] -->|blocks| T_STORAGE[Phase 0: S3/MinIO Attachment Vault]
    DEC09[DEC-09: Walk-in Intakes] -->|blocks| T_INTAKE[Phase 3: Quick Intake Drawer]
    DEC10[DEC-10: Profit Basis] -->|blocks| T_KPI[Phase 6: Executive Profitability Views]
```

Contributors assigned to tasks listed above must confirm that the corresponding decision has been signed off by the responsible authority before merging code that locks in an architectural choice.

---

## 2. Comprehensive Dealership Risk Matrix & Mitigation Strategy

> [!NOTE] Qualification on Risk Mitigation & Security Controls
> The controls detailed below follow defense-in-depth software engineering principles to mitigate operational and technical risks. They do not constitute absolute security guarantees against external physical compromise or insider collusion, but enforce cryptographic verification, least-privilege role boundaries, and tamper-resistant audit logs. Statutory tax compliance (PRA/FBR) is facilitated through configurable rule engines; final accounting accuracy remains subject to dealership finance personnel configuring prevailing statutory rates.

```mermaid
quadrantChart
    title Dealership Risk Assessment Matrix (Severity vs Likelihood)
    x-axis Low Likelihood --> High Likelihood
    y-axis Low Severity --> Critical Severity
    quadrant-1 Immediate Mitigation Required
    quadrant-2 Active Governance & Controls
    quadrant-3 Low Priority / Monitor
    quadrant-4 Standard Operating Procedures
    "R-01: Insecure Dev Auth Bypass": [0.85, 0.95]
    "R-02: Double VIN Allocation": [0.65, 0.90]
    "R-03: General Ledger Discrepancy": [0.45, 0.92]
    "R-04: Cross-Salesperson Data Leak": [0.70, 0.85]
    "R-05: Negative Stock Issuance": [0.60, 0.70]
    "R-06: Database Corruption / Loss": [0.20, 0.98]
    "R-07: Staff Resistance / Training": [0.75, 0.65]
    "R-08: Tax Compliance Changes": [0.55, 0.60]
```

### Risk Register

| Risk ID | Category | Risk Description & Failure Mode | Likelihood | Impact | Inherent Risk | Preventative & Mitigating Controls | Contingency & Recovery Plan | Owner |
|---|---|---|---|---|---|---|---|---|
| **R-01** | **Security** | **Insecure Dev Auth Bypass in Production**: Legacy `auth.js` fallback auto-authenticates callers as Owner with wildcard `['*']` permissions if no token is provided. | **High** | **Critical** | **Severe** | Remove lines 27-40 in `auth.js` during Phase 0. Enforce strict JWT validation in all environments. Add automated test verifying 401 when token is omitted. | Immediate patch deployment; token rotation; audit log review of all unauthenticated endpoints. | Security Lead |
| **R-02** | **Operational** | **Concurrent Double Allocation of Vehicle VIN**: Two sales representatives concurrently allocate the same in-stock Jetour T2 to two different customer bookings. | **Medium** | **Critical** | **Severe** | Implement atomic PostgreSQL row-level lock (`SELECT ... FOR UPDATE`) in VIN allocation transaction. Enforce database unique constraint on `dealership_vehicle_stock.booking_id`. | Second allocation request immediately receives HTTP 409 Conflict with descriptive error message. | Lead Architect |
| **R-03** | **Financial** | **General Ledger & Subledger Imbalance**: Operational transactions (invoicing, payments) succeed but corresponding ledger entries fail, causing financial statement distortion. | **Medium** | **Critical** | **Severe** | Execute all operational updates and journal entries within a single atomic database transaction (`withTransaction`). Enforce database check constraints: $\sum \text{Debit} = \sum \text{Credit}$. | Transaction rollback prevents partial writes. Automated daily integrity reconciliation script flags any orphan vouchers. | Accounts Manager |
| **R-04** | **Confidentiality** | **Sales Lead & CNIC Theft / Cross-Salesperson Leak**: A sales representative accesses and downloads competitor leads or customer identity documents of another salesperson. | **High** | **High** | **Severe** | Enforce row-level ownership filtering in backend SQL (`WHERE assigned_to = req.user.id`). Protect document downloads with ownership validation and mandatory audit logging. | Cross-access attempts return 403 Forbidden and immediately trigger high-priority security audit alert. | Delivery Lead |
| **R-05** | **Inventory** | **Negative Stock Issuance & Inventory Distortion**: Workshop issues parts when physical stock is missing, causing negative inventory balances and erroneous WAC calculations. | **Medium** | **High** | **Major** | Implement database constraint preventing negative stock: `CHECK (quantity_on_hand >= 0)`. Stock issuance verifies on-hand quantity before decrementing. | If stock is insufficient, system prompts advisor to create an Emergency Purchase Requisition or halts issuance. | Parts Manager |
| **R-06** | **Disaster Recovery** | **Database Failure or Data Loss**: Hardware failure, ransomware, or catastrophic host crash resulting in lost dealership records. | **Low** | **Catastrophic** | **Major** | Configure automated daily encrypted PostgreSQL dumps with offsite S3 synchronization. Retain daily backups for 30 days and monthly backups for 12 months. | Documented Disaster Recovery Runbook (`docs/operations/disaster-recovery.md`) with tested 2-hour Recovery Time Objective (RTO) and 15-minute Recovery Point Objective (RPO). | DevOps Engineer |
| **R-07** | **Organizational** | **Dealership Staff Adoption & Workflow Resistance**: Workshop technicians or sales staff bypass DMS procedures, resorting to paper job cards or unrecorded cash transactions. | **High** | **Medium** | **Major** | Conduct role-specific hands-on training sessions during Phase 7. Enforce Gate Pass requirement: security guards cannot release vehicles without a printed DMS Gate Pass. | Gate security enforcement guarantees 100% compliance since vehicles cannot physically leave the facility without a DMS voucher. | General Manager |
| **R-08** | **Regulatory** | **Provincial / Federal Tax Rate Revisions**: FBR or Punjab Revenue Authority alters sales tax rates or withholding schedules during or after implementation. | **Medium** | **Medium** | **Moderate** | Decouple tax calculation into configurable parameter table (`dealership_tax_rules`). Avoid hardcoding tax rates in application source code. | System Administrator updates tax rate via Administration Console without requiring code redeployment. | Accounts Manager |

---

## 3. Commercial Deliverables, Warranty & Governance Terms

> [!IMPORTANT] SLA & Delivery Baseline Qualifications
> SLA response and resolution times apply post Go-Live following formal client User Acceptance Testing (UAT). The 22-week implementation schedule represents an estimated calendar roadmap based on the assumptions outlined in [gateway-dms-implementation-plan.md](gateway-dms-implementation-plan.md) (4-person engineering team, active stakeholder participation, and timely sign-off on decisions `DEC-01` through `DEC-10`). Total engineering effort is estimated at ~244 Story Points (~160 person-days).

In accordance with Section 13 of the client requirements specification, the following commercial commitments and operational governance frameworks are established:

### 3.1 Software House Responsibilities
1. **Source Code & Intellectual Property**: Gateway Motors Faisalabad retains full ownership of all dealership data, customer documents, financial ledgers, and operational databases.
2. **Defect Warranty Period**: A **90-day defect warranty period** commences upon formal client acceptance and Go-Live. During this period, all reproducible bugs and deviations from this specification will be remediated at zero additional charge.
3. **Service Level Agreement (SLA) for Technical Support**:
   - **Severity 1 (Critical Outage — DMS Down, Invoicing Blocked, Gate Pass Halted)**: Response within **1 hour**; Resolution or workaround within **4 hours**.
   - **Severity 2 (Major Degradation — Department Operational with Workaround)**: Response within **4 hours**; Resolution within **24 hours**.
   - **Severity 3 (Minor Defect / UI Glitch / Non-blocking Issue)**: Response within **1 business day**; Resolution scheduled in next regular sprint.
4. **Data Exit & Portability**: If the service or hosting arrangement terminates, the software house will provide an automated, unencrypted, complete PostgreSQL database archive and all associated customer documents within 48 business hours.

### 3.2 Dealership Client Prerequisites & Responsibilities
1. **Hardware & Network Infrastructure**: Gateway Motors Faisalabad will provide reliable high-speed broadband internet (with secondary failover connection) across Sales, Workshop, B&P, Parts, and Cashier counters.
2. **Designated Department Champions**: Dealership management will designate one key point-of-contact per department (Sales, Service, B&P, Parts, Accounts) to participate in workflow validation, acceptance testing, and staff training.
3. **Data Cleansing**: Gateway Motors Faisalabad will provide clean Excel sheets for legacy Jetour parts inventory and open customer balances prior to Phase 7 data migration.

