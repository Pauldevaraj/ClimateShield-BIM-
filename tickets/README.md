# ClimateShield BIM — Tickets

Post-MVP backlog: architecture, backend, database, security, operations, screen design and frontend. Each file mirrors a GitHub issue; the issue is the live version (status, comments, assignees).

> All tickets are post-MVP. The MVP brief (§2, §10) and architecture decision D1 rule out a backend for the January 2027 demo. Start with ticket 18 (#20), which records the decision and approval; everything else depends on it.

**Calculation model:** live results stay in the browser (instant, offline-capable); the server runs the same engine only when a project is saved. See ticket 18.

## Foundation

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 18 | [[Architecture] Decision record and architecture.md update for the backend](18-decision-record-and-architecture-md-update-for-the-backend.md) | [#20](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/20) | architecture, foundation, post-mvp | None |
| 01 | [[Backend] API scaffold](01-api-scaffold.md) | [#3](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/3) | backend, foundation, post-mvp | #20 |
| 02 | [[Database] Provision hosted Postgres database](02-provision-hosted-postgres-database.md) | [#4](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/4) | backend, database, foundation, post-mvp | #3 |
| 03 | [[Database] Schema and migrations](03-schema-and-migrations.md) | [#5](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/5) | backend, database, foundation, post-mvp | #4 |
| 04 | [[Database] Import the datasets with provenance, versioning and a live version](04-import-the-datasets-with-provenance-versioning-and-a-live-ve.md) | [#6](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/6) | backend, database, foundation, post-mvp | #5 |
| 05 | [[Backend] Shared input validation for server and form](05-shared-input-validation-for-server-and-form.md) | [#7](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/7) | backend, frontend, foundation, post-mvp | #3, #6 |
| 19 | [[Backend] Reference-data API and assumptions panel](19-reference-data-api-and-assumptions-panel.md) | [#21](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/21) | backend, frontend, foundation, post-mvp | #3, #6 |
| 20 | [[Security] API protection: rate limits, size limits, headers](20-api-protection-rate-limits-size-limits-headers.md) | [#22](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/22) | backend, security, foundation, post-mvp | #3 |
| 21 | [[Operations] Deployment pipeline, rollback and monitoring](21-deployment-pipeline-rollback-and-monitoring.md) | [#23](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/23) | backend, operations, foundation, post-mvp | #3, #4, #5 |
| 06 | [[Backend] API tests and contract tests](06-api-tests-and-contract-tests.md) | [#8](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/8) | backend, foundation, post-mvp | #3, #4, #5, #6, #22 |

## Existing screens

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 07 | [[Screen] Results and saving — desktop and mobile (Demo loaded, Mobile results)](07-results-and-saving-desktop-and-mobile-demo-loaded-mobile-res.md) | [#9](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/9) | screen, frontend, backend, design, post-mvp | #5, #6, #7, #21, #22 |
| 08 | [[Screen] Score explanation (Score explained)](08-score-explanation-score-explained.md) | [#10](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/10) | screen, frontend, backend, post-mvp | #9 |
| 09 | [[Screen] Scenario comparison (Scenario comparison 2075)](09-scenario-comparison-scenario-comparison-2075.md) | [#11](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/11) | screen, frontend, backend, post-mvp | #9 |
| 10 | [[Screen] Interventions — desktop and mobile (Intervention applied, Mobile interventions)](10-interventions-desktop-and-mobile-intervention-applied-mobile.md) | [#12](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/12) | screen, frontend, backend, post-mvp | #9 |
| 11 | [[Screen] Validation errors](11-validation-errors.md) | [#13](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/13) | screen, frontend, backend, post-mvp | #7, #9 |
| 12 | [[Screen] Missing data — partial result](12-missing-data-partial-result.md) | [#14](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/14) | screen, frontend, backend, database, post-mvp | #6, #9, #21 |

## New features

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 13 | [[Feature] Accounts and sign-in](13-accounts-and-sign-in.md) | [#15](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/15) | new-feature, design, frontend, backend, security, post-mvp | #5, #9, #22 |
| 14 | [[Feature] Project list](14-project-list.md) | [#16](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/16) | new-feature, design, frontend, backend, post-mvp | #9, #15 |
| 15 | [[Feature] BIM/IFC model upload](15-bim-ifc-model-upload.md) | [#17](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/17) | new-feature, design, frontend, backend, post-mvp | #5, #9, #15, #22 |
| 16 | [[Feature] PDF report export](16-pdf-report-export.md) | [#18](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/18) | new-feature, design, frontend, backend, post-mvp | #9, #10, #11, #12 |
| 17 | [[Feature] Map and location lookup](17-map-and-location-lookup.md) | [#19](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/19) | new-feature, design, frontend, backend, post-mvp | #6, #9, #21 |

## Fixes

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 22 | [[Fix] Interventions that change nothing for healthcare at the worst category](22-healthcare-intervention-cap-fix.md) | [#31](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/31) | bug | None |

## Launch

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 23 | [[Operations] Go live: production database, launch settings and open checks](23-go-live.md) | to be created | operations, backend, security, post-mvp | #15, #17, the January 2027 demo |

## Changes from the architecture review

- Added tickets 18 (architecture decision and approval), 19 (reference-data API and assumptions panel), 20 (API security) and 21 (deployment, rollback and monitoring).
- Ticket 07 now keeps live calculation in the browser and stores results only on save, with saved applied interventions and an offline fallback.
- Ticket 04 adds a live dataset version, location coordinates and risk bands in data; ticket 05 now depends on 04.
- CI database secret (02, 06), expand/contract migrations (03), PDPA privacy and retention (13), server-side chart rendering for PDFs (16), map coordinates (17).
- Screen tickets 07–12 now require the §10.2 accessibility rules and the §12.2 demo walkthrough, including offline.
- 3 December 2026 review of tickets against the architecture: added ticket 23 (go live), recorded the open items in architecture §16.4, the IFC client-upload path and map rule in §16.3, and sent fixes for tickets 13–17 to the thread building them.
