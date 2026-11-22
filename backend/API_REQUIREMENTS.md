# PitPerks Workshop Manager: integration requirements

## Current implementation and boundary

This repository originally contained an empty React/Vite frontend and **no backend,
database, authentication, API specification or FYP documentation**. The portal is
an explicitly labeled, session-only demo. `src/data.ts` is the isolated illustrative
dataset; `src/domain.ts` contains demo scheduling/transition guards and payment
events. There is no silent fallback from a failed live API to demo data.

`src/api/client.ts` provides a proposed typed request boundary with response
validation, cookie credentials, CSRF protection for mutations, optional cancellation
and idempotency keys. It is not invoked by the demo. Set `VITE_PITPERKS_API_URL` only
after the actual backend contracts are agreed and query adapters are implemented.
The variable alone deliberately does not switch the portal into a pretend live mode.

## Required conventions (confirm against the existing backend)

Suggested prefix: `/workshops/:workshopId/locations/:locationId`.
IDs are opaque; use ISO 8601 timestamps, IANA time zones, currency codes and integer
minor units for money. Include record revisions for concurrency control.
Paginated lists should return `{ items, nextCursor, total }`, with validated filters
and sort keys. Errors should include a safe code, message, field errors and request ID.
Return 401 for expired sessions, 403 for forbidden operations, 404 for inaccessible
resources, 409 for conflicts and 422 for validation failures.

All sensitive endpoints must validate the authenticated user, active membership,
permission, workshop/location ownership, current record version, permitted transition
and domain-specific preconditions. Client-supplied scope is not authorization.

## Proposed endpoint families

| Area | Required endpoints beneath the scope prefix |
| --- | --- |
| Session & authorization | `GET /session`, `GET /permissions`; identity-provider login/logout/refresh, sessions and revocation |
| Workshop | `GET/PATCH /profile`, `/business-hours`, `/holidays`, `/booking-rules`, `/tax-rules`; authorized location memberships |
| Overview | `GET /overview?date&timezone`, `/activity`, `/reports?from&to&metric` |
| Global search | `GET /search?q&cursor&types` across permitted customers, vehicles, bookings, work orders |
| Bookings | `GET/POST /bookings`, `GET/PATCH /bookings/:id`, `POST /bookings/:id/transitions`, `/availability`, `/reschedule-proposals` |
| Work orders | `GET/POST /work-orders`, `GET/PATCH /work-orders/:id`, `POST /work-orders/:id/transitions`, `/assignments`, `/tasks`, `/intake`, `/inspection`, `/completion` |
| Customers | `GET/POST /customers`, `GET/PATCH /customers/:id`, consent, notes, reminders and permitted service history |
| Vehicles | `GET/POST /vehicles`, `GET/PATCH /vehicles/:id`, ownership, mileage events with origin/timestamp, inspections and service history |
| Service catalog | `GET/POST /services`, `PATCH /services/:id`, categories, archive and duplicate |
| Estimates | `GET/POST /estimates`, immutable `/versions`, `/send`, secure approval links and traceable `/authorizations` |
| Invoices | `GET/POST /invoices`, `/issue`, `/void`, itemized print data and audit trail |
| Payments | `POST /invoices/:id/manual-payments`, permitted refunds/adjustments, receipts; gateway webhooks if actually configured |
| Team | `GET /employees`, invitations, membership role/permission changes and revoke/deactivate |
| Scheduling | `GET /availability`, `/assignments`, `/capacity`; server-validated overlaps and skills |
| Inventory | `GET/POST /parts`, `PATCH /parts/:id`, append-only `/stock-movements`, `/issue`, `/return`, `/adjust` |
| Suppliers | `GET/POST /suppliers`, `GET/PATCH /suppliers/:id` |
| Purchase orders | `GET/POST /purchase-orders`, `/submit`, `/cancel`, transactional `/receipts` with quantity and discrepancy records |
| Offers | `GET/POST /offers`, `PATCH /offers/:id`, allowed lifecycle transitions, platform approval and eligibility constraints |
| Redemptions | `GET /redemptions`, server-side `/validate`, `/reserve`, `/confirm`, `/reverse` |
| Reviews | Verified review lists, rating distribution, permitted responses and issue escalation |
| Expenses | Only if backend supports recorded operational expenses: categories, receipts, approval and payee records |
| Notifications | `GET /notifications`, `/read`, `/read-all`, preferences and actual delivery events |
| Uploads | Authorized signed-upload flow; private customer images, receipts and inspection attachments |

## Separate state machines

- Booking: requested → confirmed/rejected/proposed; confirmed → checked-in/cancelled/no-show.
- Work order: booked → checked-in → inspection → awaiting approval → ready to start →
  in progress → quality check → ready for pickup → delivered. Waiting for parts is
  a blocked branch with explicit resolution. Additional work returns to authorization.
- Estimate: draft → sent/awaiting approval → approved/partially approved/declined/expired.
  Revisions append immutable versions; retain prior approvals and approved line items.
- Invoice: draft → issued → voided. Derive paid/partial/unpaid/overdue from valid payment
  events and due dates; never from a client toggle.
- Purchase order: draft → submitted → partially received → received; cancellation
  must account for actual receipts.
- Offer: draft → pending review → active/scheduled/rejected; pause/expire only as permitted.
- Redemption: validated → reserved → confirmed/reversed, with duplicate eligibility checks.

Never treat a booking as a work order, sending as approval, completing a repair as
payment, or issuing a part as an untracked numeric edit.

## Transactions, consistency and auditing

Use durable idempotency keys and request-payload hashes for invoice creation,
payments, stock issues/receipts and redemptions. Replays must return the original
result; a reused key with a different payload must fail. Stock movements and quantity
changes belong in one database transaction with locking or version checks.
Prevent negative available stock and duplicate receipt quantities. Do not implement
these protections solely in the browser.

Audit assignments, status changes, estimate versions/authorizations, pricing,
stock movements, employee permission changes, financial events and redemptions.
Keep attribution after employee deactivation. Separate customer-visible content
from internal notes at serialization and permission layers.

## Financial demo definitions

The initial issued invoice value is **PKR 75,000** (INV-3021, INV-3022, INV-3024).
INV-3023 is a draft and excluded. PAY-501 records **PKR 8,500** collected against
INV-3021. Outstanding receivables are therefore **PKR 66,500**. These values are
derived in `financeSummary`; they are not real business performance.
No profit calculation is implemented. The revenue chart plots the same demo records
against the fixed sample week of 21–27 October 2024.

## Required backend/integration acceptance tests

These cannot be verified against this frontend-only repository:

1. Changing a workshop/resource ID cannot expose another workshop's records.
2. Employee roles cannot perform manager-only operations.
3. Expired or revoked memberships cannot mutate protected resources.
4. Unauthorized or partially authorized estimate lines cannot begin repair work.
5. Revisions preserve prior approvals.
6. Replayed stock issue/receipt and payment requests do not duplicate events.
7. Frontend failures preserve values and never show confirmed success.
8. Payment status requires a validated event or authorized manual record.
9. Offer constraints and duplicate redemption prevention are server enforced.
10. Search, reports and uploads respect resource scope and permissions.

Backend security and database migrations remain integration work, not implemented
production protections.

## Cashier sales counter

The authenticated cashier API is mounted at `/api/cashier`. Reads inherit the active workshop membership. Checkout requires the cashier and payment creation grants. Parts POS also requires counter-sale creation.

| Endpoint | Purpose |
| --- | --- |
| `GET /cashier/workspace` | Active register, employee, workshop and session totals |
| `GET /cashier/pos` | Catalog filtered by location, text, category or exact barcode |
| `POST /cashier/pos/checkout` | Atomic direct sale and full verified payment |
| `GET /cashier/invoices`, `GET /cashier/invoices/:id` | Payable queue and invoice detail |
| `POST /cashier/invoices/:id/checkout` | One or more tenders against an issued invoice |
| `GET /cashier/pending`, `POST /cashier/pending/:id/decide` | External tender verification |
| `GET /cashier/receipts`, `GET /cashier/receipts/:id` | Receipt search and reprint data |
| `GET /cashier/sessions`, `POST /cashier/sessions`, `POST /cashier/sessions/:id/close` | Register opening, closing and reconciliation |
| `GET /cashier/requests`, `POST /cashier/requests`, `POST /cashier/requests/:id/execute` | Review and complete corrections and drawer movements |
| `GET /cashier/journal` | Tenant-scoped settlement journal for Accounts and Directors |

Checkout accepts a request `key`, the open `sessionId`, `expectedBalance` and `tenders`. Reuse the same key with the same payload if a reply is interrupted. Direct checkout also accepts a `sale` with a selling `locationId`, an optional existing `customerId` and `items` with part IDs, quantities and the quoted unit prices. The server resolves and validates current prices. See the [cashier guide](../docs/verification/cashier-sales-counter.md) for permissions and supported settlement states.
