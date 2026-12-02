# Ticket 07: [Screen] Results — desktop and mobile (Demo loaded, Mobile results)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#9](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/9)  
**Labels:** screen, frontend, backend, design, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Serve the main results screen from the API instead of calculating in the browser, and let users save and reload a project.

## Design
- Mockups: [1 · Demo loaded](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/demo-loaded.html), [7 · Mobile results](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/mobile-results.html)
- Design already approved; add designs for the new loading, error and 'saved' states in the same style before building them.

## Frontend
- `climate-shield-app.tsx` and `risk-dashboard.tsx` fetch results from the API; keep live recalculation (D10) with debouncing.
- Loading skeletons and an error banner that keeps the last good result visible.
- Save project / reload project; the demo project still loads by default.
- Mobile: keep the summary card, **Edit inputs** button and sticky Scores / Scenarios / Actions bar.

## Backend
- `POST /api/v1/projects`, `GET/PUT /api/v1/projects/:id` (create, read, update, delete).
- `POST /api/v1/assessments`: runs `assessProject(input, dataset, rules)` server-side with the current dataset version and stores the input/result snapshot.
- Response includes the dataset version and disclaimer so the screen can show them.

## Acceptance criteria
- [ ] The screen matches the mockup pixel-for-pixel for the demo project, on desktop and at 390 px wide.
- [ ] Every number on screen comes from the API and equals today's in-browser result.
- [ ] A saved project reloads with identical results.
- [ ] The synthetic-data notice is always visible.

## Depends on
#3, #5, #6, #7
