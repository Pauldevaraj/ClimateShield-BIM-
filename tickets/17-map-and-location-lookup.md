# Ticket 17: [Feature] Map and location lookup

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#19](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/19)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Pick the project location on a map instead of a dropdown.

## Design (approved mockups)
- Screens: [23 · Map location picker](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/map-picker.html), [24 · Location not covered](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/map-outside.html).
- A simplified outline of Peninsular Malaysia drawn in the page (SVG) with the five pins; no map service, no API key, works offline (architecture §16.3).

## Frontend
- Map in the Location field of the form, with the dropdown kept beside it ("The list does the same as the map, and works with a keyboard and offline").
- Picking a pin sets the location and shows a confirmation ("Scores now use Shah Alam's synthetic climate and exposure values").
- Tapping anywhere else shows "No data for this location" and no scores (screen 24); a nearby location's values are never borrowed.
- Pins are buttons with labels, reachable by keyboard; the map has a text alternative.

## Backend
- Location coordinates come from the dataset (added in #6) through reference data (#21).
- No server lookup (decided in the 3 December 2026 review, architecture §16.4): only the five pins select a location, in the browser. Any other point shows "No data for this location", never a guessed or nearest value.

## Status (3 December 2026)

Built: a "Pick on a map" button under the Location field opens a map drawn in the page (SVG outline, pins placed from the dataset's coordinates). Pins are buttons; picking one sets the same Location value as the list and confirms it. Tapping anywhere else clears the location, says "No data for this location" and shows no scores. Checked in a browser at 1280 px and 390 px, by mouse and keyboard.

## Acceptance criteria
- [x] The map picker and the 'no data' state match mockup screens 23–24 on desktop and at 390 px.
- [x] Selecting each of the five locations on the map gives the same results as the dropdown.
- [x] A point outside coverage shows the 'no data' message and no scores.
- [x] The map is usable with keyboard and at 390 px.
- [x] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#6, #9, #21
