# Contributing to PitPerks

Thank you for contributing! PitPerks is an independently developed automotive operations and dealership management system. We use the external reference document *"Gateway Motors Faisalabad | Jetour Dealership — Dealer Management System Initial Software Requirements & Scope of Work"* as a feature reference to inspire high-value capabilities. Neither Gateway Motors nor Jetour is our client, product owner, deployment target, or product brand.

Contributors implement approved PitPerks requirements and follow the PitPerks decision register. Treat source-document brand names, models, and locations as illustrative reference context.

To keep the codebase stable and coordinate across frontend and backend streams effectively as we build out PitPerks, all contributors must follow this workflow.

---

## 1. Project Governance & Roles

- **Project Lead / Owner (`@aim1sh`)**:
  - Exclusively defines development priorities, approves requirements, and assigns tasks.
  - Reviews and signs off on PitPerks architectural and policy decisions (`DEC-00` through `DEC-10`).
  - Performs code review and merges all Pull Requests into `main`.
- **Contributors**:
  - Work strictly from assigned GitHub issues. **Contributors do not assign themselves issues or decide requirements independently.**
  - Read the relevant planning documents before writing any code.
  - Proactively flag any unresolved policy or architecture decisions blocking their work.
  - Coordinate schema migrations and API contracts before writing dependent frontend code.
  - Keep PRs scoped to manageable work packages and provide verifiable test proof.

---

## 2. Pre-Implementation Workflow & Planning Baseline

Before claiming, branching, or beginning work on any task, contributors must review the following:

1. **Check Requirements Traceability**:
   - Locate the assigned requirement in [`docs/planning/pitperks-dms-requirements-matrix.md`](docs/planning/pitperks-dms-requirements-matrix.md).
   - Understand the requirement type (`[CLIENT-EXPLICIT]`, `[TECHNICAL-NECESSITY]`, `[RECOMMENDATION]`, or `[PENDING-DECISION]`) and how it maps to PitPerks.
2. **Review Work Package Specification**:
   - Inspect the corresponding work package in [`docs/planning/pitperks-dms-wbs.md`](docs/planning/pitperks-dms-wbs.md).
   - Review frontend forms, backend endpoints, database schema changes, RBAC roles, and verification criteria.
3. **Verify Decision Blockers**:
   - Check [`docs/planning/pitperks-dms-decisions-and-risks.md`](docs/planning/pitperks-dms-decisions-and-risks.md).
   - If your assigned task depends on an unresolved decision (`DEC-01` to `DEC-10` with status *Pending Approval*), **you must identify that blocker in the issue and seek explicit sign-off from `@aim1sh` before locking in an architectural choice**.
4. **Review Acceptance Scenario**:
   - Inspect the matching test scenario in [`docs/planning/pitperks-dms-acceptance-checklist.md`](docs/planning/pitperks-dms-acceptance-checklist.md).
   - Ensure you understand both positive flows and negative security/validation edge cases.

---

## 3. Progress Tracking & Definition of Done

- **GitHub Issues**: Track day-to-day task execution, discussion, and contributor assignments.
- **Planning Documents**: Define authoritative scope, cross-department dependencies, and formal acceptance criteria.
- **Verification Reports**: Review [`docs/verification/phase-0-verification-report.md`](docs/verification/phase-0-verification-report.md) for architectural baselines, 7-action RBAC matrices, and migration standards established in Phase 0.
- **Criteria for Marking a Task / WBS Item Implemented or Verified**:
  - PRs **must not** claim requirements or WBS items as done unless:
    1. All database migrations apply and roll back cleanly without data loss.
    2. Backend endpoints enforce explicit role-based access checks and validation invariants.
    3. Associated automated tests in `test/` or `frontend/tests/` pass cleanly.
    4. All steps in the corresponding acceptance checklist are verified.
  - If an approved requirement changes during development, the PR contributor must update the corresponding references in `docs/planning/`.

---

## 4. Branching & Commit Guidelines

1. **Always branch off fresh `main`:**
   ```bash
   git checkout main
   git pull origin main
   ```

2. **Branch Naming Standard:**
   Each branch must cover a manageable work package and reference its GitHub issue:
   - `feature/<issue-number>-<short-description>` (e.g., `feature/50-quick-intake-drawer`)
   - `fix/<issue-number>-<short-description>` (e.g., `fix/42-cashier-rounding-error`)
   - `chore/<issue-number>-<short-description>` (e.g., `chore/15-general-ledger-migration`)

3. **Link Identifiers in Commits:**
   Mention the WBS ID and Requirement ID in commit messages where applicable:
   ```text
   feat(sales): add commercial vehicle stock schema (WBS-H.3.2, REQ-SLS-09)
   ```

---

## 5. Cross-Stack Coordination (Frontend & Backend)

When a task spans frontend and backend components:

1. **Agree on API & Schema Contracts First:**
   - Define URL paths, HTTP verbs, payload schemas, and response shapes before writing UI code.
   - Database migrations and backend endpoints must be coordinated before dependent frontend work.
2. **Dependent PRs & Sequence:**
   - If backend and frontend are submitted in separate PRs, explicitly state the merge order in both descriptions:
     *(e.g., "Merge backend PR #60 first, then frontend PR #61")*.
3. **Database Migration Safety:**
   - Never modify an existing numbered migration that has been merged into `main`. Create a new sequential migration file in `backend/src/db/migrations/`.

---

## 6. Local Setup, Testing & Verification Commands

Refer to the verified setup instructions in [`README.md`](README.md#🚀-step-by-step-setup-guide) to avoid contradictory configuration steps.

### Verified Test & Build Commands

Before submitting a Pull Request, run the repository's verified test commands:

```bash
# 1. Run frontend domain unit tests:
npm test
# (or cd frontend && npm test)

# 2. Run backend integration tests (requires running backend server & local PG):
npm run test:backend
# (or cd backend && npm test)

# 3. Verify frontend TypeScript compilation & production build:
npm run build
# (or cd frontend && npm run build)

# 4. Check migration status:
cd backend && npm run migrate:status
```

---

## 7. Pull Request Requirements

Every Pull Request must include:

1. **Issue & Scope Linking**:
   - Link the assigned GitHub issue (`Closes #<issue-number>`).
   - List the linked **WBS ID** (e.g., `WBS-F.1.1`) and **Requirement IDs** (e.g., `REQ-MEC-01`).
2. **Behavior Changes**: Clear description of what the PR changes and why.
3. **Permission Checks**: List which roles (`Director`, `Service Advisor`, `Cashier`, etc.) are permitted and how unauthorized access is blocked.
4. **Database Changes**: Detail any migrations, table additions, triggers, or index modifications.
5. **Verification Proof**:
   - Terminal output of passing automated tests (`npm test`, `npm run test:backend`).
   - For UI changes, attach **Before & After screenshots** or screen recordings across desktop (1280px+) and mobile (375px) viewports.
   - Note keyboard navigation testing (`Tab`, `Enter`, `Esc`).
6. **Decision Status**: If the task touches any decision in `docs/planning/pitperks-dms-decisions-and-risks.md`, state the sign-off status.

> [!CAUTION] Merge Authority
> Only `@aim1sh` reviews and merges Pull Requests into `main`. Do not merge your own PRs.
