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

**Per-preview branches.** Each Vercel preview should get its own branch created from `development`. That needs the Neon integration installed on the Vercel project (a dashboard step, see [Setup still to do](#setup-still-to-do)). Until then every preview shares `development` through the Preview `DATABASE_URL`.

## Roles

| Role | Rights | Used by |
| --- | --- | --- |
| `neondb_owner` | Owns the database and its tables | Migrations only (ticket 03). Never set as the app's `DATABASE_URL`. |
| `climateshield_app` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` on tables in `public` owned by `neondb_owner` (now and in future, through default privileges); sequence usage. Not a superuser; cannot create tables, databases or roles. | The app (`DATABASE_URL`). |

Each branch has its own `climateshield_app` password, so a leaked development credential cannot reach production.

## Connecting

The app uses Drizzle ORM over the Neon serverless HTTP driver (`lib/server/db.ts`). Every query is one HTTPS request, so serverless functions need no connection pool. Use the **pooled** host (`…-pooler…`) in connection strings.

**Cold start.** An idle compute suspends after 5 minutes. The first query after that waits while it resumes: usually under a second, sometimes a few seconds. The health check allows 10 seconds. This is one reason live results stay in the browser and only saving touches the database (architecture D12).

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

1. **Neon API key for CI.** Create an API key in the Neon console. In GitHub (Settings → Secrets and variables → Actions), add it as the secret `NEON_API_KEY` and add the variable `NEON_PROJECT_ID` = `cold-pond-62414664`. Ticket 06 uses them to create and delete throwaway test branches.
2. **Per-preview database branches.** Install the Neon integration on the Vercel project `climateshield-bim-mockups` (Vercel → Integrations → Neon), link project `cold-pond-62414664`, create preview branches from `development`, connect as `climateshield_app`, and enable deleting a branch when its Git branch is deleted (the free plan allows 10 branches). It then sets `DATABASE_URL` per preview.
3. **Production in Vercel.** `DATABASE_URL` is set for Preview and Development only. Add the `production` branch's `climateshield_app` URL to the Production environment when the backend is ready to ship from `main`. The demo on `demo` does not read it.
