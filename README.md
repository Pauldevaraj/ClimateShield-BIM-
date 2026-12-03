# ClimateShield BIM

BIM-enabled climate risk screening for resilient federal building projects in Malaysia: a proof-of-concept web app for the January 2027 capstone demonstration.

> **Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.**

Planners, architects and engineers (KKR, JKR and design teams) pick a location, building type, design lifespan and climate horizon, and enter five simplified BIM-related building characteristics. The app then:

- scores five hazards (extreme rainfall, flooding, extreme heat, humidity, strong winds) as `severity × exposure × vulnerability`, scaled to 0–100;
- shows the calculation behind every score and the overall screening priority, which is the highest hazard score and never an average;
- compares the same building across the 2026 baseline and the 2030, 2050 and 2075 horizons;
- ranks design interventions for technical review and shows an illustrative before/after with climate assumptions held constant.

All data is synthetic and stored as local JSON. The MVP has no backend, database, authentication or paid API. The approved post-MVP backend ([`architecture.md` §16](./architecture.md#16-post-mvp-approval-and-rollout), [`tickets/`](./tickets/README.md)) is being added on `main`; live results still run entirely in the browser.

## Documents

- [`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md): scope and acceptance criteria
- [`architecture.md`](./architecture.md): architecture, data model, methodology and decisions

## Local setup

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The page loads a prefilled demonstration project; **Reset to demonstration project** restores it.

### Environment variables

The server reads its configuration from environment variables (`lib/server/config.ts`). Copy the example file once:

```bash
cp .env.example .env.local
```

`.env.local` is gitignored; never commit real values.

| Variable | Required | Values | Purpose |
| --- | --- | --- | --- |
| `APP_ENV` | Yes | `development`, `preview`, `production`, `test` | Which deployment this is. Reported by the health endpoint. |
| `DATABASE_URL` | Yes | `postgresql://…` | Neon connection string for the `climateshield_app` role. Secret. |
| `VERCEL_GIT_COMMIT_SHA` | No | Set by Vercel | Commit reported by the health endpoint. |
| `NEON_AUTH_BASE_URL` | For accounts | Neon Auth URL of the branch | Sign-in (ticket 13). Without it and the cookie secret, accounts are off and saving stays anonymous. Not secret. |
| `NEON_AUTH_COOKIE_SECRET` | For accounts | 32+ random characters | Signs the session cookie. Secret. |
| `CRON_SECRET` | Production | 32+ random characters | Bearer token Vercel Cron sends to the daily deletion job; without it the job is a 404. Secret. |
| `NEON_API_KEY` | Vercel Preview builds only | Neon API key | Lets a preview's build migrate its own database branch (`npm run vercel:build`, [`docs/operations.md`](./docs/operations.md)). Secret; not needed locally. |

If a required variable is missing or invalid, `npm run dev` and `npm run start` stop immediately with a message naming the variable. `npm run build` needs no variables.

### Getting a development database connection

The database is Neon Postgres in Singapore; [`docs/database.md`](./docs/database.md) has the branches, roles, restore runbook and cold-start notes. Local development uses the `development` branch, never `production`.

- **With Vercel access:** link the project once (`npx vercel link`, project `climateshield-bim-mockups`), then pull the Development variables:

  ```bash
  npx vercel env pull .env.local
  ```

- **Without Vercel access:** ask the project owner for the `development` branch's `climateshield_app` connection string and put it in `.env.local`.

`GET /api/v1/health` shows `"database": { "status": "ok" }` when the connection works.

### Running the API locally

API endpoints live under `app/api/v1/` and run on the server; the page itself stays statically prerendered. With `npm run dev` running:

```bash
curl http://localhost:3000/api/v1/health
```

```json
{ "data": { "status": "ok", "appVersion": "0.1.0", "environment": "development", "commit": null,
            "dataset": { "version": "0.2.0", "source": "bundled" },
            "database": { "status": "ok", "latencyMs": 42 }, "time": "…" } }
```

`GET /api/v1/reference-data` returns the live dataset version (labels, options, rules, bands, climate values with nulls, provenance and assumptions) with its checksum as `ETag`; `?version=0.2.0` returns an older one. The page loads it on start and falls back to the copy bundled with the app if it fails.

If the database does not answer within 10 seconds, health returns **503** with `"status": "degraded"` and `"database": { "status": "unreachable" }`.

Every response uses the same envelope: `{ "data": … }` on success, `{ "error": { "code", "message", "fields?" } }` on failure. Errors never include stack traces. Unknown `/api/*` paths return a JSON 404.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run typecheck` | TypeScript strict type check |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (scoring, bands, missing data, aggregation, interventions) |
| `npm run build` | Production build. Also validates the JSON datasets, so bad data fails the build |
| `npm run check` | All of the above, in order. CI runs this on every push and pull request |
| `npm run db:generate -- --name <change>` | Writes a migration from changes to `lib/server/schema.ts` |
| `npm run db:check` | Fails if the schema has changes with no migration. CI runs this |
| `npm run db:migrate` | Applies migrations to `DATABASE_MIGRATION_URL` (owner role). See [`docs/database.md`](./docs/database.md) |
| `npm run db:import` | Validates `data/*.json` and imports it into `DATABASE_URL` as a new dataset version; unchanged data is not imported twice. `-- --dry-run` validates only, with no database (CI runs this). See [`docs/database.md`](./docs/database.md#datasets) |
| `npm run db:promote -- <version>` | Makes an imported dataset version live and records who did it. With no version, lists versions and recent promotions |
| `npm run audit:prod` | Fails on a high or critical advisory in a production dependency. CI runs this |
| `npm run api:docs` | Regenerates [`docs/openapi.json`](./docs/openapi.json) from `lib/server/api-contract.ts`. A test fails if the committed file is out of date |
| `npm run firewall:apply` | Applies the rate-limit rules in `security/firewall-rules.json` to the Vercel Firewall (`-- --dry-run` to preview). See [`docs/security.md`](./docs/security.md) |
| `npm run smoke:api` | After a build: checks the server refuses to start without its required variables, and that `GET /api/v1/health` answers. With `SMOKE_DATABASE_URL` set it expects 200 from a real database; without it, a clean 503. CI runs this after `check` |
| `npm run vercel:build` | Vercel's build command (`vercel.json`): on a preview, migrates the database branch the preview uses, imports and promotes the datasets, then builds. Elsewhere it only builds. See [`docs/operations.md`](./docs/operations.md) |
| `npm run health:check -- <url>` | Checks `GET /api/v1/health` on a deployment (3 attempts). The scheduled *Health check* workflow runs it every 15 minutes |

## Project structure

```text
app/          layout, page, theme (Tailwind v4); api/v1/ route handlers (server only)
components/   ClimateShieldApp (state owner), form, dashboard, chart, recommendations, assumptions
lib/          types, risk engine, recommendations, data loading and validation, demo project
lib/server/   server-only: typed config, API response envelope, database client, schema.ts
db/migrations/ SQL migrations generated from lib/server/schema.ts
docs/         database.md (Neon branches, roles, restore runbook), operations.md (deploy, rollback, monitoring), security.md (API protection), openapi.json (API description, generated)
security/     firewall-rules.json (Vercel Firewall rate limits)
proxy.ts       same-origin guard for /api/* writes
instrumentation.ts  validates configuration when the server starts
data/         climate-scenarios.json, vulnerability-rules.json, intervention-rules.json (synthetic)
tests/        unit tests; tests/api/ for the API; tests/db/ for the schema (*.db.test.ts need TEST_DATABASE_URL)
scripts/      smoke-api.mjs (built-server smoke test), db-migrate.ts, db-check-migrations.mjs, vercel-build.ts, health-check.mjs
```

## Deployment

The January 2027 demo is frozen on the `demo` branch and is the only branch Vercel builds for production ([`architecture.md` §16.2](./architecture.md#162-protecting-the-january-2027-demo)). `main` and pull requests get preview deployments.

Preview deployments need `APP_ENV=preview` and `DATABASE_URL` set in the Vercel project (Settings → Environment Variables, Preview). Both are set; without them the API refuses to start. Vercel Functions run in Singapore (`sin1`).

Deploying, rolling back and monitoring the backend: [`docs/operations.md`](./docs/operations.md). Previews migrate their own database branch during the build; the production database is migrated only by an owner-approved GitHub workflow. API errors are logged with a request id (returned as `X-Request-Id`) in Vercel's logs, and a GitHub Actions health check opens an `incident` issue when the API is down.

## Screen mockups

`mockup/` is a standalone static site containing the eight designed screens: an index page plus one HTML file per screen. It has no build step and no dependency on the app. To deploy it as its own Vercel project, set **Root Directory** to `mockup` and **Framework Preset** to *Other*.

## Limitations

Scores are illustrative ordinal indices, not probabilities or validated engineering thresholds. Climate values are invented for demonstration and are not MetMalaysia, JPS/DID, NAHRIM or JKR data; those bodies are listed only as potential future validation sources. Locations, building types, bands and aggregation rules are proposed defaults that need stakeholder review and technical validation before any operational use.
