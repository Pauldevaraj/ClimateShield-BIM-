# Ticket 05: [Backend] Shared input validation for server and form

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#7](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/7)  
**Labels:** backend, frontend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Make one set of validation rules that both the form and the API use, so the server can never accept input the form would reject (or the reverse).

## Scope
- Move `validateProjectInput` (`lib/risk-engine.ts`) to a schema (e.g. Zod, as anticipated in decision D2) that returns the same `ValidationErrors` shape keyed by field.
- Use the schema in every API endpoint that accepts project input; respond `422` with `{ error: { code: 'validation', fields } }`.
- Use the same schema in `components/project-form.tsx` so client-side messages are unchanged.
- Error messages stay exactly as shown in the Validation errors mockup.

## Acceptance criteria
- [ ] Every message on the Validation errors screen is produced by the shared schema.
- [ ] Unit tests cover each rule once and run against both client and server use.
- [ ] Invalid input to any endpoint returns 422 with per-field errors; nothing is written to the database.

## Depends on
#3

## References
- [Mockup 5 · Validation errors](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/validation-errors.html)
- [architecture.md §8.3 Validation boundary](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#83-validation-boundary)
