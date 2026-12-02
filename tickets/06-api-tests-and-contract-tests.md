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
- [ ] Parity tests pass for all locations × building types × horizons in the synthetic dataset.
- [ ] The API description is published in the repo and kept in sync by a test.
- [ ] No test database branch is left behind after a CI run.

## Depends on
#3, #4, #5, #6, #22

## References
- [architecture.md §11 Quality architecture](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#11-quality-architecture)
