# Ticket 08: [Screen] Score explanation (Score explained)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#10](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/10)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Show how each hazard score was worked out, for live results and for saved projects.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [2 · Score explained](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/score-explained.html)

## Frontend
- The explanation panel shows severity, exposure, vulnerability, the building-type +0/+1 adjustment (D5), the characteristic used (D4), raw score and band.
- Provenance for each value and the dataset version come from reference data (#21) or, for a saved project, from its snapshot.

## Backend
- The stored assessment snapshot includes, per hazard, the three inputs, characteristic, adjustment, raw score, band and provenance.

## Acceptance criteria
- [ ] Opening the explanation for any hazard matches the mockup, live and for a saved project.
- [x] The three inputs multiply to the shown raw score for every hazard (test).
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [ ] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** The backend part is built: `calculateSnapshot` (lib/snapshot.ts) stores it with every save, tested in tests/snapshot.test.ts, tests/parity.test.ts and tests/api/projects.test.ts. The screen already matched its mockup in the MVP; the remaining boxes are ticked after checking the preview.

## Depends on
#9
