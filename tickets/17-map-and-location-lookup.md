# Ticket 17: [Feature] Map and location lookup

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#19](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/19)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Pick the project location on a map instead of a dropdown.

## Design (new screens needed)
- Map picker (desktop and mobile) that shows the five supported locations and explains what happens outside them.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- Map component (e.g. MapLibre with an open tile source); selecting a point sets the location field. The dropdown remains as a keyboard and offline alternative.

## Backend
- Location coordinates come from the dataset (added in #6) through reference data (#21).
- Nearest-location lookup for a picked point; points outside coverage return 'no data for this location', never a guessed value.

## Acceptance criteria
- [ ] Selecting each of the five locations on the map gives the same results as the dropdown.
- [ ] A point outside coverage shows the 'no data' message and no scores.
- [ ] The map is usable with keyboard and at 390 px.
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#6, #9, #21
