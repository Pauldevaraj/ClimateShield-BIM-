# Ticket 12: [Screen] Missing data — partial result

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#14](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/14)  
**Labels:** screen, frontend, backend, database, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Keep the 'unavailable, never zero' rule working from the database through to the screen and the saved snapshot.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [6 · Missing data (partial result)](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/missing-data.html)

## Frontend
- Hazards with `status: 'unavailable'` show the Unavailable badge and explanation; the overall priority shows it is partial.

## Backend
- A NULL in the database reaches the browser as `null` through reference data (#21) and is stored as `unavailable` (no score) in snapshots.
- Overall priority (max score, D7) uses only available hazards and is flagged partial.

## Acceptance criteria
- [ ] With humidity severity set to NULL in a development dataset, the screen matches mockup 6, live and after saving.
- [x] No API response or stored snapshot contains a 0 score for missing data (contract test).
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [ ] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** The backend part is built: `calculateSnapshot` (lib/snapshot.ts) stores it with every save, tested in tests/snapshot.test.ts, tests/parity.test.ts and tests/api/projects.test.ts. The screen already matched its mockup in the MVP; the remaining boxes are ticked after checking the preview.

## Depends on
#6, #9, #21
