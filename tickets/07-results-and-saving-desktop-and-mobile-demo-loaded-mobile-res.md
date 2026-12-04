# Ticket 07: [Screen] Results and saving — desktop and mobile (Demo loaded, Mobile results)

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#9](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/9)  
**Labels:** screen, frontend, backend, design, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Keep live results in the browser, load reference data from the API, and let users save and reopen a project.

**Calculation model (decided in #20):** live results are calculated in the browser by the shared engine in `lib/` (instant, works offline, D10 kept). The server runs the same engine only when a project is **saved**, and stores that result as the trusted snapshot. Nothing is written to the database while the user is just editing.

## Design
- Mockups: [1 · Demo loaded](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/demo-loaded.html), [7 · Mobile results](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/mobile-results.html)
- New states, designed and approved: [9 · Save states](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/save-states.html) (saving, saved with link, save failed), [10 · Offline](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/offline.html) and [11 · Saved project, reopened](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/saved-project.html) (including 'assessed with an older dataset').

## Frontend
- Live recalculation stays in the browser with the shared engine (D10 kept); results never wait for the network.
- Reference data (options, labels, dataset) comes from #21; if it cannot load, the app falls back to the dataset bundled at build time, so the demo works offline.
- **Save** button: saves the current input **and applied interventions** (`appliedHazards`), then shows a shareable project link.
- Opening a saved project shows its stored snapshot. If it was assessed with an older dataset version, say so and offer to recalculate with the live version.
- Reset still returns to the demo project and clears applied interventions.
- Mobile: keep the summary card, **Edit inputs** button and sticky Scores / Scenarios / Actions bar.

## Backend
- `POST /api/v1/projects` and `GET/PUT/DELETE /api/v1/projects/:id` (UUID ids; protections from #22).
- On save the server validates (#7), runs the engine with the live dataset version and stores the input and result snapshot (assessment, scenario sweep, intervention comparison) in one transaction.
- Response includes dataset version and disclaimer.

## Acceptance criteria
- [x] The screen matches the mockup for the demo project on desktop and at 390 px.
- [x] Editing the form makes no network request; results update instantly.
- [x] A saved project reopens with identical results and the same applied interventions.
- [x] The synthetic-data notice is always visible.
- [x] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.
- [x] The under-three-minute demo walkthrough (architecture §12.2) passes on desktop and at 390 px, including with the network disconnected after page load.

**Status (3 December 2026).** Built: `POST /api/v1/projects`, `GET/PUT/DELETE /api/v1/projects/{id}`, the Save button with saving, saved (with link), failed and offline states (mockups 9, 10), and the saved-project page `/p/{id}` (mockup 11) with view only, Edit for the browser that saved it, Make a copy, and the older-dataset notice with Recalculate. The remaining boxes are ticked after checking the Vercel preview on desktop and at 390 px.

**Status (4 December 2026).** Two reviews' fixes are merged: [#75](https://github.com/Pauldevaraj/ClimateShield-BIM-/pull/75) and [#76](https://github.com/Pauldevaraj/ClimateShield-BIM-/pull/76). They cover re-saving an older-dataset project, the horizon error link, save messages that stay true while editing, saving as a new project after a 403/404, Reset to saved inputs, and screen-reader announcements, all with component tests. The remaining boxes were checked on the Vercel previews of #75 and #76 in a headless browser, at 1440 px and 390 px, online and with the network cut after page load:
- **Mockups:** the screen matches mockups 1 and 7, apart from later approved additions (the save bar, Sign in, Pick on a map, the design-life notice). At 390 px the Sign in button takes its own header row, and the save card sits above the results bar.
- **No network request while editing:** none at all at either size.
- **Accessibility (§10.2):** every control has an accessible name, errors are linked with `aria-describedby` and announced through `role="alert"`, bands are read as text ("Very High risk band (level 4 of 4)"), and the chart has "View as table". These were checked automatically; a manual screen-reader pass of the save states is still recommended before the January demo.
- **§12.2 walkthrough:** every step passes at both sizes, online and offline.

The save states themselves need an account on the preview, so they are covered by the component tests rather than in the browser. Smaller follow-ups are in [#77](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/77).

## Depends on
#5, #6, #7, #21, #22
