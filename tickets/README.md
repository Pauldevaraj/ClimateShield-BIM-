# ClimateShield BIM — Tickets

Post-MVP backlog: backend, database, screen design and frontend. Each file mirrors a GitHub issue; the issue is the live version (status, comments, assignees).

> All tickets are post-MVP. The MVP brief (§2, §10) and architecture decision D1 rule out a backend for the January 2027 demo; this work needs approval first (architecture §15).

## Foundation

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 01 | [[Backend] API scaffold](01-api-scaffold.md) | [#3](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/3) | backend, foundation, post-mvp | None |
| 02 | [[Database] Provision hosted Postgres database](02-provision-hosted-postgres-database.md) | [#4](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/4) | backend, database, foundation, post-mvp | #3 |
| 03 | [[Database] Schema and migrations](03-schema-and-migrations.md) | [#5](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/5) | backend, database, foundation, post-mvp | #4 |
| 04 | [[Database] Import the three datasets with provenance and versioning](04-import-the-three-datasets-with-provenance-and-versioning.md) | [#6](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/6) | backend, database, foundation, post-mvp | #5 |
| 05 | [[Backend] Shared input validation for server and form](05-shared-input-validation-for-server-and-form.md) | [#7](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/7) | backend, frontend, foundation, post-mvp | #3 |
| 06 | [[Backend] API tests and contract tests](06-api-tests-and-contract-tests.md) | [#8](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/8) | backend, foundation, post-mvp | #3, #5, #6 |

## Existing screens

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 07 | [[Screen] Results — desktop and mobile (Demo loaded, Mobile results)](07-results-desktop-and-mobile-demo-loaded-mobile-results.md) | [#9](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/9) | screen, frontend, backend, design, post-mvp | #3, #5, #6, #7 |
| 08 | [[Screen] Score explanation (Score explained)](08-score-explanation-score-explained.md) | [#10](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/10) | screen, frontend, backend, post-mvp | #9 |
| 09 | [[Screen] Scenario comparison (Scenario comparison 2075)](09-scenario-comparison-scenario-comparison-2075.md) | [#11](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/11) | screen, frontend, backend, post-mvp | #9 |
| 10 | [[Screen] Interventions — desktop and mobile (Intervention applied, Mobile interventions)](10-interventions-desktop-and-mobile-intervention-applied-mobile.md) | [#12](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/12) | screen, frontend, backend, post-mvp | #9 |
| 11 | [[Screen] Validation errors](11-validation-errors.md) | [#13](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/13) | screen, frontend, backend, post-mvp | #7, #9 |
| 12 | [[Screen] Missing data — partial result](12-missing-data-partial-result.md) | [#14](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/14) | screen, frontend, backend, database, post-mvp | #6, #9 |

## New features

| # | Ticket | Issue | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 13 | [[Feature] Accounts and sign-in](13-accounts-and-sign-in.md) | [#15](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/15) | new-feature, design, frontend, backend, post-mvp | #5, #9 |
| 14 | [[Feature] Project list](14-project-list.md) | [#16](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/16) | new-feature, design, frontend, backend, post-mvp | #9, #15 |
| 15 | [[Feature] BIM/IFC model upload](15-bim-ifc-model-upload.md) | [#17](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/17) | new-feature, design, frontend, backend, post-mvp | #5, #9 |
| 16 | [[Feature] PDF report export](16-pdf-report-export.md) | [#18](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/18) | new-feature, design, frontend, backend, post-mvp | #9, #10, #11, #12 |
| 17 | [[Feature] Map and location lookup](17-map-and-location-lookup.md) | [#19](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/19) | new-feature, design, frontend, backend, post-mvp | #3, #9 |
