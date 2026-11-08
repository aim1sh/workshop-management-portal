## Description
Briefly summarize what changes this PR introduces and why.

## Linked Issue
Closes #<!-- issue number -->

## Type of Change
- [ ] 🎨 Frontend UI / Page update
- [ ] ⚙️ Backend API / Route addition or fix
- [ ] 🗄️ Database migration (`backend/src/db/migrations/`)
- [ ] 🔒 Security or Authentication update
- [ ] 🐛 Bug fix
- [ ] 📝 Documentation / Configuration update

---

## ⚠️ Cross-Stack Callouts & Invariants

### API Changes
- [ ] No API changes
- [ ] Added or modified endpoints (list below):
  <!-- e.g., POST /api/bookings/:id/cancel -->

### Database Changes
- [ ] No database changes
- [ ] New migration added (`00X_*.sql`)
- [ ] Seed data updated

### Environment Variables
- [ ] No environment changes
- [ ] New variable added to `.env.example` (list below):
  <!-- e.g., STRIPE_WEBHOOK_SECRET -->

### Dependent PRs & Merge Order
- [ ] Independent (can be merged immediately)
- [ ] Depends on PR #<!-- PR number --> (Merge Order: <!-- e.g., Backend PR #10 must merge before Frontend PR #11 -->)

---

## Testing & Verification
Describe the tests you ran to verify your changes.

- [ ] `npm test` passes (frontend domain tests)
- [ ] `npm run build` succeeds without TypeScript or Vite errors
- [ ] `npm run test:backend` passes against local PostgreSQL (if backend was touched)
- [ ] Manual testing completed locally

### Steps to reproduce verification:
1. ...
2. ...

---

## UI Screenshots / Recordings (Required for UI changes)
<!-- Attach before/after screenshots or screen recordings showing desktop responsive behavior -->

---

## Pre-Merge Checklist
- [ ] Branch is rebased/merged with the latest `main`
- [ ] No credentials, real API keys, or `.env` files are committed
- [ ] Self-review conducted; code conforms to project styling
- [ ] Code comments preserved and docstrings added where appropriate

