# Ticket 08: [Screen] Score explanation (Score explained)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#10](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/10)  
**Labels:** screen, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Show how each hazard score was worked out, using data returned by the API.

## Design
- Mockups: [2 · Score explained](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/score-explained.html)

## Frontend
- The explanation panel reads severity, exposure, vulnerability (and the building-type +0/+1 adjustment, D5) from the API response.
- Show the dataset version and provenance for each value.

## Backend
- Assessment response includes, per hazard: the three inputs, the characteristic used (D4), the building-type adjustment, raw score, band, and provenance.

## Acceptance criteria
- [ ] Opening the explanation for any hazard matches the mockup.
- [ ] The three inputs multiply to the shown raw score for every hazard (test).
- [ ] Provenance shown matches the dataset version stored with the assessment.

## Depends on
#9
