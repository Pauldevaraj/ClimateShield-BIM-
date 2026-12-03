# Ticket 05: [Backend] Shared input validation for server and form

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#7](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/7)  
**Labels:** backend, frontend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
One set of validation rules used by both the form and the API, so the server never accepts input the form would reject (or the reverse).

## Scope
- Move `validateProjectInput` (`lib/risk-engine.ts`) to a schema (e.g. Zod, as anticipated in D2) returning the same `ValidationErrors` shape keyed by field.
- Characteristic options are checked against the rules of the **live dataset version** (from #6), on both client (via #21) and server.
- Every endpoint that accepts project input responds `422` with `{ error: { code: 'validation_failed', fields } }` (the shared error envelope's code; see `lib/server/api-response.ts` and architecture §8.3).
- `components/project-form.tsx` uses the same schema; messages are unchanged from today.

## Acceptance criteria
- [x] Every message on the Validation errors screen is produced by the shared schema.
- [x] Unit tests cover each rule and run against both client and server use.
- [x] Invalid input to any endpoint returns 422 with per-field errors; nothing is written.

## Notes
- **Status codes.** Invalid *field values* get 422 with per-field messages. A request that is not well-formed project input at all gets the shared body reader's codes instead: 400 for malformed JSON, a non-object body or an unknown top-level field; 413 for an oversized body; 415 for a type other than `application/json` (ticket 20).
- **Proof.** `tests/api/projects.test.ts` sends invalid input to POST, PUT and PATCH and checks the 422 body and that the store is unchanged; `tests/api/api.db.test.ts` does the same against Postgres in CI. `tests/api/project-input.test.ts` fails if any POST, PUT or PATCH handler does not validate with the shared schema.
- **Rename** (PATCH, #14) uses the shared schema's name rule (`validateProjectName`), so it cannot drift from the form.

## Depends on
#3, #6

## References
- [Mockup 5 · Validation errors](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/validation-errors.html)
- [architecture.md §8.3 Validation boundary](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#83-validation-boundary)
