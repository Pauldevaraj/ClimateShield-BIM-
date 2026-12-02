# Ticket 16: [Feature] PDF report export

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#18](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/18)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Export an assessment as a PDF report.

## Design (new screens needed)
- Report layout (A4): project details, overall priority, per-hazard scores with explanation, scenario chart, interventions, assumptions, synthetic-data disclaimer on every page.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- **Export PDF** button on the results screen with progress and download.

## Backend
- `GET /api/v1/assessments/:id/report.pdf` generated server-side from the stored snapshot (so the report matches what was on screen).

## Acceptance criteria
- [ ] The PDF matches the approved layout and the on-screen numbers.
- [ ] The disclaimer and dataset version appear on every page.
- [ ] Generating a report for a past assessment uses that assessment's dataset version.

## Depends on
#9, #10, #11, #12
