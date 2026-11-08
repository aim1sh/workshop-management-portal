# Contributing to PitPerks Workshop Manager

Thank you for contributing! To maintain system stability, keep the codebase clean, and coordinate smoothly between frontend and backend work, all contributors follow the team workflow outlined below.

---

## 1. Project Governance & Roles

- **Project Lead**: Defines and assigns issues, coordinates architectural decisions, reviews all pull requests, and holds exclusive merge authority for the `main` branch.
- **Contributors**:
  1. Work strictly on issues that have been assigned to you by the project lead.
  2. Create a dedicated task branch off the latest `main`.
  3. Ensure all local automated tests and build checks pass.
  4. Submit a Pull Request using the repository template and link the assigned issue.
  5. Address review feedback promptly. Do not merge your own pull requests.

---

## 2. Branching & Development Workflow

### Step 1: Sync with Latest `main`
Always pull the latest changes before branching:
```bash
git checkout main
git pull origin main
```

### Step 2: Create a Focused Task Branch
Name your branch according to the task type and issue number:
- `feature/<issue-number>-<short-description>` (e.g., `feature/2-frontend-login-ui`)
- `fix/<issue-number>-<short-description>` (e.g., `fix/5-dynamic-calendar-dates`)
- `chore/<issue-number>-<short-description>` (e.g., `chore/18-isolated-test-database`)

```bash
git checkout -b feature/2-frontend-login-ui
```

### Step 3: Run Local Checks Frequently
Before staging files, verify that your changes do not break existing functionality:
```bash
# Frontend domain tests (must pass):
npm test

# Frontend TypeScript compile and Vite bundle (must succeed without errors):
npm run build

# Backend PostgreSQL integration tests (if touching backend):
npm run test:backend
```

---

## 3. Cross-Stack Coordination (Frontend & Backend)

Many tasks in PitPerks span both the React client and the Express/PostgreSQL API. When working on full-stack features, follow these coordination rules:

### A. Agree on the API Contract First
Before writing frontend hooks or backend routes, contributors must agree on:
1. **Endpoint Path & Method**: (e.g., `POST /api/work-orders/:id/transitions`)
2. **Request Headers**: (e.g., `Content-Type: application/json`, `Authorization: Bearer <token>`, `Idempotency-Key`)
3. **Request Body Schema**: Field names, data types, and required vs. optional properties. Refer to [`backend/API_REQUIREMENTS.md`](backend/API_REQUIREMENTS.md).
4. **Response Payloads & HTTP Status Codes**:
   - `200 OK` / `201 Created` for successful operations.
   - `400 Bad Request` / `422 Unprocessable Entity` with `{ code, message, fields }` for validation or business rule errors.
   - `401 Unauthorized` for missing/invalid auth tokens.
   - `403 Forbidden` for permission or tenant boundary violations.
   - `404 Not Found` for missing resources.

### B. Flagging Dependent PRs & Required Merge Order
If a feature requires separate frontend and backend pull requests:
- Explicitly declare the dependency at the top of both PR descriptions.
- **Database migrations and backend endpoints must be reviewed, merged, and deployed before frontend PRs that consume them.**
- Example callout in PR description:
  > ⚠️ **Merge Order**: Depends on backend PR #14. Do NOT merge this frontend PR until PR #14 is merged and migrations are applied on staging.

### C. Backward Compatibility
Do not break existing endpoints or mock fixture schemas that other active pages depend on. If an endpoint payload must change, support the legacy fields temporarily or coordinate with the author of the dependent frontend view.

---

## 4. What to Report in Your Pull Request

Every pull request must use the standard template ([`.github/pull_request_template.md`](.github/pull_request_template.md)) and document the following details:

1. **Linked Issue**: Include `Closes #<issue-number>` or `Fixes #<issue-number>` so the issue closes automatically upon merge.
2. **UI Changes (Mandatory for Frontend PRs)**:
   - Attach **before & after screenshots** or a screen recording demonstrating desktop and mobile responsive layouts.
   - Verify that font sizes remain readable (≥12px) and touch targets are easy to tap.
3. **API Changes**:
   - List added or modified endpoints with sample request/response JSON.
4. **Database Changes**:
   - Note new migrations in `backend/src/db/migrations/` (e.g., `009_*.sql`).
   - Confirm migrations apply cleanly with `npm run migrate` and seed scripts remain idempotent.
5. **Environment Variable Changes**:
   - Any new variable must be added with a safe placeholder in `backend/.env.example` or `frontend/.env.example`.
   - **Never commit real credentials or `.env` files.**
6. **Testing Evidence**:
   - Detail the automated checks run (`npm test`, `npm run build`, `npm run test:backend`) and outline manual test steps to reproduce your verification.

---

## 5. Code Review & Merging

1. Once your PR is open, the project lead will review your code.
2. Automated GitHub Actions CI must pass with a green checkmark (`✓ Lint, Test & Build`).
3. Make requested revisions on your branch and push them; the PR updates automatically.
4. Once approved, the project lead will merge the PR into `main`.
