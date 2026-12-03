# Ticket 11: [Screen] Validation errors

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#13](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/13)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Show validation errors, from the form and from the server on save, in the same places and words as the mockup.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [5 · Validation errors](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/validation-errors.html)

## Frontend
- `project-form.tsx` shows client errors live, and maps a 422 response's per-field errors onto the same inputs on save.
- Results stay hidden while input is invalid; on mobile the form opens automatically (as today). Save is disabled while invalid.

## Backend
- Save endpoints return per-field errors from the shared schema (#7).

## Acceptance criteria
- [ ] Each invalid case in the mockup shows the same message on the same field, whether caught in the browser or by the server.
- [x] Nothing is saved while input is invalid.
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [ ] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** The backend part is built: `calculateSnapshot` (lib/snapshot.ts) stores it with every save, tested in tests/snapshot.test.ts, tests/parity.test.ts and tests/api/projects.test.ts. The screen already matched its mockup in the MVP; the remaining boxes are ticked after checking the preview.

## Depends on
#7, #9
