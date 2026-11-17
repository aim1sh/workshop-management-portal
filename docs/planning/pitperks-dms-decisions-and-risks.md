# PitPerks Management System — Decision Register, Accounting Policies & Risk Matrix

**Document Reference**: `PP-DMS-DEC-001`  
**Product**: PitPerks (Independent Automotive Dealership & Workshop Management System)  
**Reference Document**: Features informed by *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"*  
**Author**: Delivery Lead & Software Architect  
**Governance / Product Lead**: `@aim1sh`  
**Status**: Formal Baseline with Confirmed Product Identity  

---

## 1. Architectural & Operational Decision Register

This register documents all technical decisions, product boundaries, qualifications, and architectural forks identified during feature analysis. Every decision is mapped to the specific WBS tasks it blocks until owner sign-off is recorded.

| Decision ID | Source Section | Decision Topic | Problem Statement & Context | Options Considered | Analysis, Trade-offs & Consequences | Recommended Decision & Rationale | Blocked WBS Tasks | Responsible Authority | Sign-off Status |
|---|---|---|---|---|---|---|---|---|---|
| `DEC-00` | Scope | **PitPerks Product Identity & Governance** | Is PitPerks a commissioned system for Gateway Motors / Jetour, or an independent product? | **A**: Commissioned client solution.<br/>**B**: Independent PitPerks product using external DMS document as a feature reference. | PitPerks is an independent product developed by our team. Gateway Motors and Jetour are not our client, product owner, deployment target, or product brand. Features from the reference document are adapted into configurable, multi-make PitPerks capabilities. | **Option B: Independent PitPerks Product**. All workflows, schemas, and branding represent PitPerks. | None | `@aim1sh` | **Confirmed by Owner (`@aim1sh`)** |
| `DEC-01` | Sec 1, 7 | **PitPerks Tenancy & Deployment Model** | Should PitPerks run as a multi-tenant SaaS application supporting multiple independent dealerships/workshops, or as dedicated single-tenant deployments per organization? | **A**: Multi-tenant SaaS with schema or row-level tenant isolation (`organization_id`).<br/>**B**: Dedicated single-tenant database instance per dealership.<br/>**C**: Hybrid (multi-tenant shared database with dedicated enterprise tier). | Multi-tenant SaaS provides low infrastructure overhead and unified subscription operations, but requires rigorous tenant boundary enforcement (`WHERE organization_id = ...`) to prevent data leakage across organizations. Dedicated instance guarantees complete physical database isolation. | **Option A (Multi-Tenant SaaS with Strict Row-Level Security)** as primary PitPerks architecture, with support for single-tenant enterprise deployments. | `TASK-A.1.1.1` to `TASK-A.1.1.4` | `@aim1sh` | **Pending Owner Approval** |
| `DEC-02` | Sec 2.1 | **General Ledger Posting Trigger** | When should operational transactions (invoices, parts issues, receipts) post to the double-entry General Ledger? | **A**: Real-time synchronous posting inside the operational DB transaction.<br/>**B**: Asynchronous queue-based posting.<br/>**C**: End-of-day batch journal posting. | Real-time synchronous posting guarantees that the operational records and financial ledgers never diverge; if an accounting rule fails, the entire transaction rolls back cleanly. Batch posting delays financial visibility and introduces reconciliation discrepancies. | **Option A: Real-Time Synchronous Posting**. Enforce double-entry debit/credit balancing within the operational transaction. | `TASK-C.1.1.3` | `@aim1sh` / Finance Lead | **Pending Owner Approval** |
| `DEC-03` | Sec 2.1, 10 | **Taxation Policies & Regional Compliance** | How should sales tax on services (e.g. provincial PRA) and commercial sales tax on vehicles (e.g. federal GST) be computed? | **A**: Hardcoded tax percentages.<br/>**B**: Configurable tax rules engine per department.<br/>**C**: Manual tax entry by cashier. | Service tax and vehicle sales tax vary across jurisdictions and tax filer statuses. Hardcoding rates creates immediate obsolescence upon tax code revisions. A configurable tax rules engine allows each dealership organization to set statutory rates. | **Option B: Configurable Tax Rules Engine** with presets (e.g. 16% service labor, statutory GST on commercial vehicles). | `TASK-C.1.1.2`, `TASK-F.3.1.3` | `@aim1sh` | **Pending Owner Approval** |
| `DEC-04` | Sec 2.2 | **Spare Parts Inventory Costing Model** | Should PitPerks value spare parts inventory using FIFO or Weighted Average Costing (WAC)? | **A**: First-In-First-Out (FIFO).<br/>**B**: Weighted Average Costing (WAC).<br/>**C**: Standard / List Price costing. | FIFO requires complex batch tracking for hundreds of identical consumable fasteners, gaskets, and filters. WAC is the recognized automotive industry standard, simplifies receipt revaluation, and complies fully with IAS 2 (Inventories). | **Option B: Weighted Average Costing (WAC)**. Automatically recalculate average unit cost upon each Goods Receipt Note (GRN). | `TASK-E.2.1.2` | `@aim1sh` / Parts Lead | **Pending Owner Approval** |
| `DEC-05` | Sec 2.4 | **Body & Paint Split Billing Architecture** | How should Body & Paint invoices be structured between the insurance company claim and customer deductible? | **A**: Single invoice with two payer columns.<br/>**B**: Dual linked invoices (Invoice A to Insurance Company, Invoice B to Customer).<br/>**C**: Single invoice with offline insurance recovery tracking. | A single invoice makes it impossible to age insurance receivables independently from customer cash settlement. Dual linked invoices allow the customer to pay their deductible at Cashier and take vehicle delivery via Gate Pass while the insurance claim remains in 30–60 day corporate receivables. | **Option B: Dual Linked Invoices** sharing the parent Job Card reference and linked in General Ledger. | `TASK-G.2.1.3`, `TASK-G.4.1.1` | `@aim1sh` / Service Lead | **Pending Owner Approval** |
| `DEC-06` | Sec 2.5 | **Distinction Between Sales and Workshop Bookings** | Current PitPerks uses a single `bookings` table for service appointments. How should Vehicle Sales Bookings be modeled? | **A**: Overload `bookings` table with a `booking_type` discriminator.<br/>**B**: Clean physical separation: `sales_bookings` and `service_appointments`. | Overloading creates massive schema pollution, confusing status workflows (`Checked In` vs. `Allocated`), and severe risk of permission bypasses between salespersons and service advisors. Physical separation ensures domain purity and strict RBAC isolation. | **Option B: Complete Physical Separation** into `sales_bookings` and `service_appointments`. | `TASK-H.2.1.1`, `TASK-H.2.2.1` | `@aim1sh` | **Pending Owner Approval** |
| `DEC-07` | Sec 3 | **Cashier Daily Closing Tolerance & Discrepancies** | What policy governs cash drawer discrepancies detected during daily cashier closing? | **A**: Zero tolerance (hard stop) — cashier cannot close shift if variance $\neq 0$.<br/>**B**: Recorded discrepancy with mandatory reason and manager sign-off.<br/>**C**: Automatic write-off. | Hard stops prevent shift handovers when small change differences occur in cash-heavy environments. Automatic write-off invites fraud. Recording discrepancies with manager approval maintains strict auditability and allows end-of-day ledger reconciliation. | **Option B: Recorded Discrepancy with Manager Approval**, posting to `Cash Short/Over Account (5090)`. | `TASK-D.3.1.1`, `TASK-D.4.2.1` | `@aim1sh` | **Pending Owner Approval** |
| `DEC-08` | Sec 5, 7 | **Customer CNIC & Identity Document Storage** | How should customer identity scans and booking attachments be stored and secured? | **A**: Unencrypted local disk storage.<br/>**B**: Database bytea columns.<br/>**C**: Encrypted object storage (S3/MinIO) with short-lived presigned URLs. | Unencrypted disk violates privacy requirements. Database bytea causes massive database bloat and performance degradation. Encrypted object storage with short-lived signed URLs (15m expiry) ensures high security, scalability, and strict access logging. | **Option C: Encrypted Object Storage with Signed URLs** and mandatory audit logging on every download. | `TASK-B.2.1.2`, `TASK-H.2.3.1` | `@aim1sh` / Security Lead | **Pending Owner Approval** |
| `DEC-09` | Sec 8 | **Walk-in Intake Policy (Issue #50)** | When an advisor creates an unscheduled walk-in intake, should the system insert a retrospective booking? | **A**: Retrospective completed booking created for calendar reporting.<br/>**B**: Work orders remain independent entities without touching bookings table. | Inserting synthetic bookings pollutes real appointment analytics (lead time, no-show rates). Decoupled work orders reflect operational truth. Overview and calendar reporting can overlay check-ins via unified query. | **Option B: Independent Decoupled Entities** with calendar view aggregation overlay. | `@aim1sh` | **Pending Owner Approval** |
| `DEC-10` | Sec 10 | **Dealership Profitability Calculation Basis** | What exact accounting basis should be displayed for gross and net profit figures on the Executive dashboard? | **A**: Gross Revenue minus Parts Purchase Cost.<br/>**B**: Comprehensive IAS Gross Margin: Revenue minus Direct Parts WAC and Direct Technician Labor.<br/>**C**: Net Operating Profit including allocated overheads. | Simple revenue minus parts cost misrepresents service profitability by ignoring technician labor cost and workshop supplies. Displaying standard Gross Margin with expandable drill-down ensures accurate executive decision-making. | **Option B: Documented Gross Margin** (Parts Revenue - WAC Cost; Labor Revenue - Direct Labor Allocation) and Net Operating Profit. | `TASK-J.1.1.2`, `TASK-J.3.2.1` | `@aim1sh` | **Pending Owner Approval** |

---

### 1.1 Decision-to-Task Blocking Summary

```mermaid
flowchart LR
    DEC00[DEC-00: Independent PitPerks Identity] -->|APPROVED| PITPERKS[PitPerks Core Product Scope]
    DEC01[DEC-01: Tenancy & Deployment] -->|blocks| T_TENANT[Phase 0: Multi-Tenant Isolation Tasks]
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

Contributors assigned to tasks listed above must confirm that the corresponding decision has been signed off by `@aim1sh` before merging code that locks in an architectural choice.

---

## 2. PitPerks Operational & Technical Risk Matrix

> [!NOTE] Qualification on Risk Mitigation & Security Controls
> The controls detailed below follow defense-in-depth software engineering principles to mitigate operational and technical risks in PitPerks. They do not constitute absolute security guarantees against external physical compromise or insider collusion, but enforce cryptographic verification, least-privilege role boundaries, and tamper-resistant audit logs. Statutory tax compliance is facilitated through configurable rule engines; final accounting accuracy remains subject to dealership finance personnel configuring prevailing statutory rates.

```mermaid
quadrantChart
    title PitPerks Risk Assessment Matrix (Severity vs Likelihood)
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
| **R-01** | **Security** | **Insecure Dev Auth Bypass in Production**: Legacy `auth.js` fallback auto-authenticates callers as Owner with wildcard `['*']` permissions if no token is provided. | **High** | **Critical** | **Severe** | Remove lines 27–40 in `auth.js` during Phase 0. Enforce strict JWT validation in all environments. Add automated test verifying 401 when token is omitted. | Immediate patch deployment; token rotation; audit log review of all unauthenticated endpoints. | Security Lead |
| **R-02** | **Operational** | **Concurrent Double Allocation of Vehicle VIN**: Two sales representatives concurrently allocate the same in-stock vehicle VIN to two different customer bookings. | **Medium** | **Critical** | **Severe** | Implement atomic PostgreSQL row-level lock (`SELECT ... FOR UPDATE`) in VIN allocation transaction. Enforce database unique constraint on `commercial_vehicle_stock.booking_id`. | Second allocation request immediately receives HTTP 409 Conflict with descriptive error message. | Lead Architect |
| **R-03** | **Financial** | **General Ledger & Subledger Imbalance**: Operational transactions (invoicing, payments) succeed but corresponding ledger entries fail, causing financial statement distortion. | **Medium** | **Critical** | **Severe** | Execute all operational updates and journal entries within a single atomic database transaction (`withTransaction`). Enforce database check constraints: $\sum \text{Debit} = \sum \text{Credit}$. | Transaction rollback prevents partial writes. Automated daily integrity reconciliation script flags any orphan vouchers. | Finance Lead |
| **R-04** | **Confidentiality** | **Sales Lead & CNIC Theft / Cross-Salesperson Leak**: A sales representative accesses and downloads competitor leads or customer identity documents of another salesperson. | **High** | **High** | **Severe** | Enforce row-level ownership filtering in backend SQL (`WHERE assigned_to = req.user.id`). Protect document downloads with ownership validation and mandatory audit logging. | Cross-access attempts return 403 Forbidden and immediately trigger high-priority security audit alert. | Delivery Lead |
| **R-05** | **Inventory** | **Negative Stock Issuance & Inventory Distortion**: Workshop issues parts when physical stock is missing, causing negative inventory balances and erroneous WAC calculations. | **Medium** | **High** | **Major** | Implement database constraint preventing negative stock: `CHECK (quantity_on_hand >= 0)`. Stock issuance verifies on-hand quantity before decrementing. | If stock is insufficient, system prompts advisor to create an Emergency Purchase Requisition or halts issuance. | Parts Lead |
| **R-06** | **Disaster Recovery** | **Database Failure or Data Loss**: Hardware failure, host crash, or data corruption resulting in lost records. | **Low** | **Catastrophic** | **Major** | Configure automated daily encrypted PostgreSQL dumps with offsite S3 synchronization. Retain daily backups for 30 days and monthly backups for 12 months. | Documented Disaster Recovery Runbook (`docs/operations/disaster-recovery.md`) with tested 2-hour Recovery Time Objective (RTO) and 15-minute Recovery Point Objective (RPO). | DevOps Engineer |
| **R-07** | **Organizational** | **Staff Adoption & Workflow Friction**: Workshop technicians or sales staff bypass system procedures, resorting to paper job cards or unrecorded cash transactions. | **High** | **Medium** | **Major** | Conduct role-specific hands-on training sessions during Phase 7. Enforce Gate Pass requirement: security guards cannot release vehicles without a printed PitPerks Gate Pass. | Gate security enforcement guarantees compliance since vehicles cannot physically leave the facility without a system voucher. | Product Owner |
| **R-08** | **Regulatory** | **Provincial / Federal Tax Rate Revisions**: Tax authorities alter sales tax rates or withholding schedules during or after implementation. | **Medium** | **Medium** | **Moderate** | Decouple tax calculation into configurable parameter table (`organization_tax_rules`). Avoid hardcoding tax rates in application source code. | System Administrator updates tax rate via Administration Console without requiring code redeployment. | Finance Lead |

---

## 3. Product Roadmap Deliverables & Operational Requirements

> [!IMPORTANT] Commercial Scope & Delivery Distinction
> Section 13 of the reference specification outlined commercial deliverables for a software-house client contract (e.g. custom client warranties, dedicated support SLAs). For PitPerks, these operational capabilities are mapped to **standard platform deliverables**: automated backup cron scripts, disaster recovery runbooks, data export packages, and user operating manuals.
>
> Commercial pricing, subscription tiers, customer warranty terms, and client SLAs represent future product decisions managed by `@aim1sh`.

### 3.1 PitPerks Platform Operational Deliverables
1. **Source Code & Data Ownership**: Subscribers own 100% of their operational data, customer documents, financial ledgers, and inventory records.
2. **Data Portability & Exit Utility**: PitPerks will provide an automated, unencrypted database export (JSON/CSV archive) accessible via the Administration Panel (`REQ-ADM-04`).
3. **Automated Backup & Disaster Recovery**: Built-in automated daily PostgreSQL database dump and retention mechanism (30 daily backups, 12 monthly archives) with verified restoration runbook.
4. **Documentation & User Training Assets**: Role-specific operating guides and onboarding walkthroughs for Sales, Mechanical Service, Body & Paint, Spare Parts, Cashier, and Accounts.
