# Ticket 06: [Backend] API tests and contract tests

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#8](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/8)  
**Labels:** backend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Automated tests that prove the API returns what the screens need and gives the same answers as the browser engine.

## Scope
- Integration tests for every endpoint against a throwaway database branch created in CI (using the GitHub Actions secret from #4) and deleted afterwards.
- Contract tests: an OpenAPI (or typed schema) description of each endpoint, checked against real responses.
- Parity tests: the snapshot stored on save equals `assessProject`, `assessAcrossHorizons` and `compareInterventions` run in the browser for the same input and dataset version.
- Tests for the missing-data path (a null severity gives `unavailable`, never a score).
- Tests that rate limits and size limits from #22 are enforced.

## Acceptance criteria
- [ ] CI runs the API tests on every pull request and blocks merging on failure.
- [x] Parity tests pass for all locations × building types × horizons in the synthetic dataset.
- [x] The API description is published in the repo and kept in sync by a test.
- [ ] No test database branch is left behind after a CI run.

**Status (3 December 2026).** The description is `docs/openapi.json`, generated from `lib/server/api-contract.ts`; every API response in the route tests, errors included, is checked against it (`tests/api/contract-check.ts`). `tests/api/api.db.test.ts` calls every endpoint that touches the database through its route handler against the throwaway branch (save, open, change, rename, delete, list, claim, duplicate, PDF report, account deletion, the retention job, reference data and health), including a dataset version with a missing value. `tests/parity.test.ts` holds the snapshot stored on save to `assessProject`, `assessAcrossHorizons` and `compareInterventions` for every location × building type × horizon × category. Rate limits are Vercel Firewall rules, so CI checks the rules file; enforcement (429) is checked on a deployment (ticket 21). CI runs the API integration tests on every pull request, with no secrets: the "database" job imports and promotes the datasets into its own Postgres and runs `tests/api/api.db.test.ts` through node-postgres (`tests/support/node-postgres-db.ts`); any skipped test fails the step. The "migrations" job runs the same tests through the real Neon HTTP driver on a throwaway Neon branch, deleted at the end of every run (it also expires on its own after two hours), once the `NEON_API_KEY` secret and `NEON_PROJECT_ID` variable are set (an open decision, architecture §16.4; see docs/database.md); until then it skips with a warning. Merging is blocked on a red check only once `main` requires the `check` and `database` checks (branch protection, set by the owner).

## Depends on
#3, #4, #5, #6, #22

## References
- [architecture.md §11 Quality architecture](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#11-quality-architecture)
