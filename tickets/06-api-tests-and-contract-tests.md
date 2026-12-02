# Ticket 06: [Backend] API tests and contract tests

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#8](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/8)  
**Labels:** backend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Automated tests that prove the API returns exactly what the screens need and gives the same answers as the in-browser engine.

## Scope
- Integration tests for every endpoint against a disposable database branch in CI.
- Contract tests: an OpenAPI (or typed schema) description of each endpoint, checked against real responses.
- Parity tests: for the demo project (District Health Clinic, Shah Alam, healthcare facility, 2050) and a sample of other inputs, the API result equals `assessProject` run in the browser.
- Tests for the missing-data path (a null severity gives `unavailable`, never a score).

## Acceptance criteria
- [ ] CI runs the API tests on every pull request and blocks merging on failure.
- [ ] Parity tests pass for all locations × building types × horizons in the synthetic dataset.
- [ ] API description is published in the repo and kept in sync by a test.

## Depends on
#3, #5, #6

## References
- [architecture.md §11 Quality architecture](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#11-quality-architecture)
