# Contributing to PitPerks Workshop Manager

Thank you for contributing! To keep the codebase stable and coordinate across the frontend and backend smoothly, all teammates follow the workflow described below.

---

## 1. Project Roles & Workflow

- **Project Lead (`@aim1sh`)**: Defines requirements, creates and assigns GitHub issues, conducts code reviews, resolves business policy decisions, and performs all merges into `main`.
- **Contributors**:
  1. Pick up only issues explicitly assigned to you by the project lead.
  2. Consult the design specifications in [`docs/product/pitperks-product-design-review.md`](docs/product/pitperks-product-design-review.md) before writing frontend UI code.
  3. Branch off the latest `main`.
  4. Keep pull requests focused on the assigned task.
  5. Ensure all checks pass and document test evidence in your PR.

---

## 2. Product Designs, Wireframes & Component Specs

All approved product designs, screen specifications, and design system components are documented in:
👉 **[`docs/product/pitperks-product-design-review.md`](docs/product/pitperks-product-design-review.md)**

When implementing or modifying any user interface, refer to the following sections:
- **Section 2**: Page-by-page operational reviews (covering all 23 application routes).
- **Section 4**: Shared design system components (`SearchableCombobox`, `LifecycleActionHeader`, `AccessibleDataTable`, `OptimisticSyncIndicator`, `PaymentCollectionDrawer`).
- **Section 5**: Annotated wireframes (Unified Work Order Hub, 60-Second Walk-In Intake Drawer, Mobile Technician Bay View).
- **Section 6**: Prioritized opportunity backlog with provisional effort estimates.

---

## 3. Branching and Development Flow

1. **Sync with `main` before starting:**
   ```bash
   git checkout main
   git pull origin main
   ```

2. **Create a task branch:**
   Use clear branch naming:
   - `feature/<issue-number>-<short-description>` (e.g., `feature/12-booking-cancellation`)
   - `fix/<issue-number>-<short-description>` (e.g., `fix/45-tax-calculation-rounding`)
   - `chore/<issue-number>-<short-description>` (e.g., `chore/78-update-deps`)

   ```bash
   git checkout -b feature/12-booking-cancellation
   ```

3. **Install dependencies & build locally:**
   ```bash
   # From root:
   pnpm install # or npm install
   npm run build
   npm test
   ```

---

## 4. Cross-Stack Coordination (Frontend & Backend)

When a task spans both the frontend and backend, follow these coordination rules:

1. **Agree on the API contract first:**
   - Define the endpoint path, HTTP method, query/body schema, and status codes before implementation.
   - Reference `backend/API_REQUIREMENTS.md` and existing route conventions in `backend/src/modules/`.
2. **Dependent PRs & Merge Order:**
   - If changes require separate PRs (e.g., backend API first, then frontend UI), explicitly declare the dependency in both PR descriptions.
   - **Database migrations and backend endpoints must be merged and deployed before frontend changes that depend on them.**
   - Include the merge order in the PR summary (e.g., `"Merge backend PR #14 first, then this frontend PR #15"`).
3. **Backward Compatibility:**
   - Avoid breaking changes to existing endpoints that frontend mock fixtures or active pages rely on.

---

## 5. Testing Requirements

Before opening a pull request:
- **Frontend changes**: Run `npm test` (domain tests) and `npm run build` (type check & bundling).
- **Backend changes**: Ensure PostgreSQL is running, then run `cd backend && npm test`. If introducing new endpoints or business rules, add corresponding integration tests in `backend/test/`.
- **Manual verification**: Verify the user flow in the browser at `http://localhost:8443`.
- **Accessibility check**: Test key navigation (`Tab`, `Shift+Tab`, `Enter`, `Escape`) to ensure interactive elements receive visible focus.

---

## 6. Opening a Pull Request

1. **Link the assigned issue:** Include `Closes #<issue-number>` or `Fixes #<issue-number>` in your PR description.
2. **Fill out the Pull Request Template:**
   - Summarize what was changed and why.
   - For any PR changing a user-facing screen or workflow, provide:
     - **Before & After Evidence**: Screenshots or short screen recordings across desktop (1280px+) and mobile (375px) viewports.
     - **Accessibility Evidence**: Confirmation of keyboard focus order, ARIA attributes, and 44px+ touch targets.
     - **Current Behavior vs. Proposed Design**: Clearly label what the screen did before and which pattern from [`docs/product/pitperks-product-design-review.md`](docs/product/pitperks-product-design-review.md) was implemented.
     - **Owner Decisions Requested**: Explicitly flag any unresolved business policy questions for the project lead (`@aim1sh`).
   - Highlight any **new environment variables, database migrations, or API changes**.
   - Note that effort estimates and timing targets in the backlog are provisional.
3. **Code Review:** The project lead will review your PR, request changes if needed, and merge it into `main`. Do not merge your own PRs.

