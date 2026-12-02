# Ticket 17: [Feature] Map and location lookup

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#19](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/19)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Pick the project location on a map instead of a dropdown.

## Design (new screens needed)
- Map picker (desktop and mobile) that shows the five supported locations and explains what happens outside them.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- Map component (e.g. MapLibre with an open tile source); selecting a point sets the location field.

## Backend
- `GET /api/v1/locations`: supported locations with coordinates; nearest-location lookup for a picked point.
- Points outside coverage return 'no data for this location', never a guessed value.

## Acceptance criteria
- [ ] Selecting each of the five locations on the map gives the same results as the dropdown.
- [ ] A point outside coverage shows the 'no data' message and no scores.
- [ ] Map is usable with keyboard and at 390 px.

## Depends on
#3, #9
