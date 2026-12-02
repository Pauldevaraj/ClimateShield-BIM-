# Ticket 11: [Screen] Validation errors

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#13](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/13)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Show server-side validation errors in the same places and words as the mockup.

## Design
- Mockups: [5 · Validation errors](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/validation-errors.html)

## Frontend
- `project-form.tsx` maps a 422 response's per-field errors onto the matching inputs.
- Results stay hidden while input is invalid; on mobile the form opens automatically (as today).

## Backend
- Endpoints return per-field errors from the shared schema (ticket #7).

## Acceptance criteria
- [ ] Submitting each invalid case in the mockup through the API shows the same message on the same field.
- [ ] Errors are announced to screen readers (`aria-describedby`/live region).
- [ ] No partial result is shown or saved while input is invalid.

## Depends on
#7, #9
