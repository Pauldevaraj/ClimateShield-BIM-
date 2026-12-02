# Ticket 09: [Screen] Scenario comparison (Scenario comparison 2075)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#11](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/11)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Drive the scenario comparison chart from an API endpoint that runs the engine across all time horizons.

## Design
- Mockups: [3 · Scenario comparison (2075)](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/scenario-2075.html)

## Frontend
- `scenario-chart.tsx` reads its series from the API; horizon switching keeps working without a page reload.
- Unavailable values are shown as gaps, never plotted as 0.

## Backend
- `POST /api/v1/assessments/scenarios`: runs `assessAcrossHorizons` for 2026, 2030, 2050, 2075 and returns per-hazard results per horizon plus the design-life end year (`designLifeEndYear`).

## Acceptance criteria
- [ ] Chart matches the mockup for the demo project at 2075.
- [ ] Results per horizon equal the in-browser `assessAcrossHorizons` output (parity test).
- [ ] A missing value appears as a gap with an 'unavailable' label.

## Depends on
#9
