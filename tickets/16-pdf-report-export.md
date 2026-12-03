# Ticket 16: [Feature] PDF report export

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#18](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/18)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Export a saved assessment as a PDF report.

## Design (approved mockups)
- Screen: [25 · PDF report (A4)](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/report.html): two A4 pages with project details, building values and their source, overall priority, hazard scores with S × E × V, scenario chart and table, interventions, assumptions, and the disclaimer and dataset version on every page.

## Frontend
- **Export PDF** button on a saved project (and in the My projects ⋯ menu) with progress, then download; an unsaved project is saved first.
- Offline, the button is off with the reason (as screen 10).

## Backend
- `GET /api/v1/assessments/:id/report.pdf` generated server-side from the stored snapshot, so the report matches what was on screen.
- Generated with `@react-pdf/renderer` (decided, §16.3); the scenario chart is drawn as SVG on the server, with no headless browser.

## Status (3 December 2026)

Built: `GET /api/v1/assessments/{id}/report.pdf` (A4, two pages, `@react-pdf/renderer` 4.9.0, built-in Helvetica, chart as SVG), the Export PDF button on a saved project and in the My projects ⋯ menu, off while offline with the reason. Every number comes from the stored snapshot (tested); labels and the version come from the assessment's own dataset version. Not built: exporting from the editing screen before saving ("an unsaved project is saved first"); save, then export from the saved project.

## Acceptance criteria
- [x] The PDF matches mockup screen 25.
- [x] The PDF matches the approved layout and the on-screen numbers.
- [x] The disclaimer and dataset version appear on every page.
- [x] A report for a past assessment uses that assessment's dataset version.
- [x] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#9, #10, #11, #12
