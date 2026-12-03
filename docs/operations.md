# Operations: deploy, roll back, monitor

Ticket 21 (issue #23). Architecture: [§12.3](../architecture.md#123-post-mvp-pipeline-rollback-and-operations). Database details and the point-in-time restore runbook: [`docs/database.md`](./database.md).

> **The demo is not part of this.** The January 2027 demo deploys from the `demo` branch, which has no backend, no database, no `vercel.json` and none of the scripts below (architecture §16.2). Nothing in this document changes it. The Vercel *Ignored Build Step* still skips every production build that is not from `demo`.

## Where things run

| What | Where | Database |
| --- | --- | --- |
| The demo | Vercel production, branch `demo` | None |
| Backend from `main` | Vercel preview, `https://climateshield-bim-mockups-git-main-paul-bd79.vercel.app` | Neon `development` |
| Pull-request previews | Vercel preview per branch | Neon `preview/<git branch>`, one per preview (once the Neon integration is installed; until then they share `development`) |
| Production backend | Not yet. When to switch Vercel's production branch from `demo` to `main` is the project owner's decision, after the demo. | Neon `production`, migrated only by the gated workflow |

## Deploying

### Previews: migrated automatically before they take traffic

`vercel.json` sets the build command to `npm run vercel:build` ([`scripts/vercel-build.ts`](../scripts/vercel-build.ts)). On a **preview** build it:

1. finds the Neon branch that this preview's own `DATABASE_URL` points at (through the Neon API, with `NEON_API_KEY`);
2. refuses if that is `production` (or any default or protected branch);
3. fetches that branch's owner-role connection string (never printed) and runs `npm run db:migrate`;
4. runs `npm run db:import` and `npm run db:promote -- <bundled version>` as the app role, so the preview's live dataset matches its code;
5. runs `next build`.

If any step fails, the build fails and the preview never goes live. The rules (with tests in `tests/scripts/preview-db.test.ts`):

| The preview's `DATABASE_URL` points at | Result |
| --- | --- |
| `preview/<git branch>` (its own branch) | Migrated |
| `development` | Migrated only by the `main` preview. Other previews skip with a warning (unmerged migrations never reach the shared branch). |
| `production`, or any default or protected branch | Build fails |
| Anything else | Build fails |

Without `NEON_API_KEY` in Vercel's Preview environment, the database step is skipped with a message and previews only build.

### Production: migrated by hand, with the owner's approval

The **Migrate production database** workflow (`.github/workflows/migrate-production.yml`) is the only thing that migrates the Neon `production` branch:

1. GitHub → Actions → *Migrate production database* → *Run workflow* on `main`.
2. Type `migrate production`. Optionally give the dataset version to import and promote (it must match `data/climate-scenarios.json` on `main`).
3. The project owner approves the run (GitHub Environment `production-database`).
4. Run it **before** a backend release takes production traffic. Because migrations are expand-only (next section), the version still serving keeps working.

### Expand/contract: why the previous version is always a safe rollback

Full rules: [`docs/database.md` § Expand/contract rules](./database.md#expandcontract-rules). In short:

- A release may only **add**: tables, nullable or defaulted columns, enum values, indexes, constraints existing rows already meet. The previous app version ignores what it does not know.
- **Removing or changing** (drop, rename, type change, `NOT NULL`) is a *contract* migration. It ships at least **one release after** the code stopped using the old shape, so every rollback candidate still works. `tests/db/schema.test.ts` fails on any contract statement that is not deliberately listed in `allowedContract`.
- Before listing a contract migration, check that no deployment you might roll back to still uses the old shape.

## Rolling back

Work down the list. Stop as soon as the problem is fixed.

### 1. App: go back to the previous deployment

Safe at any time because of expand/contract.

- **Production backend** (once it exists): Vercel → project → Deployments → the last good production deployment → **⋯ → Instant Rollback** (or *Promote*). Takes seconds; no build.
- **A preview, or `main` while it is preview-only:** Vercel → Deployments → the last good deployment for the branch → **⋯ → Redeploy**, or `git revert` the bad commit and push (a new build, migrated as above).
- Check: `GET /api/v1/health` on the deployment returns 200 with `"status":"ok"` and the expected `commit`.

Rolling the app back never rolls the schema back. That is intended: the old version runs on the new schema.

### 2. Data: promote the previous dataset version

When a dataset change is wrong (scores look wrong, but the code is fine):

```bash
npm run db:promote
```

lists versions and recent promotions. Then, with `DATABASE_URL` pointing at the branch to fix:

```bash
PROMOTED_BY="your name" npm run db:promote -- <previous version>
```

New saves use that version straight away. Saved assessments keep the version they were calculated with. Nothing is deleted. Details: [`docs/database.md` § Datasets](./database.md#datasets).

### 3. Database: point-in-time restore (last resort)

Only for damaged or lost data (a bad backfill, a mistaken delete). It rewinds **everything** on the branch, including saves made after the chosen time. Neon keeps 6 hours of history on the current plan. Follow [`docs/database.md` § Restore](./database.md#restore-point-in-time): restore the branch to a time just before the damage, preserving the current state under a backup name, then check health.

### Rehearsal

The rollback is rehearsed once on a preview (acceptance criterion of ticket 21) after the setup below is done, and the result recorded here:

| Step | Result |
| --- | --- |
| Preview A deployed and healthy on its own branch | *pending* |
| Expand migration shipped as preview B; A redeployed on the migrated branch and still healthy | *pending* |
| Previous dataset version promoted on the preview branch | *pending* |
| Preview branch restored to a point in time | *pending* |

## Monitoring (Vercel built-in only, architecture §16.3)

### Server logs

- Every API request writes one JSON line: `level`, `msg` (`api request`), `requestId`, `method`, `path` (no query string), `status`, `durationMs`.
- Unhandled errors write `api unhandled error` with the same `requestId`, the error name, the first line of each message in the cause chain and the top 5 stack frames.
- The request id is the id Vercel's own logs use for the request (the last part of `x-vercel-id`, e.g. `kk552-1796276139334-bff90acf088b`) and is returned to the browser as **`X-Request-Id`**. Paste it into Vercel → project → **Logs** search.
- Personal data stays out: request bodies, query strings, headers and IP addresses are never logged, and every logged string is scrubbed of e-mail addresses, IP addresses, connection strings, bearer tokens and secret-looking query parameters (`lib/server/log.ts`, tested in `tests/api/log.test.ts`).
- Retention: on the Hobby plan Vercel keeps runtime logs for about **1 hour**, and log drains need a paid plan. Logs are for spotting and diagnosing problems as they happen, not a long-term record.

### Browser errors

Uncaught errors and unhandled promise rejections in the page are sent to `POST /api/v1/client-errors` (`components/error-reporter.tsx`), at most 5 per page load, and logged as `browser error` warnings. Only the message, the script path and position, and the page path are sent: no query string, inputs or user details. Bodies over 4 KB are refused.

### Checking that errors reach the logs

On a preview (or locally), open `/api/v1/diagnostics/error`. It throws a `ForcedDiagnosticError` whose message contains a fake e-mail and IP address, and answers 500 with an `X-Request-Id`. In Vercel → Logs, search for that request id: the error line should appear within a minute with `<email> <ip>` in place of the fake data. On production the route is a plain 404.

### Health check and alerts

- The **Health check** workflow (`.github/workflows/health.yml`) calls `GET /api/v1/health` on the backend deployment every 15 minutes (the `HEALTH_CHECK_URL` repository variable, default the `main` preview). Healthy = HTTP 200 and `"status":"ok"` (the database answered). Three attempts, 20 seconds apart, so one Neon cold start does not raise an alert.
- **Down:** it opens an issue titled *Health check failing: /api/v1/health* with the label `incident` (or comments on the open one), and the run fails, so GitHub e-mails about it too.
- **Healthy again:** it comments on that issue and closes it.
- **Rehearse:** Actions → *Health check* → *Run workflow* with **simulate_down** ticked. It opens a clearly marked rehearsal issue; the next scheduled healthy run closes it.
- GitHub may delay scheduled runs by several minutes at busy times, and turns off schedules in repositories with no activity for 60 days.

#### When the health-check alert fires

1. Open the failing run: the summary line gives the HTTP status, the database status and the request id.
2. `database unreachable`: check the [Neon status page](https://neonstatus.com) and the Neon console (project `cold-pond-62414664` → Monitoring). A suspended compute normally wakes on its own; a cold start alone does not fail three attempts.
3. HTTP 5xx or no answer: Vercel → Logs, filter by error level around the time, or search the request id. If a deployment just went out, roll back the app (step 1 above).
4. When it is fixed, the next scheduled run closes the issue, or run the workflow by hand.

### Dashboard (where to look)

| Question | Where |
| --- | --- |
| Request rate, error rate, latency per route (including save, once ticket 07 ships) | Vercel → project → **Observability** (Vercel Functions, filtered by route) |
| Individual errors and their request ids | Vercel → project → **Logs**, level *Error* |
| Database connections, compute and query load | Neon console → project → **Monitoring** |
| Is it up now? | `GET /api/v1/health`, and the latest *Health check* run in GitHub Actions |

### Not yet done

- **5xx/429 spike alert.** Agreed design: the scheduled workflow reads recent runtime logs through the Vercel API with a read-only `VERCEL_TOKEN` and alerts above a threshold. Not built yet: it needs the token to test against the real API, and 429s only exist once ticket 20 (rate limits) is on `main`. Until then, watch the error rate in Observability.

## Setup (project owner)

| Step | Where | Status |
| --- | --- | --- |
| Install the Neon integration on `climateshield-bim-mockups`, linked to `cold-pond-62414664`: preview branches from `development`, role `climateshield_app`, delete a branch when its Git branch is deleted | Vercel → Integrations → Neon | To do |
| `NEON_API_KEY` (Neon API key, project-scoped if your plan offers it) in Vercel, **Preview only**. Optional `NEON_PROJECT_ID` (defaults to `cold-pond-62414664`). | Vercel → Settings → Environment Variables | To do |
| `NEON_API_KEY` secret and `NEON_PROJECT_ID` variable in GitHub Actions | GitHub → Settings → Secrets and variables → Actions | Check (also used by CI) |
| GitHub Environment `production-database` with yourself as required reviewer, holding (or inheriting) `NEON_API_KEY` | GitHub → Settings → Environments | To do |
| Optional `HEALTH_CHECK_URL` variable if the backend moves | GitHub → Settings → Secrets and variables → Actions → Variables | Optional |
