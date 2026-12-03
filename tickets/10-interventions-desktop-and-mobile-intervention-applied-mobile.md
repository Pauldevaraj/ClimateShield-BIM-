# Ticket 10: [Screen] Interventions — desktop and mobile (Intervention applied, Mobile interventions)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#12](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/12)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Keep interventions live in the browser and save the applied interventions and before/after comparison with the project.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [4 · Intervention applied](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/intervention-applied.html), [8 · Mobile interventions](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/mobile-interventions.html)

## Frontend
- `recommendations.tsx` keeps calculating live; applying or removing an intervention updates both scores instantly.
- A saved project restores its applied interventions; the mobile layout matches mockup 8.

## Backend
- On save, the server runs `buildRecommendations` and `compareInterventions` and stores the result.
- Since ticket 22 (#31), `buildRecommendations(assessment, rules, vulnerability)` also takes the vulnerability rules, so the server must load them too. It offers an intervention only when it lowers vulnerability, and `compareInterventions` ignores any that don't.
- Only building characteristics change between before and after; a server-side test asserts climate values are identical (architecture §9).

## Acceptance criteria
- [ ] Before/after values for the demo project match the mockups on desktop and mobile.
- [x] Interventions are shown as an assumed category change, not a claimed % reduction (D8).
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [ ] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** The backend part is built: `calculateSnapshot` (lib/snapshot.ts) stores it with every save, tested in tests/snapshot.test.ts, tests/parity.test.ts and tests/api/projects.test.ts. The screen already matched its mockup in the MVP; the remaining boxes are ticked after checking the preview.

## Depends on
#9
