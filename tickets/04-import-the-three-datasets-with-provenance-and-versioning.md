# Ticket 04: [Database] Import the three datasets with provenance and versioning

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#6](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/6)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Load `climate-scenarios.json`, `vulnerability-rules.json` and `intervention-rules.json` into the database, keeping the current load-time validation and recording where each value came from.

## Scope
- An import script (`npm run db:import`) that runs the existing validators in `lib/data.ts` (`parseClimateDataset`, `parseVulnerabilityRules`, `parseInterventionRules`) before writing anything.
- Each import creates a new `dataset_versions` row; earlier versions are kept so old assessments stay traceable.
- Provenance, `meta.status` (`synthetic-demonstration`), the disclaimer and the potential validation sources (MetMalaysia, JPS/DID, NAHRIM, JKR) are stored with the data.
- A repository function that reads a dataset version back into the exact `ClimateDataset` / rule types the engine already uses.
- Null severity/exposure values stay `NULL` end to end.

## Acceptance criteria
- [ ] Importing the current JSON and reading it back produces objects deep-equal to what `lib/data.ts` loads today.
- [ ] An invalid dataset (e.g. a hazard mapped to two characteristics, D4) is rejected and nothing is written.
- [ ] Re-running the import with unchanged data does not create a duplicate version (checksum).
- [ ] A test proves a null severity is read back as null, not 0.

## Depends on
#5

## References
- [architecture.md §6.2 Provenance and honesty rules](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#62-provenance-and-honesty-rules)
- [architecture.md §6.3 Load-time validation](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#63-load-time-validation-libdatats)
