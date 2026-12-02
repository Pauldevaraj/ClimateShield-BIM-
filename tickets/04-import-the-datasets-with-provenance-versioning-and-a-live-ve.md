# Ticket 04: [Database] Import the datasets with provenance, versioning and a live version

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#6](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/6)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Load the three JSON datasets into the database, keep the current validation, record where each value came from, and control which version is live.

## Scope
- An import script (`npm run db:import`) that runs the existing validators in `lib/data.ts` (`parseClimateDataset`, `parseVulnerabilityRules`, `parseInterventionRules`) before writing anything. This replaces 'bad data fails the build' (D2, amended in #20) with 'bad data is never imported'.
- Each import creates a new `dataset_versions` row; earlier versions are kept so saved assessments stay traceable.
- **Live version:** a command (`npm run db:promote <version>`) marks one version live; the app, the reference-data API (#21) and saves always use the live version. Promoting is logged.
- Provenance, `meta.status` (`synthetic-demonstration`), the disclaimer and the potential validation sources (MetMalaysia, JPS/DID, NAHRIM, JKR) are stored with the data; the `synthetic-demonstration` guard stays.
- Add latitude/longitude for the five locations to `climate-scenarios.json` (needed by #19), clearly marked as approximate town-centre points.
- Move `RISK_BANDS` from `lib/risk-engine.ts` into the dataset (architecture §15 'stakeholder-tuned bands'), still marked provisional.
- A repository function that reads a dataset version back into the exact types the engine already uses.

## Acceptance criteria
- [ ] Importing the current JSON and reading it back produces objects deep-equal to what `lib/data.ts` loads today.
- [ ] An invalid dataset (e.g. a hazard mapped to two characteristics, D4) is rejected and nothing is written.
- [ ] Re-importing unchanged data does not create a duplicate version (checksum).
- [ ] Promoting a version changes what new saves use; existing assessments keep their original version.
- [ ] A test proves a null severity is read back as null, not 0.

## Depends on
#5

## References
- [architecture.md §6.2 Provenance and honesty rules](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#62-provenance-and-honesty-rules)
- [architecture.md §6.3 Load-time validation](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#63-load-time-validation-libdatats)
