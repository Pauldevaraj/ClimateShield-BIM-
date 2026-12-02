# Ticket 12: [Screen] Missing data — partial result

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#14](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/14)  
**Labels:** screen, frontend, backend, database, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Keep the 'unavailable, never zero' rule working when data comes from the database.

## Design
- Mockups: [6 · Missing data (partial result)](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/missing-data.html)

## Frontend
- Hazards with `status: 'unavailable'` show the Unavailable badge and explanation, and are excluded from the overall priority with a visible note.

## Backend
- A null severity or exposure in the database produces `{ status: 'unavailable' }` in the API response with no numeric score.
- Overall priority (max score, D7) is computed only from available hazards and flags that it is partial.

## Acceptance criteria
- [ ] With humidity severity set to NULL in a development dataset, the screen matches mockup 6.
- [ ] No API response anywhere contains a 0 score for missing data (contract test).
- [ ] The partial-result notice appears whenever at least one hazard is unavailable.

## Depends on
#6, #9
