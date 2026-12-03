# Ticket 18: [Architecture] Decision record and architecture.md update for the backend

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#20](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/20)  
**Labels:** architecture, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Record and approve the decision to add a backend, and update `architecture.md` so it describes the system being built. Everything else waits for this.

## Decisions to record (new D12 onward)
- **D12 Hybrid calculation:** live results stay in the browser using the shared pure engine in `lib/`; the server runs the same engine only on save and stores the trusted snapshot. Keeps D10 (live recalculation), keeps the demo working offline, avoids a database write per keystroke and avoids database cold-start latency in the UI.
- **D13 Data in the database:** datasets are imported and versioned; one version is live; a build-time bundled copy of the live version is the offline fallback. Amends D2: bad data is rejected at import rather than at build.
- **D14 Persistence and identity:** projects use unguessable UUIDs; anonymous saves allowed until accounts ship, then saves require sign-in.
- Supersede **D1** (no backend) and note why.

## Sections to update
- §1 constraints table, §2 system context (database, runtime dependencies), §3 layers (API and repository layer), §4 module map, §6 data architecture (ER diagram from #5), §8 data flow (save path), §10.3 server/client split, §11 testing (API, contract, parity), §11.2 traceability, §12 pipeline (secrets, migrations, rollback, monitoring), §13 status.
- `PROJECT_BRIEF.md`: add a note that §2/§10 'no backend' applies to the MVP demo and this post-MVP phase is approved separately.

## Approval
- Sign-off from the project owner (and stakeholders named in the brief) that post-MVP work may start, recorded in the decision record with a date.
- Confirm the January 2027 demo build is tagged and frozen before backend work merges to `main`, or that backend work stays behind a flag until after the demo.

## Acceptance criteria
- [x] Decision records D12–D14 are merged into `architecture.md` §14 and D1/D2 are marked superseded/amended.
- [x] All listed sections describe the new system; diagrams updated.
- [x] Approval is recorded with a date (architecture §16.1, 2 December 2026).
- [x] The demo is frozen: the `demo` branch at commit `70f2c01` (architecture §16.2). A branch was chosen instead of a tag.

## Depends on
None

## References
- [architecture.md §14 Key decisions](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#14-key-decisions)
- [architecture.md §15 Evolution path](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)
