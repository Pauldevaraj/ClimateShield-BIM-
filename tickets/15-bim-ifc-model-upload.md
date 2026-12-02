# Ticket 15: [Feature] BIM/IFC model upload

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#17](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/17)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Read the building characteristics from an uploaded IFC model instead of entering them by hand (architecture §15).

## Design (new screens needed)
- Upload screen, progress, and an 'Check extracted attributes' screen where the user confirms or corrects each value before assessment.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- Upload with progress; review screen pre-fills the form; user can override any value.

## Backend
- File storage for uploads (size limit, type check, virus scan).
- An IFC parser (e.g. web-ifc / IfcOpenShell in a background job) that produces the same `BuildingCharacteristics` object the form produces; the engine does not change.
- Record which values came from the model and which were entered by hand.

## Acceptance criteria
- [ ] A sample IFC file produces correct characteristics for all five attributes.
- [ ] Values the parser cannot determine are left blank for the user, never guessed.
- [ ] Files over the limit or of the wrong type are rejected with a clear message.

## Depends on
#5, #9
