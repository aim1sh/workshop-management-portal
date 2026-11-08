# PitPerks Workshop Management Portal

A full-stack garage and auto workshop operations platform built with React 19, Express 5, and PostgreSQL. PitPerks streamlines booking intake, technician dispatch, work order progression, inventory movements, customer and vehicle records, estimates, invoices, and garage business analytics.

[![CI](https://github.com/aim1sh/workshop-management-portal/actions/workflows/ci.yml/badge.svg)](https://github.com/aim1sh/workshop-management-portal/actions/workflows/ci.yml)
[![Launch Tracker](https://img.shields.io/badge/Launch%20Tracker-Issue%20%2325-0075ca)](https://github.com/aim1sh/workshop-management-portal/issues/25)

---

## 🛠️ Tech Stack & Architecture

- **Frontend (`frontend/`)**:
  - **Framework**: React 19 + TypeScript 5.7
  - **Bundler & Dev Server**: Vite 8
  - **Styling**: Tailwind CSS v4 (via `@tailwindcss/vite`)
  - **Navigation & Icons**: React Router DOM v7, Lucide React
  - **Testing**: `tsx` test runner for domain tests, Playwright for E2E
- **Backend API (`backend/`)**:
  - **Runtime & Server**: Node.js v20+ / v24+ (native ESM), Express 5
  - **Database Client**: `pg` (node-postgres connection pooling & transactions)
  - **Security & Validation**: Helmet, CORS, Cookie-Parser, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `zod` schema validation
  - **Live Reload**: Nodemon
- **Database (`PostgreSQL`)**:
  - PostgreSQL 14+ with sequential SQL migration runner (`backend/src/db/migrate.js`)
  - Deterministic development seed script (`backend/src/db/seeds/development/seed.js`)
- **Monorepo / Workspace**:
  - `pnpm` workspaces (or `npm`) orchestrating `frontend` and `backend` packages via root [`package.json`](package.json).
- **CI / CD**:
  - Automated GitHub Actions workflow ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) testing frontend and backend on every push and pull request.

---

## 📁 Repository Structure

```text
workshop-management-portal/
├── .github/
│   ├── workflows/ci.yml            # Automated CI pipeline (lint, build, test)
│   ├── ISSUE_TEMPLATE/task.md      # Standardized task issue template
│   └── pull_request_template.md    # Pull request checklist & change callouts
├── frontend/                       # React 19 + TypeScript + Vite web client
│   ├── public/                     # Static assets and favicons
│   ├── src/
│   │   ├── api/                    # API client layer (client.ts) connecting to backend
│   │   ├── components/             # Reusable UI elements (Modals, Badges, Navigation)
│   │   ├── data/                   # Default domain fixtures and TypeScript types
│   │   ├── domain/                 # Business logic, time conflict guards & calculations
│   │   ├── pages/                  # Modular portal page views (Overview, Bookings, etc.)
│   │   ├── App.tsx                 # Core application router and state holder
│   │   ├── main.tsx                # Client entrypoint mounting #root
│   │   └── index.css               # Global styles and Tailwind CSS v4 tokens
│   ├── tests/                      # Automated domain tests & Playwright specs
│   ├── .env.example                # Frontend environment template
│   ├── package.json                # Frontend dependencies and scripts
│   ├── tsconfig.json               # TypeScript configuration
│   └── vite.config.ts              # Vite configuration
├── backend/                        # Express 5 + PostgreSQL REST API
│   ├── src/
│   │   ├── config/                 # Environment variables and app configuration
│   │   ├── db/
│   │   │   ├── migrations/         # Sequential SQL migrations (001 to 008)
│   │   │   ├── seeds/              # Deterministic development seed script
│   │   │   └── migrate.js          # Migration runner (up, status, reset)
│   │   ├── middleware/             # Auth, error handling, validation, audit logging
│   │   ├── modules/                # Modular REST route handlers (auth, bookings, etc.)
│   │   ├── shared/                 # Database pool connection and custom error definitions
│   │   └── server.js               # Express application entrypoint
│   ├── test/                       # Backend integration tests (api.test.js)
│   ├── .env.example                # Backend environment template
│   ├── nodemon.json                # Nodemon watcher configuration
│   ├── package.json                # Backend dependencies and scripts
│   └── API_REQUIREMENTS.md         # Detailed endpoint and data contract specification
├── docs/
│   └── backend-audit.md            # Architecture audit notes and data contracts
├── CONTRIBUTING.md                 # Teammate branching, testing, and PR guidelines
├── .gitignore                      # Git exclusion rules
├── .env.example                    # Monorepo environment configuration pointer
├── package.json                    # Root script orchestrator
├── pnpm-lock.yaml                  # Workspace lockfile
└── pnpm-workspace.yaml             # pnpm workspace configuration
```

---

## 📋 Prerequisites

Install the following tools before setting up the project locally:

- **Node.js**: v20.x or v24.x (verified on Node v24.15)
- **Package Manager**: `pnpm` v11+ (recommended) or `npm` v11+
- **PostgreSQL**: PostgreSQL 14+ running locally on port `5432`

---

## 🚀 Step-by-Step Setup Guide

Follow these steps from a fresh clone:

### Step 1: Install Dependencies

From the **project root directory**:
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
   Open `backend/.env` and configure your local PostgreSQL credentials:
   ```ini
   DATABASE_URL=postgresql://<YOUR_PG_USER>:<YOUR_PG_PASSWORD>@localhost:5432/pitperks_dev
   MIGRATION_DATABASE_URL=postgresql://<YOUR_PG_USER>:<YOUR_PG_PASSWORD>@localhost:5432/pitperks_dev
   PORT=5001
   FRONTEND_URL=http://localhost:8443
   ```
   *(Generate random strings for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COOKIE_SECRET` as described in `.env.example`)*

2. **Frontend Environment**:
   ```bash
   cp frontend/.env.example frontend/.env
   ```
   Default backend URL is set to `http://localhost:5001/api`.

### Step 3: Set Up the Local PostgreSQL Database

1. **Create the database** (if not already existing):
   ```bash
   createdb pitperks_dev
   # Or via psql:
   # psql -U postgres -c "CREATE DATABASE pitperks_dev;"
   ```

2. **Run database migrations**:
   Apply sequential migrations `001` through `008`:
   ```bash
   cd backend
   npm run migrate
   ```
   Verify migration status:
   ```bash
   npm run migrate:status
   ```

3. **Seed development records**:
   Populate deterministic demo records (workshops, technicians, customers, inventory, bookings):
   ```bash
   npm run seed
   cd ..
   ```

#### 🔑 Safe Demo Login Credentials (from Seed)
| Role | Email | Password |
|---|---|---|
| Workshop Owner | `hassan@autocare.example` | `DemoPassword123!` |
| Lead Technician | `ali@autocare.example` | `DemoPassword123!` |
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
Starts both backend (port 5001) and frontend (port 8443) concurrently with color-coded terminal output.

### Option B: Run in Separate Terminals

- **Terminal 1 — Backend API**:
  ```bash
  cd backend
  npm run dev
  ```
  Runs on `http://localhost:5001` with Nodemon watching for changes.

- **Terminal 2 — Frontend Portal**:
  ```bash
  cd frontend
  npm run dev
  ```
  Runs on `http://localhost:8443` via Vite.

---

## 🌐 Local URLs and Ports

| Service | Local URL | Description |
|---|---|---|
| **Frontend Portal** | `http://localhost:8443` | React web application |
| **Backend API Root** | `http://localhost:5001` | Service status and version |
| **Health Check** | `http://localhost:5001/api/health` | Health & PostgreSQL connection check |
| **Session Endpoint** | `http://localhost:5001/api/session` | Authenticated user & workshop session |

### How Frontend Reaches Backend
- The frontend API client in [`frontend/src/api/client.ts`](frontend/src/api/client.ts) communicates with `VITE_BACKEND_API_URL` (default: `http://localhost:5001/api`).
- Backend CORS explicitly allows `http://localhost:8443`, `http://localhost:5173`, and the configured `FRONTEND_URL`.

---

## 📊 Current Data Persistence Status (Live vs. Mock)

As detailed in the Engineering Audit, the codebase is in transition from a Figma/mock prototype to a fully integrated full-stack application:

| Feature / Workflow | Persistence Status | Underlying Mechanism | Tracking Issue |
|---|---|---|---|
| **Booking Creation** | 🟢 **Live PostgreSQL** | Inserts to `bookings` table via `POST /api/bookings` with 45-min conflict validation | [`#5`](https://github.com/aim1sh/workshop-management-portal/issues/5) |
| **Overview Metrics** | 🟢 **Live PostgreSQL** | Queries live aggregates from database via `GET /api/overview` | Active |
| **Initial Bookings / Jobs Load** | 🟢 **Live PostgreSQL** | Fetches active bookings and work orders on mount via `GET /api/bookings` | Active |
| **Booking Accept / Decline / Cancel** | 🟡 *In-Memory Only* | Modifies local React state in `BookingsPage.tsx`; does not call `PATCH /api/bookings/:id` | [`#6`](https://github.com/aim1sh/workshop-management-portal/issues/6) |
| **Work Order State Progression** | 🟡 *In-Memory Only* | Transition buttons mutate local state; bypasses `POST /api/work-orders/:id/transitions` | [`#8`](https://github.com/aim1sh/workshop-management-portal/issues/8) |
| **Customer & Vehicle Directories** | 🟡 *In-Memory Only* | Mutates in-memory `directories` state; does not call `POST /api/customers` | [`#9`](https://github.com/aim1sh/workshop-management-portal/issues/9) |
| **Estimates & Invoices / Payments** | 🟡 *In-Memory Only* | Invoices and payments render from fixtures; bypasses `payments` ledger table | [`#10`](https://github.com/aim1sh/workshop-management-portal/issues/10) |
| **Inventory & Stock Adjustments** | 🟡 *In-Memory Only* | Parts list renders from fixtures; stock movements not persisted to backend | [`#11`](https://github.com/aim1sh/workshop-management-portal/issues/11) |
| **Suppliers & Purchase Orders** | 🟡 *In-Memory Only* | Rendered from fixtures; bypasses `/api/suppliers` | [`#12`](https://github.com/aim1sh/workshop-management-portal/issues/12) |
| **Workshop Settings** | 🟡 *Session Drafts* | Retained in React session state; alerts that persistence is not connected | [`#14`](https://github.com/aim1sh/workshop-management-portal/issues/14) |
| **Offers, Redemptions & Expenses** | 🟡 *In-Memory Only* | Rendered from fixtures; bypasses growth routes | [`#13`](https://github.com/aim1sh/workshop-management-portal/issues/13) |

---

## 🎯 Launch Readiness & Roadmap Tracker

The engineering backlog and phased rollout plan are actively tracked in GitHub Issues:

👉 **[Master Launch Readiness Tracker (#25)](https://github.com/aim1sh/workshop-management-portal/issues/25)**

### Milestones Overview
1. **Phase 1: Shared Staging Demo** — Enforce server auth ([`#1`](https://github.com/aim1sh/workshop-management-portal/issues/1)), build `/login` UI ([`#2`](https://github.com/aim1sh/workshop-management-portal/issues/2)), fix October 2024 calendar lock ([`#5`](https://github.com/aim1sh/workshop-management-portal/issues/5)), reconcile work order IDs ([`#7`](https://github.com/aim1sh/workshop-management-portal/issues/7)), wire work order transitions ([`#8`](https://github.com/aim1sh/workshop-management-portal/issues/8)), and deploy to staging ([`#21`](https://github.com/aim1sh/workshop-management-portal/issues/21)).
2. **Phase 2: Limited Beta Pilot** — Persist customer/vehicle directories ([`#9`](https://github.com/aim1sh/workshop-management-portal/issues/9)), invoices/payments ([`#10`](https://github.com/aim1sh/workshop-management-portal/issues/10)), inventory ([`#11`](https://github.com/aim1sh/workshop-management-portal/issues/11)), settings ([`#14`](https://github.com/aim1sh/workshop-management-portal/issues/14)), mobile accessibility ([`#17`](https://github.com/aim1sh/workshop-management-portal/issues/17)), and isolated test DB ([`#18`](https://github.com/aim1sh/workshop-management-portal/issues/18)).
3. **Phase 3: Public Commercial Launch** — Multi-tenant isolation ([`#3`](https://github.com/aim1sh/workshop-management-portal/issues/3)), error response sanitization ([`#4`](https://github.com/aim1sh/workshop-management-portal/issues/4)), E2E tests ([`#19`](https://github.com/aim1sh/workshop-management-portal/issues/19)), migration recovery runbooks ([`#20`](https://github.com/aim1sh/workshop-management-portal/issues/20)), and external integrations ([`#24`](https://github.com/aim1sh/workshop-management-portal/issues/24)).

---

## ☁️ Staging & Deployment Plan

### Target Staging Architecture
- **Frontend Client**: Static assets compiled to `frontend/dist/` and hosted on **Cloudflare Pages** or **Vercel** with edge CDN caching and automatic preview branches.
- **Backend API**: Node.js container or web service hosted on **Railway** or **Render** running `node src/server.js`.
- **Database**: Managed PostgreSQL 16 on **Neon** or **Supabase** with automated SSL connections and daily point-in-time recovery.

### Staging Environment Configuration
- **Backend Service**:
  ```ini
  NODE_ENV=production
  PORT=5001
  FRONTEND_URL=https://staging-portal.yourdomain.com
  DATABASE_URL=postgresql://<user>:<password>@<neon-host>:5432/pitperks_staging?sslmode=require
  MIGRATION_DATABASE_URL=postgresql://<user>:<password>@<neon-host>:5432/pitperks_staging?sslmode=require
  JWT_ACCESS_SECRET=<generated-64-byte-hex>
  JWT_REFRESH_SECRET=<generated-64-byte-hex>
  COOKIE_SECRET=<generated-64-byte-hex>
  ```
- **Frontend Service**:
  ```ini
  VITE_BACKEND_API_URL=https://staging-api.yourdomain.com/api
  ```
- **Release Phase**:
  Before the backend starts, run:
  ```bash
  node src/db/migrate.js up
  ```

---

## 🧪 Testing and Verification Checks

Run the following checks before opening pull requests:

1. **Frontend Domain Tests**:
   ```bash
   npm test
   # Or inside frontend:
   cd frontend && npm test
   ```
   Runs 4 unit tests verifying technician scheduling conflict checks, work order progression guards, and invoice finance calculations.

2. **Frontend Production Build**:
   ```bash
   npm run build
   # Or inside frontend:
   cd frontend && npm run build
   ```
   Compiles TypeScript and verifies Vite asset bundling.

3. **Backend Integration Tests**:
   ```bash
   # Ensure backend server is running:
   cd backend && npm run dev

   # In another terminal:
   npm run test:backend
   # Or inside backend:
   cd backend && npm test
   ```
   Runs 8 integration tests against PostgreSQL verifying health checks, live metrics, conflict prevention, audit logs, inventory guards, and work order transitions.

---

## ⚙️ Setup Steps Requiring Project Owner Input

Contact the project owner before proceeding with:
1. **Production / Staging Database Credentials**: Managed PostgreSQL instances are provisioned by the project owner.
2. **Third-Party Service Credentials**: API keys for external SMS (Twilio), WhatsApp, or payment gateways (Stripe/EasyPaisa) are managed centrally.
3. **Task Assignment**: Consult [`CONTRIBUTING.md`](CONTRIBUTING.md) and pick up only assigned issues from the [GitHub Backlog](https://github.com/aim1sh/workshop-management-portal/issues).
