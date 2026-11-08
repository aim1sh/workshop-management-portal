---
name: Task Assignment
about: Define and assign a project task for a teammate
title: "[TASK] "
labels: task
assignees: ''
---

## Objective
A clear, concise summary of the feature or bug to implement.

## Scope & Target Area
- [ ] Frontend (`frontend/`)
- [ ] Backend (`backend/`)
- [ ] Database Migration (`backend/src/db/migrations/`)
- [ ] Cross-stack

## Specifications & Requirements
- Detail the expected behavior.
- For API changes, specify endpoints, HTTP methods, and payload schema (reference `backend/API_REQUIREMENTS.md`).

## Acceptance Criteria
- [ ] Feature functions as described in specification
- [ ] Frontend tests pass (`npm test`) and bundle builds clean (`npm run build`)
- [ ] Backend tests pass (`npm run test:backend`) if backend is modified
- [ ] UI screenshots provided in PR (for frontend tasks)
- [ ] Pull request links this issue and passes code review before merge

