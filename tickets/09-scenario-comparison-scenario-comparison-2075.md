# Ticket 09: [Screen] Scenario comparison (Scenario comparison 2075)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#11](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/11)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Keep the scenario chart live in the browser and store the scenario sweep with each saved project.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [3 · Scenario comparison (2075)](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/scenario-2075.html)

## Frontend
- `scenario-chart.tsx` keeps using `assessAcrossHorizons` in the browser for live results, and the stored sweep for a saved project.
- Unavailable values are shown as gaps with an 'unavailable' label, never plotted as 0.

## Backend
- On save, the server stores the sweep for 2026, 2030, 2050, 2075 and the design-life end year (`designLifeEndYear`).

## Acceptance criteria
- [ ] The chart matches the mockup for the demo project at 2075.
- [x] The stored sweep equals the browser sweep for the same input and dataset version (parity test in #8).
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [ ] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** The backend part is built: `calculateSnapshot` (lib/snapshot.ts) stores it with every save, tested in tests/snapshot.test.ts, tests/parity.test.ts and tests/api/projects.test.ts. The screen already matched its mockup in the MVP; the remaining boxes are ticked after checking the preview.

## Depends on
#9
