# Database

Hosted Postgres for the post-MVP backend (ticket 02, issue #4). Decisions: [`architecture.md` §16.3](../architecture.md#163-decisions-and-open-items).

> No credentials belong in this repository. Connection strings live in Vercel environment variables and in your gitignored `.env.local`.

## Project

| Item | Value |
| --- | --- |
| Provider | Neon, Postgres 18 |
| Project id | `cold-pond-62414664` |
| Region | Singapore, AWS `ap-southeast-1` |
| Database | `neondb` |
| Plan | Free: 10 branches, 6 hours of restore history, compute suspends after 5 minutes idle |

## Branches

| Branch | Id | Used by |
| --- | --- | --- |
| `production` (default) | `br-curly-voice-bi944syg` | Production, once the backend ships. Not wired to Vercel yet; the demo does not use a database. |
| `development` | `br-rough-mode-bit748w5` | Local development and Vercel previews. |
| `development-before-restore-drill` | `br-rough-silence-bi8txu5v` | Kept by the restore drill below (the pre-restore state of `development`). It is now `development`'s parent, so leave it unless you reset `development` first. |

**Per-preview branches.** Each Vercel preview should get its own branch, `preview/<git branch>`, created from `development`. That needs the Neon integration installed on the Vercel project (a dashboard step, see [Setup still to do](#setup-still-to-do)). Until then every preview shares `development` through the Preview `DATABASE_URL`. Either way the preview's Vercel build migrates the branch it uses before going live (ticket 21; only the `main` preview may migrate the shared `development` branch). See [`docs/operations.md`](./operations.md#deploying).

## Roles

| Role | Rights | Used by |
| --- | --- | --- |
| `neondb_owner` | Owns the database and its tables | Migrations only (ticket 03). Never set as the app's `DATABASE_URL`. |
| `climateshield_app` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` on tables in `public` owned by `neondb_owner` (now and in future, through default privileges), except `dataset_promotions`, an audit log it may only read and add to (migration 0003), and the dataset tables (`dataset_versions` and the tables keyed by it), which it may only read and add to, plus `UPDATE` on `dataset_versions.is_live` and `promoted_at` for `db:promote` (migration 0004); `SELECT` on `neon_auth.user.id` (migration 0002, re-applied by every `db:migrate` so it appears once Neon Auth is set up); sequence usage. Not a superuser; cannot create tables, databases or roles. | The app (`DATABASE_URL`). |

Each branch has its own `climateshield_app` password, so a leaked development credential cannot reach production.

## Connecting

The app uses Drizzle ORM over the Neon serverless HTTP driver (`lib/server/db.ts`). Every query is one HTTPS request, so serverless functions need no connection pool. Use the **pooled** host (`…-pooler…`) in connection strings.

**Cold start.** An idle compute suspends after 5 minutes. The first query after that waits while it resumes: usually under a second, sometimes a few seconds. The health check allows 10 seconds. This is one reason live results stay in the browser and only saving touches the database (architecture D12).

## Schema and migrations

The schema is defined in TypeScript in [`lib/server/schema.ts`](../lib/server/schema.ts) (Drizzle ORM). Migrations are SQL files generated from it in [`db/migrations/`](../db/migrations/). The ER diagram is in [`architecture.md` §6.4](../architecture.md#64-database-post-mvp).

| Command | What it does |
| --- | --- |
| `npm run db:generate -- --name <what_changed>` | Writes a new migration from changes to `schema.ts`. Review the SQL before committing. |
| `npm run db:check` | Fails if `schema.ts` has changes with no migration. No database needed; CI runs it. |
| `npm run db:migrate` | Applies pending migrations to `DATABASE_MIGRATION_URL`, all in one transaction, and records them in `drizzle.__drizzle_migrations`. Then re-applies the app role's Neon Auth read grant (a no-op if already there or if Neon Auth is not set up); if that step fails, the migrations are already applied and only the grant is missing, so fix the grant and re-run. Refuses to run as `climateshield_app`. |
| `npm run db:studio` | Drizzle Studio (browse data) on `DATABASE_MIGRATION_URL`. |

`DATABASE_MIGRATION_URL` is the **owner** role (`neondb_owner`) connection string for the target branch. Use the direct host (no `-pooler`). It is only for migrations: never set it in Vercel's runtime variables or as `DATABASE_URL`.

### Where migrations have run

| Branch | Applied | How |
| --- | --- | --- |
| `development` | `0000_initial_schema`, `0001_dataset_promotions` (2 Dec 2026) | Applied through the Neon console tools (this cloud workspace cannot reach Neon directly), each in one transaction, with the same `drizzle.__drizzle_migrations` record `db:migrate` writes, so `db:migrate` sees them as applied. |
| `production` | Nothing yet | Only by the owner-approved *Migrate production database* workflow (ticket 21, [`docs/operations.md`](./operations.md#production-migrated-by-hand-with-the-owners-approval)), before the backend first takes production traffic. |
| `preview/<git branch>` | Everything on that branch's code | Automatically in each preview's Vercel build (`scripts/vercel-build.ts`), once the Neon integration and `NEON_API_KEY` are set up. |
| CI temporary Postgres | Every run, no secrets needed | The `database` job in `.github/workflows/ci.yml` starts Postgres 18 inside the runner, set up like Neon (owner role, app role with the same default privileges, a stand-in Neon Auth user table owned by its own `neon_auth` role, as on Neon), migrates twice (the second must be a no-op) and runs `tests/db` as the owner. The app role's privileges are checked, not used; the app-role import and API tests need the Neon job. |
| CI throwaway branches | Every run, once `NEON_API_KEY` is set | The `migrations` job in `.github/workflows/ci.yml` branches from production, migrates twice (the second must be a no-op), runs `tests/db`, imports the datasets twice (the second must be unchanged) and promotes them, then deletes the branch (and it expires after 2 hours regardless). |

### Expand/contract rules

A deployment can be rolled back by promoting the previous Vercel deployment (ticket 21). That only works if the **previous** app version still runs against the **new** schema. So every migration must work with both the old and the new app:

1. **Expand (any release):** add tables, nullable columns or columns with a default, new enum values, new indexes, new constraints that existing rows already satisfy. The old app ignores what it does not know.
2. **Migrate code:** ship the app version that writes and reads the new shape. Backfill data if needed, in a separate migration or script.
3. **Contract (a later release, once no deployed or rollback-candidate version uses the old shape):** drop columns or tables, rename, tighten to `NOT NULL`, change types.

Never rename or drop in the same release that stops using something. A rename is add new → copy → switch code → drop old, over at least two releases.

`tests/db/schema.test.ts` fails on `DROP`, `RENAME`, `ALTER COLUMN … TYPE` or `SET NOT NULL` in any migration. A real contract migration is added to its `allowedContract` list in the same pull request, so breaking the rule is deliberate and reviewed.

Enum values can be added (expand) but not removed without a contract step. Removing a value from a `lib/types.ts` tuple therefore needs a contract migration too.

## Datasets

The three JSON files in `data/` are imported into the database as **dataset versions** (ticket 04, architecture D13). Code: [`lib/server/datasets.ts`](../lib/server/datasets.ts).

| Command | What it does |
| --- | --- |
| `npm run db:import -- --dry-run` | Validates the files and prints the version and checksum. No database. CI runs this. |
| `npm run db:import` | Validates, then imports into `DATABASE_URL` as a new version in one transaction. Does not make it live. |
| `npm run db:promote -- <version>` | Makes that version live and records the promotion. Without a version, lists versions and recent promotions and changes nothing. |
| `npm run db:import -- --dir <folder>` | Imports files from another folder (same three file names). |

Both commands use `DATABASE_URL`: the app role `climateshield_app` has the rights they need, so the owner role is not required. Point it at the branch you mean to change.

**Rules**

- **Bad data is never imported.** The `lib/data.ts` validators (§6.3) run before any connection: the `synthetic-demonstration` guard, D4 (no characteristic used by two hazards), ordinals 1–5 or `null`, complete intervention upgrade tables, provisional risk bands covering 0–100, approximate town-centre coordinates. A field with no database column is rejected too, so nothing is silently dropped. Rejected means nothing was written.
- **One version per content.** The checksum is SHA-256 of exactly what is stored. Importing unchanged data prints `Unchanged` and writes nothing.
- **Bump `meta.version` in `data/climate-scenarios.json` for any data change**, in any of the three files. It is the dataset version. Changed data under an existing version is refused.
- **Versions are never edited or deleted.** Saved assessments reference the version they used (`RESTRICT`), and the app role cannot `UPDATE`, `DELETE` or `TRUNCATE` any dataset table (migration 0004). The one exception is `dataset_versions.is_live` and `promoted_at`, which `db:promote` must change. Known limit: the app role could therefore switch the live version without a `dataset_promotions` row; only `promoteDataset` writes `is_live`, and it always logs.
- **One live version.** New saves and the reference-data API read the live version (`getLiveDataset`); existing assessments keep theirs. Promoting is logged in `dataset_promotions` with `PROMOTED_BY` (or your OS user name) and the database role. **To roll data back, promote the previous version.**

**Typical release of a data change**

```bash
npm run db:import -- --dry-run
```

```bash
npm run db:import
```

```bash
PROMOTED_BY="your name" npm run db:promote -- 0.3.0
```

Run them against `development` first, check a preview, then against `production`.

### Where datasets are imported

| Branch | Versions | Live | How |
| --- | --- | --- | --- |
| `development` | `0.2.0` (checksum `c8cd0eb6…`) | `0.2.0` (2 Dec 2026) | The rows `db:import` writes, applied through the Neon console tools in one transaction and checked identical to a local `db:import`; promotion recorded in `dataset_promotions`. |
| `production` | None | None | With the first backend release (ticket 21), after migrating. |

## Restore (point-in-time)

Neon keeps 6 hours of history on the current plan. That is accepted for now; **revisit before real user data is stored** (architecture §16.3).

### Runbook

1. Pick the timestamp (UTC) just **before** the damage.
2. Restore the branch to its own history, keeping the current state as a backup branch:
   - Console: Branches → the branch → **Restore** → *From history* → pick the time → keep **Preserve under name**.
   - API: `POST /projects/{project_id}/branches/{branch_id}/restore` with `{"source_branch_id": "<same branch id>", "source_timestamp": "<UTC time>", "preserve_under_name": "<branch>-before-restore"}`.
3. The branch keeps its id, endpoint and connection strings, so no environment variables change. Open connections drop and reconnect.
4. Verify the data, then check `GET /api/v1/health` on a deployment that uses the branch.
5. Delete the preserved backup branch once you are sure; until then it counts towards the 10-branch limit.

### Drill, 2 December 2026 (development)

1. 11:10:44Z: created `restore_drill` and inserted one row.
2. Dropped the table (the simulated accident).
3. Restored `development` to 11:10:50Z, preserving the old state as `development-before-restore-drill`. The restore was ready in about a second.
4. The table and row were back. `climateshield_app` could still log in, read the row, and still could not create tables.
5. Dropped `restore_drill` so migrations start from an empty schema.

## Setup still to do

These need the project owner's dashboards and cannot be done from the repository:

1. **Neon API key for CI.** Create an API key in the Neon console. In GitHub (Settings → Secrets and variables → Actions), add it as the secret `NEON_API_KEY` and add the variable `NEON_PROJECT_ID` = `cold-pond-62414664`. CI uses them to create and delete throwaway test branches; only those two steps see the key. Use a key that is only for CI (not a personal key) so it can be revoked on its own.
2. **Per-preview database branches.** Install the Neon integration on the Vercel project `climateshield-bim-mockups` (Vercel → Integrations → Neon), link project `cold-pond-62414664`, create preview branches from `development`, connect as `climateshield_app`, and enable deleting a branch when its Git branch is deleted (the free plan allows 10 branches). It then sets `DATABASE_URL` per preview.
3. **Production in Vercel.** `DATABASE_URL` is set for Preview and Development only. Add the `production` branch's `climateshield_app` URL to the Production environment when the backend is ready to ship from `main`. The demo on `demo` does not read it.
