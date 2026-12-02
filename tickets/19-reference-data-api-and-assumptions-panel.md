# Ticket 19: [Backend] Reference-data API and assumptions panel

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#21](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/21)  
**Labels:** backend, frontend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Give the browser the live dataset it needs for the form, labels, the live engine and the assumptions panel, now that the data lives in the database.

## Backend
- `GET /api/v1/reference-data` returns the live dataset version: enumerations, location labels and coordinates, hazard and horizon labels, characteristic options and labels, hazard→characteristic map, building-type adjustments, intervention rules, risk bands, climate values (with nulls), provenance, assumptions, disclaimer and potential validation sources. A few KB.
- `GET /api/v1/reference-data?version=<v>` for older versions (saved projects).
- Cache headers: immutable per version, ETag on the live pointer.

## Frontend
- Load reference data once on page load; replace direct imports of `data/*.json` and the label helpers (`hazardLabel`, `characteristicDefinition`, `optionLabel` in `lib/data.ts`) with values from it.
- **Offline fallback:** at build time, bundle a snapshot of the live version; use it if the request fails, and show the version in use.
- `components/assumptions-panel.tsx` reads disclaimer, provenance, assumptions and validation sources from reference data, so text and data still cannot drift apart (§10.2).
- The synthetic-data notice stays outside any collapsible region and is always visible.

## Acceptance criteria
- [ ] The page renders identically to today with reference data from the API.
- [ ] With the API unreachable, the page still works from the bundled snapshot and says which version it is using.
- [ ] Reference data round-trips nulls as null.
- [ ] The assumptions panel shows the same text as today for the current dataset.

## Depends on
#3, #6

## References
- [architecture.md §10.2 UI principles](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#102-ui-principles)
