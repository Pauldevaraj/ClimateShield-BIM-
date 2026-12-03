# Ticket 14: [Feature] Project list

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#16](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/16)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
A screen listing a user's saved projects with their latest overall priority.

## Design (approved mockups)
- Screens: [17 · My projects](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/projects.html), [18 · My projects, empty](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/projects-empty.html), [19 · Delete confirmation](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/delete-project.html).
- Table on desktop, stacked cards at 390 px; same header, notice and style as the demo.

## Frontend
- Page `/projects` (signed in only): newest first, sort by last assessed, name or highest priority; "New screening" button.
- Each row: name, location · building type, overall priority badge (band and score, never colour alone), last assessed date, dataset version, an "older" tag when that version is no longer live, "Open" and a ⋯ menu with Rename, Duplicate and Delete….
- Empty state (screen 18) with "Start a new screening" and "Try the demonstration project".
- Delete dialog (screen 19): says shared links stop working; focus starts on Cancel.

## Backend
- `GET /api/v1/projects` (signed-in user's projects) with pagination and sorting; duplicate endpoint.

## Status (3 December 2026)

Built: `/projects`, `GET /api/v1/projects` (owner's own, `sort`, `page`, `pageSize`), rename (`PATCH /api/v1/projects/{id}`) and duplicate (`POST /api/v1/projects/{id}/duplicate`). Rename changes only the name; duplicate copies the stored result unchanged. Checked with screenshots against mockups 17–19 at 1280 px and 390 px (with stubbed data). Still open: a run on a preview with a real account (needs sign-up, ticket 13).

## Acceptance criteria
- [x] My projects, the empty state and the delete dialog match mockup screens 17–19 on desktop and at 390 px.
- [x] Another user's project answers 404, not 403 (tested).
- [x] The list matches the approved design on desktop and at 390 px.
- [x] Opening a project shows its saved results.
- [x] Deleting asks for confirmation and removes the project's assessments.
- [x] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#9, #15
