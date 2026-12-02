# Ticket 03: [Database] Schema and migrations

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#5](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/5)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Design the tables for projects, assessments and datasets, with a migration workflow so the schema can change safely.

## Proposed tables
- `dataset_versions`: one row per imported version of the three JSON datasets (version, status, disclaimer, imported_at, checksum).
- `climate_values`: location × hazard × horizon → severity, exposure (nullable), provenance, assumptions; linked to a dataset version.
- `vulnerability_rules`, `intervention_rules`: the rule data, linked to a dataset version.
- `projects`: name, location, building type, design lifespan, horizon, building characteristics, owner (nullable until accounts exist), timestamps.
- `assessments`: project, dataset version, input snapshot, result snapshot, created_at, so a past result can be reproduced and traced to its data.

## Rules
- Missing values are stored as `NULL`, never `0` (architecture D6 'missing is never zero').
- Enumerations (locations, building types, hazards, horizons, lifespans, characteristics) are constrained in the schema to match `lib/types.ts`.
- Migrations run in CI against a throwaway branch and on deploy against development/production.

## Acceptance criteria
- [ ] Migrations create the full schema on an empty database and can be rolled back.
- [ ] Severity/exposure columns are nullable and have no default of 0.
- [ ] Enum constraints reject values not in `lib/types.ts`.
- [ ] An entity-relationship diagram is added to `architecture.md`.

## Depends on
#4

## References
- [architecture.md §5 Domain model](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#5-domain-model)
- [architecture.md §6 Data architecture](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#6-data-architecture)
