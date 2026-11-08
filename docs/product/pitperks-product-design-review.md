# PitPerks Workshop Management Portal: Product Design, HCI Review & Operations Blueprint

> **Status:** Approved Baseline Documentation · Branch: `docs/product-design-backlog` · Target: `main`  
> **Target Audience:** Project Owner (`@aim1sh`), Service Advisors, Lead Engineers, Contributors  
> **Scope:** Operational workflow audit, human-computer interaction (HCI) evaluation, 23 application routes, wireframes, and contributor backlog.

---

## 1. Executive Summary & Design Vision

PitPerks is designed to streamline day-to-day operations for independent automotive repair centers and service bays. The existing codebase provides a solid full-stack foundation (Vite 8, React 19, Express 5, PostgreSQL 14+). 

An operational and human-computer interaction review reveals three core areas for improvement:
1. **The Disconnected Table Model**: In the current application, Bookings, Work Orders, Estimates, Invoices, and Inventory are treated as disconnected directory tables. In a real garage, a job represents a single continuous vehicle lifecycle. Contributors must unify these records into a cohesive job card to reduce screen switching and manual re-typing.
2. **Workflow Progression Deadlocks**: Certain state transitions lack interactive controls—work orders freeze at "Awaiting Approval" without an authorization modal ([#30](https://github.com/aim1sh/workshop-management-portal/issues/30)), force every vehicle into "Waiting for Parts" mechanically ([#42](https://github.com/aim1sh/workshop-management-portal/issues/42)), and dead-end at completion because there is no "Generate Invoice" action ([#44](https://github.com/aim1sh/workshop-management-portal/issues/44)).
3. **Multi-Role Operations**: The current UI assumes a single desktop operator (the Owner), whereas a busy workshop relies on distinct operational actors: **Service Advisors** handling counter intake, **Technicians** in service bays on mobile devices/tablets, and **Cashiers** collecting multi-tender payments.

---

## 2. Role Architecture & Operational Journeys

### 2.1 Supported Roles vs. Proposed Operational Roles

| Role | Current Codebase Status | Current Experience & Tooling | Proposed Dedicated Experience |
| :--- | :--- | :--- | :--- |
| **Workshop Owner / GM** | **Supported Today** (Active profile: "Hassan Ahmed") | Monolithic sidebar, overview dashboard with non-reactive date filters, full read/write directory access. | **Business Cockpit**: Real-time bay occupancy, technician efficiency metrics, gross margin on parts vs. labor, end-of-day cash reconciliation. |
| **Service Advisor (Front-of-House)** | **Proposed UI** (Modeled in DB `role: service_advisor`) | Must navigate 5 menus to check in a car, build an estimate, or deliver a vehicle. | **Fast Counter Workspace**: Quick Walk-in Intake drawer, customer/vehicle phone search, live estimate approval messenger, customer WhatsApp integration. |
| **Technician (Bay / Workshop Floor)** | **Proposed UI** (Modeled in DB `role: technician`) | Forced to use desktop table view. Checklists are non-persistent. No time-clocking. | **Mobile Bay View**: Touch-optimized (48px targets), assigned job queue, Digital Vehicle Inspection (DVI) with condition toggles, one-tap parts requisition. |
| **Cashier / Billing Agent** | **Proposed UI** (Falls under `manager` permission) | Invoices page lacks payment recording dialog or receipt printing. | **Rapid Checkout Terminal**: Split payments (Cash + Card + Raast QR), customer balance reconciliation, automated Gate Pass release. |
| **Parts Manager / Storekeeper** | **Proposed UI** (Generic directory interface) | Manual text entry in directory tables. No stock allocation to active jobs. | **Parts Desk View**: Job-linked parts picking list, low-stock reorder triggers, purchase order receiving scanner. |

---

### 2.2 A Busy Day at AutoCare Workshop: Operational Walkthrough

```mermaid
journey
    title A Day at AutoCare Workshop (Operational Reality vs. System Friction)
    section 08:30 - Opening Schedule
      Review today's appointments: 4: Service Advisor
      Check technician duty & bay availability: 2: Service Advisor, Friction: Schedule page lacks bay view & time slots
    section 09:15 - Handling a Walk-In
      Customer arrives with noisy brakes: 5: Customer
      Lookup returning customer & car: 2: Service Advisor, Friction: No autocomplete; retypes name & plate
      Create intake & check-in: 1: Service Advisor, Blocker: UI requires selecting existing booking first
    section 10:00 - Dispatch & Inspection
      Assign to Usman Shah (Bay 2): 3: Service Advisor
      Technician performs multi-point DVI: 2: Technician, Friction: Checklist reset on reload; no photo upload
    section 11:30 - Estimate & Approval
      Build estimate (Pads + Rotors + Labor): 3: Service Advisor
      Send estimate via phone/messaging: 2: Service Advisor
      Customer calls back to approve: 1: Customer, Blocker: Work order stuck at Awaiting Approval (No action button)
    section 13:00 - Parts Delay & Resumption
      Parts room out of rotors; call supplier: 3: Parts Manager
      Put job on Parts Hold: 1: Service Advisor, Blocker: Linear stage forces all jobs into Waiting for Parts permanently
    section 16:00 - QC & Billing
      Complete repair & road-test QC: 3: Technician
      Mark Ready for Pickup: 4: Service Advisor
      Generate final invoice: 1: Service Advisor, Blocker: Missing Generate Invoice action on work order
    section 17:30 - Handover & Payment
      Customer arrives; pay cash & card: 2: Cashier, Blocker: No payment modal on invoices screen
      Print gate pass & release vehicle: 2: Service Advisor, Friction: No delivery handover receipt
    section 18:30 - End-of-Day Review
      Owner reviews daily revenue & receivables: 2: Owner, Friction: Revenue chart hardcoded 0s; date toggles inert
```

#### Step-by-Step Operational Analysis:
1. **Opening the Schedule (08:30)**:
   - *Goal*: Advisor assesses bay capacity and technician workload.
   - *Current Behavior*: [`frontend/src/pages/Schedule/SchedulePage.tsx`](../../frontend/src/pages/Schedule/SchedulePage.tsx) renders 3 static cards without time slots or bay allocations.
   - *Proposed Design*: Hourly resource timeline (09:00–18:00) with draggable appointment blocks.
2. **Handling a Walk-In (09:15)**:
   - *Goal*: Check in an unscheduled vehicle in under 90 seconds.
   - *Current Behavior*: [`frontend/src/App.tsx`](../../frontend/src/App.tsx#L806-L883) forces selecting from existing bookings (`<select name="booking">`). Staff cannot create a work order for a walk-in without first creating a placeholder booking.
   - *Proposed Design*: A dedicated Quick Intake Drawer allowing direct work-order creation with customer/vehicle auto-completion.
3. **Dispatch & Inspection (10:00)**:
   - *Goal*: Tech conducts multi-point inspection and captures vehicle condition.
   - *Current Behavior*: [`frontend/src/pages/WorkOrders/WorkOrderDetailPage.tsx`](../../frontend/src/pages/WorkOrders/WorkOrderDetailPage.tsx#L186-L251) has 5 static checkboxes storing state in React memory; inputs vanish on reload.
   - *Proposed Design*: Persistent Digital Vehicle Inspection (DVI) checklist with 3-state condition chips (Good / Needs Attention / Urgent).
4. **Estimate & Customer Approval (11:30)**:
   - *Goal*: Present parts and labor quote; record customer approval or decline.
   - *Current Behavior*: **Confirmed Defect ([#30](https://github.com/aim1sh/workshop-management-portal/issues/30))**. The page displays a static yellow warning box. There is no button to record customer authorization or decline ([#45](https://github.com/aim1sh/workshop-management-portal/issues/45)).
   - *Proposed Design*: Interactive authorization modal recording decision (`approved`, `declined`, `partial`), method (`in_person`, `phone`, `messaging`), and notes.
5. **Handling Delayed Parts (13:00)**:
   - *Goal*: Put job on hold while supplier delivers parts; reassign tech to another car.
   - *Current Behavior*: **Confirmed Defect ([#42](https://github.com/aim1sh/workshop-management-portal/issues/42))**. Advancing from "In Progress" mechanically moves the job into "Waiting for Parts", where `canAdvance` is hardcoded to `false` with no release button.
   - *Proposed Design*: Decoupled job hold system where stage represents repair work and secondary chips flag holds (`Parts Hold`, `Approval Hold`).
6. **Payment & Vehicle Handover (17:30)**:
   - *Goal*: Cashier records payment (Cash, Card, Raast) and issues a Gate Pass.
   - *Current Behavior*: **Confirmed Defect ([#44](https://github.com/aim1sh/workshop-management-portal/issues/44), [#40](https://github.com/aim1sh/workshop-management-portal/issues/40))**. Missing `POST /api/invoices` endpoint and missing payment recording modal.
   - *Proposed Design*: Payment recording drawer on invoices and work orders supporting multi-tender splits and receipts.

---

## 3. Page-by-Page Findings & Design Inventory (All 23 Routes)

### 3.1 Operations & Core Workflow Routes

#### Route 1: `/` — Overview / Workshop Cockpit
* **Purpose & Audience**: Workshop Owner and GM tracking floor volume, bottlenecks, revenue, and pending actions.
* **Current Behavior**: Date filter pills ("Today", "This week", "This month") only mutate cosmetic text ([#41](https://github.com/aim1sh/workshop-management-portal/issues/41)); "Needs your attention" card has hardcoded items; revenue chart hardcodes 0 for 6 days of the week ([#35](https://github.com/aim1sh/workshop-management-portal/issues/35)).
* **Missing Capabilities**: Real-time bay occupancy radar; daily payment breakdown (Cash vs. Card vs. Raast); direct walk-in quick intake button.
* **Proposed Design**: Top KPI cards (Floor Vehicles, Blocked Jobs, Invoiced Revenue, Overdue Jobs); left 65% floor kanban summary + hourly schedule; right 35% actionable blocker feed (`[Authorize]`, `[Order Part]`) + technician workload meters.

#### Route 2: `/bookings` — Bookings & Appointment Calendar
* **Purpose & Audience**: Service Advisors managing customer reservations.
* **Current Behavior**: Reschedule control is hidden in an `onBlur` event on a native time input; "Check in vehicle" button updates local state but does not create an intake record; Week and Month views are non-functional placeholder mocks ([#38](https://github.com/aim1sh/workshop-management-portal/issues/38)).
* **Missing Capabilities**: Bay capacity guardrails; phone-number customer auto-fill; direct 1-click "Check In & Create Work Order".
* **Proposed Design**: Left mini-calendar and bay selector; right hourly Gantt schedule per bay/technician.

#### Route 3: `/workboard` — Workshop Floor Kanban
* **Purpose & Audience**: Workshop Foreman and Floor Technicians tracking live vehicle flow.
* **Current Behavior**: Renders 10 wide horizontal columns causing severe scrolling; includes non-floor stages ("Booked", "Delivered"); zero drag-and-drop or quick-action buttons.
* **Missing Capabilities**: Collapsible stage columns; visual blocker chips (Red: Parts Hold, Amber: Approval); technician filter tabs (`All`, `Ali Raza`, `Usman Shah`).
* **Proposed Design**: 5 active floor columns: *1. Intake & Inspection*, *2. Awaiting Customer*, *3. In Bay / Repairing*, *4. Quality Control*, *5. Ready for Handover*.

#### Route 4: `/work-orders` — Work Orders Directory
* **Purpose & Audience**: Service Advisors and Managers scanning all open and historical jobs.
* **Current Behavior**: Displays basic list; lacks service bay column, promised completion time, or active blocker indicators.
* **Missing Capabilities**: Filter by active bay; quick filter for blocked jobs (`Parts Hold`, `Awaiting Approval`).
* **Proposed Design**: Accessible table view with quick-filter chips, technician avatars, and direct links to the Unified Work Order Hub.

#### Route 5: `/work-orders/:id` — Work Order Detail Hub
* **Purpose & Audience**: Primary operational spine for Advisors and Technicians.
* **Current Behavior**: **Confirmed Defects ([#30](https://github.com/aim1sh/workshop-management-portal/issues/30), [#42](https://github.com/aim1sh/workshop-management-portal/issues/42))**. Detail page deadlocks on Awaiting Approval and Waiting for Parts; checklists reset on reload; no button to generate an invoice.
* **Missing Capabilities**: Persistent header with vehicle, customer, technician, bay, and blocker status; embedded Estimate Builder; Customer Approval Modal; Parts Requisition sub-table; "Generate Final Invoice" button.
* **Proposed Design**: See **Wireframe 1** below (Unified Work Order Hub).

---

### 3.2 Customer, Vehicle & Catalog Directories

#### Route 6: `/customers` — Customers Directory & CRM
* **Purpose & Audience**: Front-of-house staff accessing customer contact info, vehicle ownership, and billing history.
* **Current Behavior**: Generic static table wrapper (`DirectoryPage.tsx`); adding a record only modifies temporary React state; clicking a row opens an inert key-value modal.
* **Missing Capabilities**: Customer 360° Drawer (total spend, registered vehicles, open estimates, unpaid invoices, WhatsApp shortcut).
* **Proposed Design**: Master-detail split layout with direct "Start Work Order" action.

#### Route 7: `/vehicles` — Vehicles Directory & Fleet Records
* **Purpose & Audience**: Technicians and Advisors checking vehicle specs, mileage, and service records.
* **Current Behavior**: Generic static table wrapper; row click displays raw JSON-like attributes.
* **Missing Capabilities**: Vehicle Service Passport (chronological history of all past visits, odometer readings, and inspection findings).
* **Proposed Design**: Vehicle passport drawer with historical timeline of all work orders and parts installed.

#### Route 8: `/services` — Service Catalog
* **Purpose & Audience**: Service Advisors configuring standard jobs, labor times, and pricing.
* **Current Behavior**: Static list of services and prices wrapped in `DirectoryPage.tsx`.
* **Missing Capabilities**: Standard labor hours specification; category filtering; service package bundles.
* **Proposed Design**: Tiered catalog with estimated labor durations and base price matrix.

---

### 3.3 Billing, Finance & Team Management

#### Route 9: `/estimates` — Estimates & Quotations
* **Purpose & Audience**: Service Advisors preparing customer repair quotes.
* **Current Behavior**: Static directory list; lacks interactive line-item estimate builder.
* **Missing Capabilities**: Multi-line item pricing (Labor + Parts + Shop Supplies + Sales Tax); line-item approval checkboxes.
* **Proposed Design**: Interactive quote builder linked to inventory parts and service catalog.

#### Route 10: `/invoices` — Invoices & Accounts Receivable
* **Purpose & Audience**: Cashier and Manager tracking invoiced amounts and collections.
* **Current Behavior**: Disconnected static table; lacks payment recording modal ([#40](https://github.com/aim1sh/workshop-management-portal/issues/40)); missing backend `POST /api/invoices` ([#44](https://github.com/aim1sh/workshop-management-portal/issues/44)).
* **Missing Capabilities**: Payment Recording Drawer (Cash, Card, Raast, Split payments); printable PDF receipts.
* **Proposed Design**: Invoice summary with one-click `[Record Payment]` opening multi-tender drawer with automatic gate-pass generation.

#### Route 11: `/employees` — Staff Directory & Roles
* **Purpose & Audience**: Workshop Owner managing technician and advisor profiles.
* **Current Behavior**: Static list of employees wrapped in `DirectoryPage.tsx`.
* **Missing Capabilities**: Role-based access control assignments (`owner`, `manager`, `service_advisor`, `technician`).
* **Proposed Design**: Staff profile cards with role badges and active job assignment counts.

#### Route 12: `/schedule` — Technician Schedule & Bay Assignments
* **Purpose & Audience**: Service Manager balancing technician throughput and bay allocations.
* **Current Behavior**: Renders 3 hardcoded cards; newly added employees do not appear ([#37](https://github.com/aim1sh/workshop-management-portal/issues/37)); no time dimension or bay scheduling.
* **Missing Capabilities**: Daily hourly resource grid (09:00–18:00); bay allocation tracking; technician specialization matching.
* **Proposed Design**: Visual timeline matrix with technicians as rows and hours as columns.

---

### 3.4 Inventory & Procurement Routes

#### Route 13: `/parts` (and `/inventory`) — Parts & Stock Inventory
* **Purpose & Audience**: Parts Manager and Technicians maintaining stock levels.
* **Current Behavior**: Standalone table; reserved quantities do not link to work order demand; low-stock status is passive text.
* **Missing Capabilities**: Direct "Allocate Part to Work Order" action; one-click "Create PO for Low Stock Parts".
* **Proposed Design**: Parts inventory with stock status chips (`In Stock`, `Low Stock`, `On Order`) and 1-click Requisition Drawer.

#### Route 14: `/suppliers` — Parts Suppliers Directory
* **Purpose & Audience**: Parts Manager managing vendor contacts and terms.
* **Current Behavior**: Static directory list wrapped in `DirectoryPage.tsx`.
* **Missing Capabilities**: Purchase order history per supplier; primary contact quick-call/email actions.
* **Proposed Design**: Vendor cards with contact links and active PO count.

#### Route 15: `/purchase-orders` — Purchase Orders & Receiving
* **Purpose & Audience**: Parts Manager ordering and receiving workshop supplies.
* **Current Behavior**: Static table; receiving a PO does not update parts inventory stock.
* **Missing Capabilities**: Line-item PO receiving workflow that increments PostgreSQL stock levels.
* **Proposed Design**: Multi-line PO editor with "Mark Received" button updating `parts` inventory.

---

### 3.5 Growth, Insights & Configuration Routes

#### Route 16: `/offers` — Promotional Offers & Perks
* **Purpose & Audience**: Owner configuring seasonal service discounts.
* **Current Behavior**: Static directory wrapped in `DirectoryPage.tsx`.
* **Missing Capabilities**: Customer mobile app push trigger; active redemption rules.
* **Proposed Design**: Offer cards with toggle switches and usage statistics.

#### Route 17: `/redemptions` — Perk Redemptions Ledger
* **Purpose & Audience**: Cashier verifying customer discount vouchers.
* **Current Behavior**: Read-only ledger of past demo redemptions.
* **Missing Capabilities**: Live voucher code search and validation input.
* **Proposed Design**: Voucher verification tool with one-click apply to active invoice.

#### Route 18: `/expenses` — Operating Expenses Ledger
* **Purpose & Audience**: Owner tracking garage operating costs (rent, utilities, tools).
* **Current Behavior**: Table wrapped in `DirectoryPage.tsx`; expenses are not connected to P&L reporting.
* **Missing Capabilities**: Categorized expense entry factoring into net profit calculations.
* **Proposed Design**: Operating expense log with category breakdowns.

#### Route 19: `/reviews` — Customer Feedback
* **Purpose & Audience**: Owner monitoring service satisfaction and technician ratings.
* **Current Behavior**: Placeholder empty state ("No verified reviews connected").
* **Missing Capabilities**: Customer review collection link generation.
* **Proposed Design**: Star rating summary and customer feedback feed.

#### Route 20: `/reports` — Business Reports & Analytics
* **Purpose & Audience**: Owner reviewing garage profitability and technician output.
* **Current Behavior**: Period selector hardcoded to October vs. September empty state.
* **Missing Capabilities**: True Gross Profit Calculation (`Labor + Parts - Parts Cost - Expenses`); Technician Efficiency Index.
* **Proposed Design**: Financial summary cards with real database aggregations.

#### Route 21: `/settings` — Workshop Configuration
* **Purpose & Audience**: Owner setting garage hours, tax rates, and rules.
* **Current Behavior**: Settings form inputs reset to defaults on page refresh ([#39](https://github.com/aim1sh/workshop-management-portal/issues/39)).
* **Missing Capabilities**: Backend persistence to `workshops` table ([#14](https://github.com/aim1sh/workshop-management-portal/issues/14)).
* **Proposed Design**: Tabbed settings form with real `PATCH /api/workshops/:id` persistence.

#### Route 22: `/notifications` — Activity Center & Alerts
* **Purpose & Audience**: All staff monitoring system events and blockers.
* **Current Behavior**: 4 static unlinked mock alerts.
* **Missing Capabilities**: Deep links navigating directly to the affected job or estimate.
* **Proposed Design**: Real event stream with 1-click navigation to actionable items.

#### Route 23: `*` — Not Found Handler
* **Purpose & Audience**: Fallback for broken links.
* **Current Behavior**: Standard 404 page with return link.
* **Proposed Design**: Retain existing clean fallback.

---

## 4. Shared Component Architecture Plan

To eliminate fragmented code and inconsistent behavior, the following **shared design system primitives** are defined for contributors:

```mermaid
graph TD
    DS[PitPerks Core Design System]
    
    DS --> C1[Searchable Combobox<br/><i>Async customer, vehicle, & part selector</i>]
    DS --> C2[Lifecycle Action Header<br/><i>Persistent status, blockers, & primary transitions</i>]
    DS --> C3[Accessible Data Table<br/><i>Row keyboard focus, sorting, pagination, ARIA</i>]
    DS --> C4[Optimistic Sync Pill<br/><i>Cloud saved, syncing, or offline queue badge</i>]
    DS --> C5[Payment Drawer Primitive<br/><i>Multi-tender: Cash, Card, Raast, Split</i>]
    
    C1 --> P1[Intake Modal, Booking Modal, Estimates, POs]
    C2 --> P2[Work Order Detail, Booking Drawer]
    C3 --> P3[All 12 Directory Tables & Work Orders List]
    C4 --> P4[Global Topbar & Work Order Header]
    C5 --> P5[Invoices Page & Work Order Checkout]
```

1. **`SearchableCombobox<T>`**: Replaces `<select>` and raw text inputs with debounced async search, keyboard arrow navigation (`↑`/`↓`), `Enter` to select, and inline record creation. *(Applies to Intake, Bookings, Estimates, POs)*.
2. **`LifecycleActionHeader`**: Persistent summary banner displaying Reference ID, Customer/Vehicle chips, Current Status Badge, Active Blocker Banner, and Contextual Primary Action Button. *(Applies to Work Orders, Bookings, Estimates)*.
3. **`AccessibleDataTable<T>`**: Standardized table wrapper enforcing `tabIndex={0}`, keyboard navigation, ARIA live regions, and fixing the `"Showing 1–0 of 0"` off-by-one pagination bug ([#47](https://github.com/aim1sh/workshop-management-portal/issues/47)).
4. **`OptimisticSyncIndicator`**: Real-time topbar sync badge (`Saved to Cloud` / `Syncing...` / `Offline - Changes Queued`), replacing deceptive offline toasts ([#48](https://github.com/aim1sh/workshop-management-portal/issues/48)).
5. **`PaymentCollectionDrawer`**: Multi-tender payment capture (Cash, Card, Raast QR), customer credit balance reconciliation, and delivery gate-pass issuance.

---

## 5. Concrete Annotated Wireframes

### Wireframe 1: Unified Work Order Hub (`/work-orders/:id`)
*Primary Action Screen for Service Advisors & Technicians*

```text
+---------------------------------------------------------------------------------------------------+
|  < Back to Work Orders    WO-2042 · 2024 Honda Civic · ISB-9988                        [Print Job Sheet] |
+---------------------------------------------------------------------------------------------------+
|  CUSTOMER: Zain Malik (0300-5551234)  |  ODOMETER: 38,400 km  |  TECH: Usman Shah  |  BAY: Bay 2  |
|  LIFECYCLE STATUS: [ In Progress ]    |  BLOCKER: [ Parts Hold: Brake Rotors - ETA 3:30 PM ]      |
+---------------------------------------------------------------------------------------------------+
|  [!] WORKSHOP ACTION REQUIRED:                                                                    |
|  Customer authorized Front Brake Pads. Rear Rotors declined. Awaiting supplier delivery.          |
|  [ Release Parts Hold ]   [ Mark Work Complete -> Quality Check ]   [ Reassign Bay / Tech ]       |
+---------------------------------------------------------------------------------------------------+
|  TABS:  [1. Job Card & Tasks (3)]  [2. Inspection DVI (12)]  [3. Parts Requisition]  [4. Invoice] |
+---------------------------------------------------------------------------------------------------+
|  AUTHORIZED TASKS & SERVICES                                        LABOR TIME    RATE     TOTAL  |
|  [x] Complete Brake System Inspection & Bleed                       45 min     PKR 2,500  PKR 2,500|
|      Tech: Usman Shah · Completed at 11:15 AM                                                     |
|  [ ] Replace Front Brake Pads (Semi-Metallic)                       60 min     PKR 3,500  PKR 3,500|
|      Tech: Usman Shah · In Progress...                                                            |
|                                                                                                   |
|  REQUISITIONED PARTS (Allocated from Inventory)                     QTY  STATUS   UNIT     TOTAL  |
|  [P] BRK-HON-012: Honda Front Brake Pads (Set)                      1    Issued   PKR 8,500  8,500|
|  [P] ROT-HON-004: Honda Ventilated Brake Rotors                     2    Ordered  PKR 6,000 12,000|
|      Supplier: Pak Auto Parts · PO-0414 · ETA: Today 3:30 PM                                      |
+---------------------------------------------------------------------------------------------------+
|  INTERNAL WORKSHOP NOTES                                  |  BILLING SNAPSHOT                     |
|  +------------------------------------------------------+ |  Labor Total:       PKR  6,000        |
|  | Caliper slide pins were sticking on LH side. Cleaned | |  Parts Total:       PKR 20,500        |
|  | and relubricated with high-temp synthetic grease.    | |  Taxes (PRA 5%):    PKR  1,325        |
|  +------------------------------------------------------+ |  ESTIMATE TOTAL:    PKR 27,825        |
|  [ Save Internal Note ]                                   |  [ Generate Final Invoice ]           |
+---------------------------------------------------------------------------------------------------+
```
* **Alternate State (`Awaiting Approval`)**: The action bar replaces progress buttons with: `[ Record Phone / WhatsApp Approval ]` and `[ Record Customer Decline ]`.
* **Owner Decision Needed**: *When an estimate is declined, should the work order transition to `cancelled` immediately, or to `ready_for_pickup` with an inspection diagnostic fee?*

---

### Wireframe 2: 60-Second Walk-In Vehicle Intake Drawer
*Fast counter screen allowing Service Advisors to ingest vehicles without prior bookings.*

```text
+-----------------------------------------------------------------------------------+
|  QUICK VEHICLE INTAKE & CHECK-IN                                              [X] |
+-----------------------------------------------------------------------------------+
|  STEP 1: CUSTOMER & VEHICLE LOOKUP                                                |
|  Phone or Registration Plate: [ 0300-5551234 or ISB-9988                        ] |
|  Matched: [ Zain Malik · 0300-5551234 ]  |  Vehicle: [ 2024 Honda Civic · White ]  |
|  (+ New Customer / Vehicle toggle if not found)                                   |
+-----------------------------------------------------------------------------------+
|  STEP 2: INTAKE INSPECTION & CONDITION                                            |
|  Current Odometer (km): [ 38,400    ]   Fuel Level: [ ( ) E  ( ) 1/4  (*) 1/2  ( ) F ]
|  Customer Primary Complaint:                                                      |
|  [ Grinding noise when braking at low speeds; AC cooling weak in afternoon      ] |
|  Select Initial Services:                                                         |
|  [*] Brake Diagnostics (PKR 1,500)    [*] AC Inspection (PKR 2,000)               |
+-----------------------------------------------------------------------------------+
|  STEP 3: FLOOR DISPATCH                                                           |
|  Assign Technician: [ Usman Shah (Brakes Specialist)        v ]                   |
|  Assign Service Bay: [ Bay 2 - 2-Post Lift (Available Now)   v ]                   |
|  Promised Completion: Date: [ 2024-10-24 ]   Time: [ 04:30 PM ]                   |
+-----------------------------------------------------------------------------------+
|  [ Cancel ]                              [ Check In & Open Work Order Card (Enter) ] |
+-----------------------------------------------------------------------------------+
```
* **Alternate State (New Customer)**: If search yields no match, fields expand inline for Customer Name, Phone, Vehicle Make, Model, and Year without navigating away.
* **Owner Decision Needed**: *When an advisor creates an unscheduled walk-in intake, should the system automatically insert a matching retrospective booking record for calendar reporting, or treat work orders as independent entities?*

---

### Wireframe 3: Mobile Technician Bay View (`/tech/bay`)
*Touch-optimized (48px targets) for technicians with greasy hands under the lift.*

```text
+---------------------------------------------------+
| [=] PitPerks Tech      Usman Shah · Bay 2    (3)  |
+---------------------------------------------------+
| ACTIVE JOB IN BAY 2                               |
| WO-2042 · 2024 Honda Civic                        |
| Registration: ISB-9988 · Due: 04:30 PM            |
| Status: [ IN PROGRESS ]                           |
+---------------------------------------------------+
| [!] Complaint: Grinding noise when braking         |
+---------------------------------------------------+
| DIGITAL INSPECTION CHECKLIST (Tap to assess)      |
|                                                   |
| Front Brake Pads:                                 |
| [ PASS ]  [ ADVISORY ]  [* URGENT *]              |
| Note: Worn down to 1.5mm backing plate            |
| [+ Attach Photo from Camera]                      |
|                                                   |
| Brake Fluid Boiling Point:                        |
| [* PASS *]  [ ADVISORY ]  [ URGENT ]              |
|                                                   |
| Front Suspension Bushings:                        |
| [ PASS ]  [* ADVISORY *]  [ URGENT ]              |
+---------------------------------------------------+
| PARTS STATUS FOR THIS JOB                         |
| [*] Honda Brake Pads (Ready at parts counter)     |
| [!] Honda Rotors (Awaiting delivery - ETA 3:30)   |
+---------------------------------------------------+
| QUICK ACTIONS:                                    |
| [ + Request Additional Part ]                     |
| [ ! Put Job on Parts Hold ]                       |
| [ V Mark Repair Completed -> Send to QC ]         |
+---------------------------------------------------+
```

---

## 6. Prioritized Opportunity Backlog

| ID | Title & Scope | Affected Role | Priority | Provisional Effort | Dependencies | Verification Metric |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GAP-01** | **Unified Work Order Hub** (Tasks, DVI, Parts, Billing in one screen) | Advisor, Tech | **Critical** | ~5 days | [#30](https://github.com/aim1sh/workshop-management-portal/issues/30), [#42](https://github.com/aim1sh/workshop-management-portal/issues/42), [#44](https://github.com/aim1sh/workshop-management-portal/issues/44) | Zero tab switches between repair and billing. |
| **GAP-02** | **60-Second Walk-In Intake Flow** (Direct intake without booking requirement) | Advisor | **Critical** | ~3 days | [#9](https://github.com/aim1sh/workshop-management-portal/issues/9), [#28](https://github.com/aim1sh/workshop-management-portal/issues/28) | Intake completed in <90s unassisted. |
| **UX-01** | **Estimate Authorization & Decline Flow** (Line-item customer decisions) | Advisor | **Critical** | ~2 days | [#30](https://github.com/aim1sh/workshop-management-portal/issues/30), [#45](https://github.com/aim1sh/workshop-management-portal/issues/45) | Zero work orders deadlocked at approval. |
| **UX-02** | **Decoupled Job Hold System** (Explicit parts hold; bypasses forced stage) | Foreman, Advisor | **High** | ~2 days | [#42](https://github.com/aim1sh/workshop-management-portal/issues/42) | In Progress advances to QC when parts not needed. |
| **UX-03** | **Checkout & Payment Recording Drawer** (Cash, Card, Raast, Gate Pass) | Cashier, Advisor | **High** | ~3 days | [#10](https://github.com/aim1sh/workshop-management-portal/issues/10), [#40](https://github.com/aim1sh/workshop-management-portal/issues/40), [#44](https://github.com/aim1sh/workshop-management-portal/issues/44) | Invoice status turns Paid; Gate Pass issued. |
| **DS-01** | **Accessible Table & Keyboard Suite** (ARIA, keyboard navigation, row focus) | All Roles | **Medium** | ~2 days | [#46](https://github.com/aim1sh/workshop-management-portal/issues/46), [#47](https://github.com/aim1sh/workshop-management-portal/issues/47) | 100% WCAG 2.1 AA keyboard navigable. |

---

## 7. Workshop Usability Testing Plan

* **Session Length**: 45 minutes with 3 workshop participants (1 Service Advisor, 1 Technician, 1 Owner).
* **Test Environment**: Service Advisor on desktop; Technician on mobile tablet. Pre-loaded with synthetic PostgreSQL records.
* **Realistic Tasks**:
  1. **The Urgent Walk-In**: Check in an unscheduled Toyota Corolla (`LEA-4412`) with screeching brakes, 48,000 km odometer, and assign it to Bay 1 in <90 seconds.
  2. **Inspection & Approval**: Perform brake inspection, build quote for brake pads + labor (PKR 12,000), and record telephone customer approval unassisted.
  3. **Delayed Parts Recovery**: Mark rotors on "Parts Hold" with an ETA of 3:30 PM, verifying the job card shows a hold badge on the floor board without stopping other bay work.
  4. **Checkout & Gate Pass**: Complete QC, generate final invoice, record PKR 12,000 cash payment, and issue a delivery gate pass.
* **Core Debrief Questions**:
  - *"Where did you feel forced to retype information the system should have known?"*
  - *"At any point did you wonder what you were supposed to click next?"*
  - *"Could a technician with greasy hands realistically use this in the bay?"*
