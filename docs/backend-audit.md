# PitPerks — Backend Audit Report

## 1. Existing Architecture and Entry Points

### Workspace
- **Root**: pnpm workspace with `frontend/` and `backend/` packages.
- **Frontend**: React 19 + TypeScript + Vite, port **8443**.
- **Backend**: Node.js + Express 5 (ESM), port **5001**.

### Backend Entry Point (`backend/src/server.js`)
- Single-file Express app, 200 lines.
- Loads `initialData.json` into an in-memory `db` object at startup — **no database**.
- No authentication, no middleware beyond CORS and JSON parsing.
- CORS is wide-open (`origin: '*'`).
- Existing endpoints: `GET /api/health`, `GET /api/session`, `GET /api/workshop`, `GET /api/overview`, `GET/POST /api/bookings`, `PATCH /api/bookings/:id`, `GET/POST /api/work-orders`, `GET /api/work-orders/:id`, `PATCH /api/work-orders/:id`, `GET /api/technicians`.

### Frontend Entry Point
- **All state is in-memory React state in `App.tsx`** — no live API calls are made by any page component.
- `frontend/src/api/client.ts` defines `fetchBackendApi` and `pitperksRequest`, but neither is called.
- All data comes from `frontend/src/data/index.ts` (mock data constants).

---

## 2. Current Frontend-to-Backend Data Contracts

The frontend does **not** currently call the backend. All pages receive data as React props from `App.tsx`.

| Frontend consumer | Data shape | Current source |
|---|---|---|
| `OverviewPage` | `Booking[]`, `Job[]`, `Row[]` invoices | `initialBookings`, `initialJobs`, `directories.invoices` |
| `BookingsPage` | `Booking[]`, `setBookings` | `initialBookings` via `useState` |
| `WorkboardPage` | `Job[]` | `initialJobs` via `useState` |
| `WorkOrdersPage` | `Job[]` | `initialJobs` via `useState` |
| `WorkOrderDetailPage` | `Job[]`, `setJobs` | `initialJobs` via `useState` |
| `CustomersPage` | `directories.customers` | Mock `Row[]` derived from `initialBookings` |
| `VehiclesPage` | `directories.vehicles` | Mock `Row[]` derived from `initialBookings` |
| `ServicesPage` | `directories.services` | Hardcoded service catalog |
| `EstimatesPage` | `directories.estimates` | Derived from `initialJobs` |
| `InvoicesPage` | `directories.invoices` | Derived from `initialJobs` |
| `EmployeesPage` | `directories.employees` | Hardcoded technician list |
| `InventoryPage` | `directories.parts` | Hardcoded parts list |
| `SuppliersPage` | `directories.suppliers` | Hardcoded supplier list |
| `PurchaseOrdersPage` | `directories["purchase-orders"]` | Hardcoded PO list |
| `OffersPage` | `directories.offers` | Hardcoded offers |
| `RedemptionsPage` | `directories.redemptions` | Hardcoded redemptions |
| `ExpensesPage` | `directories.expenses` | Hardcoded expenses |

---

## 3. All Current Mock-Data Dependencies

### `frontend/src/data/index.ts`
- `Booking`: `{id, customer, phone, vehicle, plate, service, time, date?, technician, status, source}`
- `Job`: `{id, customer, vehicle, plate, service, technician, status, priority, due, amount, internalNotes?, inspectionChecks?, completionChecks?, inspectionConditions?}`
- `stages`: 10-step work-order pipeline array
- `initialBookings`: 6 hardcoded bookings (demo date `2024-10-24`)
- `initialJobs`: 6 hardcoded work orders
- `directories`: Table configs for all secondary entities (customers, vehicles, services, estimates, invoices, employees, parts, suppliers, purchase-orders, offers, redemptions, expenses)

### `frontend/src/domain/index.ts`
- `DEMO_DATE = "2024-10-24"`
- `bookingConflict(bookings, candidate, excludeId?)` — 45-min window per technician per day
- `demoPayments` — single hardcoded payment PAY-501 for INV-3021 at PKR 8,500
- `financeSummary(invoices, todayOnly?)` — excludes Draft/Voided; derives collected from `demoPayments`
- `canAdvance(status)` — blocks `Awaiting Approval`, `Waiting for Parts`, `Delivered`

---

## 4. Existing Business Rules That Must Be Preserved

### Booking Rules
1. Conflict window: 45 minutes per technician per date.
2. Statuses: `Pending → Confirmed → Checked In → In Progress → Cancelled / No-show`.
3. `Cancelled` and `No-show` bookings excluded from conflict checks.
4. Operating hours: 09:00–18:00, Mon–Sat, Asia/Karachi.

### Work Order Pipeline (10 stages)
`Booked → Checked In → Inspection → Awaiting Approval → Ready to Start → In Progress → Waiting for Parts → Quality Check → Ready for Pickup → Delivered`

Blockers:
- `Awaiting Approval` — blocked until customer approves estimate.
- `Waiting for Parts` — blocked until parts arrive.
- `Delivered` — terminal state.

### Financial Rules
1. `Draft` and `Voided` invoices excluded from revenue.
2. Revenue derived from explicit payment events, not invoice status toggles.
3. Demo totals: Invoiced PKR 75,000 | Collected PKR 8,500 | Outstanding PKR 66,500.
4. A booking is NOT a work order — separate intake record required.
5. Estimates require explicit customer approval before repair work begins.

---

## 5. Missing API Endpoints and Backend Functionality

Currently missing entirely:
- Authentication/session management (login, logout, refresh)
- PostgreSQL database
- Customers, Vehicles, Services CRUD
- Estimates + approval workflow
- Invoices + payment recording
- Employees, Scheduling, Bay allocations
- Inventory / stock movements
- Suppliers, Purchase orders + receiving
- Offers, Redemptions, Reviews, Expenses
- Reports, Activity log, Settings, Global search

---

## 6. Proposed Relational Entities

```
workshops → locations → workshop_memberships ← users
customers → customer_vehicle_ownerships ← vehicles
service_categories → services
bookings → booking_service_lines
work_orders → work_order_tasks → work_order_parts
estimates → estimate_line_items
invoices → invoice_line_items → payments → payment_allocations
parts → stock_movements
suppliers → purchase_orders → purchase_order_lines → receiving_records
employees → technician_profiles → bay_allocations
offers → offer_redemptions
expenses
audit_log
```

---

## 7. Security, Consistency, and Migration Risks

### Security Gaps
- No authentication whatsoever; hardcoded session user
- CORS accepts all origins
- No CSRF protection; no input validation
- Any caller can read/modify any record

### Consistency Risks
- In-memory state resets on server restart
- No transactions; concurrent mutations can corrupt data
- ID generation (`BK-${1054 + length}`) collides after deletes

---

## 8. Phased Implementation Plan

| Phase | Scope | Status |
|---|---|---|
| 1 | Audit | ✅ Done |
| 2 | Database design, ER diagram, migration files | ✅ Done |
| 3 | Infrastructure: pg pool, env, migrations runner, seeds | 🔄 |
| 4 | Security: auth, sessions, workshop-scoped middleware | ⏳ |
| 5 | Core ops: customers, vehicles, services, bookings, work orders | ⏳ |
| 6 | Financial + inventory: estimates, invoices, payments, parts, suppliers, POs | ⏳ |
| 7 | Remaining: team, scheduling, offers, redemptions, reviews, settings, reports | ⏳ |
| 8 | Frontend integration | ⏳ |
| 9 | Verification: tests, security boundaries, documentation | ⏳ |
