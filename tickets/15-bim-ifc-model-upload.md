# Ticket 15: [Feature] BIM/IFC model upload

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#17](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/17)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Read the building characteristics from an uploaded IFC model instead of entering them by hand (architecture §15).

## Design (approved mockups)
- Screens: [20 · Upload an IFC file](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/ifc-upload.html), [21 · Check the values](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/ifc-check.html), [22 · Upload rejected](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/ifc-rejected.html).
- Same style as the demo; desktop and 390 px layouts.

## Frontend
- Upload panel (screen 20): drag-and-drop or "Choose file", IFC2x3 or IFC4, up to 50 MB; progress steps Uploaded → Reading the model → Check the values; the user can leave the page while it reads; "Enter the values by hand instead". Needs sign-in and a connection; offline, the button is off with the reason (as screen 10).
- Check screen (screen 21): for each of the five characteristics, what the model shows, the value to use (pre-filled when found, blank when not, never guessed) and its source, "From model" or "Entered by you". The form is filled only after the user confirms.
- Rejected states (screen 22): wrong type, too large (shows the file size and the 50 MB limit), couldn't be read (with a reference); each offers "Choose another file" and "Enter values by hand".

## Backend
- File storage: a private Vercel Blob store in Singapore; 50 MB limit, type check and malware scan before parsing (the scanner is still to be chosen by the owner). A scheduled job deletes each file within 24 hours of being read; only the five extracted values are kept.
- The IFC parser is `web-ifc` (decided, §16.3), run as a background job from a job table in Neon (not inside a request, because of serverless time limits) that produces the same `BuildingCharacteristics` object the form produces; the engine does not change.
- Record which values came from the model and which were entered by hand.

## Acceptance criteria
- [ ] The upload, check and rejected screens match mockup screens 20–22 on desktop and at 390 px.
- [ ] Uploaded IFC files are deleted within 24 hours of being read, by a scheduled job (tested).
- [ ] A sample IFC file produces correct characteristics for all five attributes.
- [ ] Values the parser cannot determine are left blank for the user, never guessed.
- [ ] Files over the limit or of the wrong type are rejected with a clear message.
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#5, #9, #15, #22
