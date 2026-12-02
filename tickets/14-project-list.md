# Ticket 14: [Feature] Project list

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#16](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/16)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
A screen listing a user's saved projects with their latest overall priority.

## Design (new screens needed)
- Project list (desktop and mobile), empty state, delete confirmation.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- List, open, rename, duplicate and delete projects; show the latest overall priority badge, when it was assessed and with which dataset version.

## Backend
- `GET /api/v1/projects` (signed-in user's projects) with pagination and sorting; duplicate endpoint.

## Acceptance criteria
- [ ] The list matches the approved design on desktop and at 390 px.
- [ ] Opening a project shows its saved results.
- [ ] Deleting asks for confirmation and removes the project's assessments.
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#9, #15
