# PitPerks Management System

PitPerks is an independently developed automotive operations and dealership management platform designed for service centers, body shops, spare parts operations, and automotive dealerships.

---

### 🚀 Product Scope & Architecture Evolution

> [!IMPORTANT] Independent Product Identity & Feature Baseline
> **PitPerks is our own independent management system.** The external document *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"* is utilized strictly as a domain reference for high-value dealership features and operational workflows. Neither Gateway Motors nor Jetour is our client, product owner, deployment target, or product brand.
>
> PitPerks is evolving from an independent workshop tool into a comprehensive, multi-department **Automotive Dealership Management System (DMS)** covering:
> 1. **Vehicle Sales Management**: Lead capture CRM, test-drive scheduling, commercial vehicle inventory by VIN/Engine number, sales booking orders, milestone payments, and sales tax invoices.
> 2. **Mechanical Workshop Service**: Rapid vehicle intake (<90s), customizable periodic maintenance packages, technician bay allocation, job cards, QC inspection checklists, and gate pass dispatch.
> 3. **Body & Paint (B&P)**: Isolated collision repair workflow, 2D vehicle damage marking canvas, insurance claim tracking, surveyor approvals, paint material dispensing, and dual split billing.
> 4. **Spare Parts & Inventory**: Multi-make parts master catalog, multi-warehouse bin storage, supplier purchase orders, Goods Receipt Notes (GRN) with Weighted Average Costing (WAC).
> 5. **Accounts, Finance & Integrated Cashier**: Double-entry General Ledger, configurable Chart of Accounts, cashier shift opening/closing, multi-instrument receipting, controlled reversals, and daily cash reconciliation.
> 6. **Executive Director Dashboard**: Unified cross-department business intelligence, real-time KPI monitoring, transactional drill-downs, and exportable financial statements.
>
> **Current Implementation vs. Planned Scope**:
> - **Current Implementation (Phase 0 Complete)**: A multi-department, multi-tenant SaaS foundation featuring real JWT authentication, brute-force lockout, normalized 7-action RBAC, dynamic navigation and route guards, concurrency-safe document sequencing, PostgreSQL engine-enforced immutable audit logs, AES-256-GCM encrypted customer KYC vault, anti-self-approval workflow engine, and Platform Super Admin dealership onboarding. Comprehensive report: [`docs/verification/phase-0-verification-report.md`](docs/verification/phase-0-verification-report.md).
> - **Planned Scope (Phases 1–7)**: Double-entry General Ledger, insurance split billing, multi-store WAC inventory, and commercial vehicle allocation by VIN.

---

### 📚 Contributor Reading Order & Planning Baseline

All contributors must review the planning baseline before claiming or implementing tasks. Read the planning documents in this recommended order:

0. [`docs/verification/phase-0-verification-report.md`](docs/verification/phase-0-verification-report.md) — **Phase 0 Verification & Architecture Report**: Implemented capabilities, role permission matrix, test results, and local verification instructions.
1. [`docs/planning/pitperks-dms-requirements-matrix.md`](docs/planning/pitperks-dms-requirements-matrix.md) — **Requirements Traceability Matrix**: Complete inventory of 146 testable requirements mapped to source sections, departments, roles, acceptance conditions, and delivery phases.
2. [`docs/planning/pitperks-dms-decisions-and-risks.md`](docs/planning/pitperks-dms-decisions-and-risks.md) — **Decision Register & Risk Matrix**: Product identity decisions and architectural/policy decisions (`DEC-00` through `DEC-10`) with blocked WBS tasks and risk mitigations.
3. [`docs/planning/pitperks-dms-implementation-plan.md`](docs/planning/pitperks-dms-implementation-plan.md) — **Phased Implementation Plan**: 8-phase PitPerks development roadmap (Phases 0–7) defining cross-departmental contracts, sequence diagrams, state machines, and effort assumptions.
   - ⚡ **Phase 0 Active Plan & Checklist**: [`docs/planning/pitperks-phase-0-implementation-plan.md`](docs/planning/pitperks-phase-0-implementation-plan.md) — Detailed implementation checklists, technical schemas, and PR phasing for Phase 0 (Foundation, RBAC, Document Vault & Audit).
4. [`docs/planning/pitperks-dms-wbs.md`](docs/planning/pitperks-dms-wbs.md) — **Work Breakdown Structure (WBS)**: Assignable PitPerks work packages across Areas A through K with atomic task checklists, database schemas, API contracts, and verification commands.
5. [`docs/planning/pitperks-dms-acceptance-checklist.md`](docs/planning/pitperks-dms-acceptance-checklist.md) — **Release Acceptance Checklist**: Step-by-step verification procedures and synthetic test fixtures for all 8 end-to-end operational scenarios.

- **Product Blueprint & HCI Review**: [`docs/product/pitperks-product-design-review.md`](docs/product/pitperks-product-design-review.md)
- **Launch Readiness & Backlog Roadmap**: [Issue #25](https://github.com/aim1sh/workshop-management-portal/issues/25)

---

## 🛠️ Tech Stack & Architecture

- **Frontend Client (`frontend/`)**:
  - **Framework**: React 19 + TypeScript 5.7
  - **Bundler & Dev Server**: Vite 8
  - **Styling**: Tailwind CSS v4 (using `@tailwindcss/vite`)
  - **Routing & Icons**: React Router DOM v7, Lucide React
  - **Testing**: `tsx` test runner for domain tests, Playwright for E2E testing
- **Backend API (`backend/`)**:
  - **Runtime & Server**: Node.js v20+ / v24+ (ESM), Express 5
  - **Database Client**: `pg` (node-postgres connection pool)
  - **Security & Auth**: Helmet, CORS, Cookie-Parser, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `zod` validation
  - **Development Tooling**: Nodemon for automatic server reloads
- **Database (`PostgreSQL`)**:
  - PostgreSQL 14+ with custom sequential migration runner (`backend/src/db/migrate.js`)
  - Deterministic, idempotent development seed script (`backend/src/db/seeds/development/seed.js`)
- **Workspace Monorepo**:
  - Root package orchestrates tasks across `frontend` and `backend` using `pnpm` workspaces (or `npm`) and `concurrently`.

---

## 📁 Repository Map

```text
Workshop Management Portal/
├── .github/
│   └── pull_request_template.md    # GitHub pull request checklist and template
├── frontend/                       # React 19 + TypeScript + Vite web application
│   ├── public/                     # Static icons and assets
│   ├── src/
│   │   ├── api/                    # API client layer (client.ts) connecting to backend
│   │   ├── components/             # Reusable UI elements (modals, badges, navigation)
│   │   ├── data/                   # Default fixtures and type definitions
│   │   ├── domain/                 # Business logic, time conflict guards & calculations
│   │   ├── pages/                  # Modular portal page views (Overview, Bookings, etc.)
│   │   ├── App.tsx                 # Core application router and state holder
│   │   ├── main.tsx                # Client entrypoint mounting #root
│   │   └── index.css               # Global styles and Tailwind CSS v4 import
│   ├── tests/                      # Domain logic tests (domain.test.ts) & Playwright spec
│   ├── .env.example                # Frontend environment variable template
│   ├── package.json                # Frontend scripts and dependencies
│   ├── tsconfig.json               # TypeScript configuration
│   └── vite.config.ts              # Vite configuration with React and Tailwind plugins
├── backend/                        # Express 5 + PostgreSQL backend REST API
│   ├── src/
│   │   ├── config/                 # Environment variables and app configuration
│   │   ├── db/
│   │   │   ├── migrations/         # Sequential SQL migrations (001 to 008)
│   │   │   ├── seeds/              # Development seed script (seed.js)
│   │   │   └── migrate.js          # Lightweight migration runner
│   │   ├── middleware/             # Auth, error handling, validation, audit logs
│   │   ├── modules/                # Modular API endpoints (auth, bookings, work orders, etc.)
│   │   ├── shared/                 # Database pool connection and custom error definitions
│   │   ├── server.js               # Express application entrypoint
│   │   └── data/                   # Fallback initial data (initialData.json)
│   ├── test/                       # Backend integration tests (api.test.js)
│   ├── .env.example                # Backend environment variable template
│   ├── nodemon.json                # Nodemon reload settings
│   ├── package.json                # Backend scripts and dependencies
│   └── API_REQUIREMENTS.md         # Detailed endpoint and data contract specification
├── docs/
│   ├── backend-audit.md            # Audit notes on architecture and data contracts
│   └── product/
│       └── pitperks-product-design-review.md # Product blueprint, HCI review, wireframes & backlog
├── CONTRIBUTING.md                 # Team workflow, branching rules, and PR guide
├── .gitignore                      # Git exclusion rules for dependencies, env, and build artifacts
├── .env.example                    # Root pointer to frontend and backend env configurations
├── package.json                    # Monorepo root script runner
├── pnpm-lock.yaml                  # pnpm lockfile
└── pnpm-workspace.yaml             # Workspace definition for frontend and backend
```

---

## 📋 Prerequisites

Ensure the following tools are installed on your local machine before starting:

- **Node.js**: v20.x or v24.x (verified with Node v24.15)
- **Package Manager**: `pnpm` (v10+ or v11+) or `npm` (v10+ or v11+)
- **PostgreSQL**: PostgreSQL 14+ installed and running locally on port `5432`

---

## 🚀 Step-by-Step Setup Guide

Follow these steps from a fresh clone:

### Step 1: Install Dependencies

From the **project root directory** in your primary terminal:
```bash
# Using pnpm (recommended):
pnpm install

# Or using npm:
npm install
cd backend && npm install && cd ..
```

### Step 2: Configure Environment Variables

1. **Backend Environment**:
   ```bash
   cp backend/.env.example backend/.env
   ```
   Open `backend/.env` in your editor and configure your local PostgreSQL credentials:
   ```ini
   DATABASE_URL=postgresql://<YOUR_PG_USER>:<YOUR_PG_PASSWORD>@localhost:5432/pitperks_dev
   MIGRATION_DATABASE_URL=postgresql://<YOUR_PG_USER>:<YOUR_PG_PASSWORD>@localhost:5432/pitperks_dev
   PORT=5001
   FRONTEND_URL=http://localhost:8443
   ```
   *(Generate random strings for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COOKIE_SECRET` as shown in `.env.example`)*

2. **Frontend Environment**:
   ```bash
   cp frontend/.env.example frontend/.env
   ```
   The default backend URL is set to `http://localhost:5001/api`.

### Step 3: Set Up the Local PostgreSQL Database

1. **Create the database** (if it doesn't already exist):
   ```bash
   # From your terminal:
   createdb pitperks_dev
   # Or using psql:
   # psql -U postgres -c "CREATE DATABASE pitperks_dev;"
   ```

2. **Run database migrations**:
   Run the migration runner to apply all numbered migrations through `022`:
   ```bash
   cd backend
   npm run migrate
   ```
   Verify migration status:
   ```bash
   npm run migrate:status
   ```

3. **Seed demo data**:
   Insert the deterministic demo records (workshops, technicians, customers, inventory, bookings):
   ```bash
   npm run seed
   cd ..
   ```

#### 🔑 Safe Demo Login Credentials (from Seed)
| Role | Email | Password |
|---|---|---|
| Workshop Owner | `hassan@autocare.example` | `DemoPassword123!` |
| Technician | `ali@autocare.example` | `DemoPassword123!` |
| Technician | `usman@autocare.example` | `DemoPassword123!` |
| Technician | `hassan.ali@autocare.example` | `DemoPassword123!` |

---

## 💻 Running the Application

### Option A: Run Full Stack Simultaneously (Recommended)
From the **project root directory**:
```bash
npm run dev
# or
pnpm dev
```
This runs both the backend and frontend concurrently with color-coded terminal logs.

### Option B: Run in Separate Terminals

- **Terminal 1 — Backend API Server**:
  ```bash
  cd backend
  npm run dev
  ```
  Runs the Express server on `http://localhost:5001` with Nodemon watching for file changes.

- **Terminal 2 — Frontend Portal**:
  ```bash
  cd frontend
  npm run dev
  ```
  Runs the Vite development server on `http://localhost:8443` (or the configured Vite port).

---

## 🌐 Local URLs and Ports

| Service | Local URL | Description |
|---|---|---|
| **Frontend Portal** | `http://localhost:8443` | Main React UI dashboard |
| **Backend API** | `http://localhost:5001` | Root API service information |
| **Backend Health Check** | `http://localhost:5001/api/health` | Health and PostgreSQL connection check |
| **Backend Session** | `http://localhost:5001/api/session` | Current authenticated session & workshop info |

### How Frontend Reaches Backend
- The frontend configures its API connection through `frontend/src/api/client.ts`.
- `BACKEND_API_URL` defaults to `http://localhost:5001/api` (overridable via `VITE_BACKEND_API_URL` in `frontend/.env`).
- Backend CORS explicitly allows `http://localhost:8443`, `http://localhost:5173`, and the value of `FRONTEND_URL`.
- *Note for developers:* As detailed in `docs/backend-audit.md`, current dashboard views in `frontend/src/App.tsx` use in-memory demo state with preloaded fixtures. Integration tasks will connect UI pages to the backend endpoints using `fetchBackendApi()` from `frontend/src/api/client.ts`.

---

## Cashier sales counter

**Independent contributor QA and requirements mapping are pending.**

See the [Cashier sales counter guide](docs/verification/cashier-sales-counter.md) for setup, demo roles, checkout, closing and verification.

---

## 🧪 Testing and Verification

Run the following checks to verify your installation:

1. **Frontend Domain Tests**:
   ```bash
   # From root:
   npm test
   # Or from frontend folder:
   cd frontend && npm test
   ```
   Runs 4 unit tests covering technician booking conflict logic, work order progression guards, and invoice calculation summaries.

2. **Frontend Type Check & Build**:
   ```bash
   # From root:
   npm run build
   # Or from frontend folder:
   cd frontend && npm run build
   ```
   Compiles TypeScript and verifies Vite asset bundling into `frontend/dist/`.

3. **Backend Integration Tests**:
   ```bash
   # 1. Start the backend server in one terminal:
   cd backend && npm run dev

   # 2. In another terminal, run integration tests:
   cd backend && npm test
   # Or from root:
   npm run test:backend
   ```
   Runs integration tests verifying database health, authentication sessions, PostgreSQL metric queries, conflict rejection (422), inventory movements, and work order state transitions.

---

## ⚙️ Setup Steps Requiring Project Owner Input

If you encounter any of the following, contact the project owner:
1. **Production / Staging PostgreSQL credentials**: Local development runs on a local `pitperks_dev` database; staging connection strings are managed by the project owner.
2. **Third-party integrations**: External SMS gateways, WhatsApp APIs, or payment processors (e.g. Stripe webhook secrets) will be assigned when corresponding task issues are created.
3. **Task Assignment**: Refer to `CONTRIBUTING.md` before starting work. Always work from an assigned GitHub issue on a dedicated branch.
