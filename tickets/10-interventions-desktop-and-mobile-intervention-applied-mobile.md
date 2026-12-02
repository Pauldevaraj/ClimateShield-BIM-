# Ticket 10: [Screen] Interventions — desktop and mobile (Intervention applied, Mobile interventions)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#12](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/12)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Serve recommendations and the before/after comparison from the API.

## Design
- Mockups: [4 · Intervention applied](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/intervention-applied.html), [8 · Mobile interventions](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/mobile-interventions.html)

## Frontend
- `recommendations.tsx` reads recommendations and the before/after comparison from the API.
- Applying or removing an intervention updates both scores without reloading the page; mobile layout matches mockup 8.

## Backend
- `POST /api/v1/assessments/interventions`: runs `buildRecommendations`, `applyInterventions` and `compareInterventions`.
- Only building characteristics change between before and after; climate assumptions are identical (test enforces this, architecture §9).

## Acceptance criteria
- [ ] Before/after values for the demo project match the mockups on desktop and mobile.
- [ ] A test proves the 'after' run uses the same dataset version and climate values as 'before'.
- [ ] Interventions are shown as an assumed category change, not a claimed % reduction (D8).

## Depends on
#9
