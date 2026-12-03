# Ticket 03: [Database] Schema and migrations

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#5](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/5)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Design the tables for projects, assessments and datasets, with a migration workflow so the schema can change safely.

## Proposed tables
- `dataset_versions`: one row per imported version of the three datasets (version, status, disclaimer, checksum, imported_at, `is_live`).
- `climate_values`: location × hazard × horizon → severity, exposure (nullable), provenance, assumptions; linked to a dataset version.
- `locations`: id, label, latitude, longitude (coordinates needed by #19); linked to a dataset version.
- `vulnerability_rules`, `intervention_rules`, `risk_bands`: rule data linked to a dataset version.
- `projects`: unguessable UUID id, name, location, building type, design lifespan, horizon, building characteristics, **applied interventions**, owner (nullable until #15), timestamps.
- `assessments`: project, dataset version, input snapshot, result snapshot (assessment, scenario sweep, intervention comparison), created_at.

## Rules
- Missing values are stored as `NULL`, never `0` (architecture D6).
- Enumerations are constrained in the schema to match `lib/types.ts`.
- Migrations follow **expand/contract**: each migration must work with both the previous and the new app version, so a Vercel rollback never meets an incompatible schema (#23).
- Migrations run in CI against a throwaway branch and in the deploy pipeline against preview/production.

## Acceptance criteria
- [x] Migrations create the full schema on an empty database.
- [x] Severity/exposure columns are nullable and have no default of 0.
- [x] Enum constraints reject values not in `lib/types.ts`.
- [ ] Only one dataset version can be live at a time (constraint).
- [x] An entity-relationship diagram is added to `architecture.md` §6.

### Checked 3 December 2026 (PR #40)
- **Full schema on an empty database:** Neon `development` (branched from the empty `production`) has migration `0000_initial_schema.sql` applied with exactly the committed file's hash, and every table in `lib/server/schema.ts` exists.
- **Severity/exposure:** nullable, no default, in the migration and on `development`; `CHECK` allows only NULL or 1–5.
- **Enums:** built from the `lib/types.ts` tuples; the parity test passes in CI, and `development` rejects an unknown value (`'tsunami'::hazard_id` → error 22P02).
- **One live version (open):** the partial unique index `dataset_versions_one_live_idx` exists on `development`, but no second live version has actually been tried. The test that does it (`tests/db/constraints.db.test.ts`) only runs in the CI `migrations` job, which is skipped until the `NEON_API_KEY` secret and `NEON_PROJECT_ID` variable are added to GitHub Actions. Tick this once that job runs green.
- **ER diagram:** `architecture.md` §6.4.

## Depends on
#4

## References
- [architecture.md §5 Domain model](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#5-domain-model)
- [architecture.md §6 Data architecture](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#6-data-architecture)
