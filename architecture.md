# ClimateShield BIM — Architecture

**Scope:** MVP proof of concept described in [`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md), plus the post-MVP backend in [`tickets/`](./tickets/README.md)
**Target:** January 2027 demonstration (MVP); post-MVP backend after approval (§16)
**Numbering:** GitHub issue numbers (#3–#23, #31) and ticket file numbers (`tickets/01`–`23`) differ: issue #N is ticket N−2 for tickets 01–21 (for example ticket 13, accounts, is issue #15). This document uses issue numbers unless it says "ticket".

**Status of this document:** describes two things:

1. **The MVP as built.** Sections without a *Post-MVP* label describe the code in the repository today and what runs in production (see [§13 Implementation status](#13-implementation-status)).
2. **The post-MVP target architecture.** Subsections labelled **Post-MVP** describe the backend, database and features planned in [`tickets/`](./tickets/README.md) (GitHub issues #3–#23). Decisions D12–D14 (§14) govern them. It is being built ticket by ticket; each ticket file shows which acceptance criteria are done. Approval and the demo freeze are recorded in [§16](#16-post-mvp-approval-and-rollout).

> Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.

---

## 0. Architecture on one page

The short version, for anyone (or any AI agent) about to build. Sections 1–16 hold the detail; if this page and a later section disagree, the later section wins and this page needs fixing.

### 0.1 Parts and where they run

```mermaid
flowchart LR
  subgraph B["BROWSER (untrusted: nothing here is a security control)"]
    ui["One page: form, dashboard,<br/>chart, interventions"]
    eng1["lib/ engine<br/>(live results, offline)"]
    snap["Bundled dataset snapshot"]
  end
  subgraph S["SERVER: Vercel Functions, Singapore sin1"]
    api["/api/v1/* route handlers"]
    eng2["lib/ engine<br/>(same code, runs on save)"]
  end
  db[("Neon Postgres 18<br/>Singapore ap-southeast-1")]
  auth["Neon Auth<br/>(#15, not built)"]
  logs["Vercel logs + observability"]
  gh["GitHub: code, CI,<br/>15-min health check"]

  ui --> eng1
  eng1 --> snap
  ui -- "reference data, save, load" --> api
  api --> eng2
  api --> db
  api -.-> auth
  api --> logs
  gh -- "PR → CI → preview → merge" --> S
```

**Region:** server and database are both in Singapore, the closest region to Malaysia and next to each other (§16.2, §16.3). Static files are served worldwide from Vercel's CDN.

**Environments:** three, each with its own secrets. `development` (local `.env.local`, Neon `development` branch), `preview` (one Neon branch per pull request), `production` (Neon `production` branch). The `demo` branch is a fourth deployment with no backend at all (§16.2).

### 0.2 Pages

| Page | Runs where | Status |
| --- | --- | --- |
| `/` screening page: form, overall priority, five hazard cards, score explanation, scenario chart, interventions with before/after, assumptions, persistent notice. Desktop and mobile layouts (mockup: 8 states in [`mockup/`](./mockup/index.html)) | Prerendered static HTML; all interaction in the browser | Built (MVP, frozen on `demo`) |
| Saved project view `/p/{id}` (shareable link) | Browser, reads `/api/v1/projects/:id` | Built (#9) |
| Sign in, sign up, reset password, account, privacy notice | Browser + Neon Auth | Planned (#15) |
| My projects `/projects` | Browser, reads `/api/v1/projects`; rename, duplicate, delete | Built (#16) |
| IFC upload and "check extracted attributes" | Browser upload; parsing on the server | Planned (#17) |
| Map location picker (dropdown stays as the offline alternative) | Browser, `components/location-map.tsx`; pins from reference-data coordinates, no server lookup | Built (#19) |

New screens get a mockup and sign-off before they are built (tickets #15–#19).

### 0.3 Server routes

| Route | Purpose | Status |
| --- | --- | --- |
| `GET /api/v1/health` | Status, version, dataset version, database check | Built (#3, #4) |
| `POST /api/v1/client-errors` | Browser errors into the server logs | Built (#23) |
| `GET /api/v1/diagnostics/error` | Forced error for monitoring checks; 404 in production | Built (#23) |
| `/api/*` (anything else) | JSON 404 envelope | Built (#3) |
| `GET /api/v1/reference-data[?version=]` | Live (or older) dataset for the browser | Built (#21) |
| `POST /api/v1/projects`, `GET/PUT/DELETE /api/v1/projects/:id` | Save runs the engine on the server and stores the snapshot. With accounts on, saving needs sign-in and an owned project is its owner's only (anyone else 404) | Built (#9, #15) |
| `GET /api/v1/projects` | Signed-in user's own projects only, paged and sorted; anonymous projects are never listed | Built (#16) |
| `PATCH /api/v1/projects/:id` | Rename (same rights as PUT); the stored result is not recalculated | Built (#16) |
| `POST /api/v1/projects/:id/duplicate` | Copy your own project with its stored result as "Copy of …" | Built (#16) |
| `POST /api/v1/projects/:id/claim` | Move an anonymous project into the signed-in account, proven by its edit token | Built (#15) |
| `DELETE /api/v1/account` | Delete the signed-in account (Neon Auth), then its projects | Built (#15) |
| `/api/auth/*` | Neon Auth's own API (sign-up, sign-in, sign-out, password reset) proxied for a first-party cookie; 12-character password rule enforced here | Built (#15) |
| Duplicate a project | Project list | Planned (#16) |
| IFC upload token, job status, confirm extracted values | Owner-only; another user's job is 404 | Planned (#17) |
| `GET /api/v1/jobs/retention` | Daily deletion job (anonymous projects after 12 months, deleted accounts' projects), called by Vercel Cron with `CRON_SECRET`; 404 otherwise. Runs once production deploys from `main` (ticket 23) | Built (#15) |
| Other `/api/v1/jobs/*` | Scheduled retries (IFC jobs), same secret rule | Planned (#17, ticket 23) |
| `GET /api/v1/assessments/:id/report.pdf` | PDF from the stored snapshot and that assessment's dataset version (`lib/report.ts`, `lib/server/report-pdf.tsx`); same read rule as its project | Built (#18) |

Exact paths for the planned routes are fixed in their tickets, and added here when each ticket lands (§17.9). Every route returns `{ data }` or `{ error: { code, message, fields? } }` (§4.1).

### 0.4 Tables

Neon Postgres, schema in [`lib/server/schema.ts`](./lib/server/schema.ts), full diagram in §6.4.

- **Reference data, versioned (built, #5, #6):** `dataset_versions` (one live), `hazards`, `horizons`, `locations`, `exposure_values`, `severity_values`, `characteristics`, `characteristic_options`, `hazard_characteristics`, `building_types`, `intervention_rules`, `risk_bands`, `dataset_promotions`.
- **User data (built, used from #9):** `projects` (random UUID, `owner_id` empty until accounts), `assessments` (stored result snapshot plus the dataset version it used).
- **Accounts (built, #15):** Neon Auth's own tables (`neon_auth` schema) in the same database; the app role may read only `neon_auth.user.id` (migration 0002).
- **Upload jobs (planned, #17):** one row per IFC upload: status, attempts, error, extracted attributes; the file itself lives in Vercel Blob until parsed.

### 0.5 Outside services

All approved in §16.3. Nothing else may be added without the owner's OK (house rule 7).

| Service | Job | Called from |
| --- | --- | --- |
| Vercel | Hosting, CDN, functions, previews, firewall rate limits, logs | n/a (platform) |
| Neon | Postgres database, branches per preview, point-in-time restore | Server only |
| Neon Auth | Sign-in (#15) | Server, plus its sign-in screens |
| Vercel Blob (private, Singapore) | IFC upload storage (#17) | Server issues a short-lived upload token; the browser uploads the file directly (client upload); only the server reads it |
| Resend (SMTP, via Neon Auth) | Password-reset email, before accounts launch (#15) | Neon Auth only |
| GitHub | Source of truth, CI, scheduled health check, incident issues | n/a |

No paid API, no AI service, no live weather or climate feed. MetMalaysia, JPS/DID, NAHRIM and JKR are potential future validation sources only, never connected.

### 0.6 Rules that must run on the server

The browser computes live results for speed, but nothing it sends is trusted:

1. **Input validation** with the shared Zod schema (`lib/schema.ts`) on every write; bad input gets a 422 with field errors and nothing is written.
2. **The stored result is recalculated on the server** with the live dataset; a score sent by the browser is never stored (D12).
3. **Ownership:** an anonymous project is edited only with its secret edit token; after accounts, only by its owner. Another user's project returns 404, not 403, so nobody can tell it exists (D14; decided 3 December 2026; applies to every project, assessment, PDF and upload-job route).
4. **Rate and size limits** on every endpoint: 429 and 413 (#22).
5. **Dataset validation** (synthetic label, 1–5 or `NULL`, no double counting) before any import is written; only a promoted version is live (D13).
6. **Secrets** (database URLs, auth keys) live only in server environment variables, never in the browser bundle.
7. **Errors:** the user sees a plain message; the detail goes to the logs under the request id (`X-Request-Id`) with personal data removed (#3, #23).

---

## 1. Goals and constraints

The architecture exists to serve one outcome from the brief: *show, in under three minutes, how climate assumptions and building characteristics change an early design decision.* Every choice below is judged against that and against the brief's constraints.

| Driver | Architectural consequence |
| --- | --- |
| Transparent, explainable calculations | Scoring lives in **pure TypeScript functions** with no hidden state; every result carries its three inputs so the UI can show the working. |
| Deterministic synthetic data | Data is **static JSON in the repo**, versioned with the code, validated at load. No randomness, no network. |
| No database, auth, paid API or backend *(MVP only; superseded post-MVP by D12–D14)* | The app is a **single statically rendered page**; all computation runs in the browser. |
| Missing data ≠ zero risk | Results are a **discriminated union** (`available` / `unavailable`); there is no numeric value for "missing". |
| Don't count a characteristic twice | **One hazard → one characteristic** mapping, enforced by a data validator. |
| Interventions must not alter climate assumptions | Before/after comparison re-runs the **same engine with only the characteristics changed**. |
| Reliable demo, minimal scope | Small module count, no state library, no routing, no server actions. |

Explicitly **not** in the architecture (brief §10): IFC/BIM upload, 3D viewers, GIS, live weather APIs, forecasting models, AI/ML, accounts, databases, PDF export, compliance automation.

### 1.1 Post-MVP drivers

The post-MVP phase adds saving, accounts and selected features while keeping every MVP rule above. New drivers and their consequences:

| Driver | Architectural consequence |
| --- | --- |
| Save and reopen projects | Postgres database with versioned datasets, projects and stored assessment snapshots (§6.4, §8.4). |
| Keep the demo instant and offline-capable | **Hybrid calculation (D12):** live results still run in the browser; the server runs the same engine only on save. |
| Results must be traceable to the data used | Every stored assessment records its dataset version; exactly one version is live (D13). |
| Bad data must never reach users | Datasets are validated by the existing parsers **at import** instead of at build (D13). |
| Public API on a government-facing service | Rate limits, size limits, unguessable ids, security headers (D14, §12.3). |
| Personal data from accounts | Malaysia PDPA 2010: privacy notice, minimal data, retention and deletion (ticket #15). |

Brought into scope post-MVP, each with its own ticket: accounts (#15), project list (#16), IFC/BIM upload of the five attributes (#17), PDF export (#18), a map location picker for the existing five locations (#19). **Still out of scope:** 3D viewers, digital twins, nationwide GIS, live weather APIs, scientific forecasting, AI/ML, compliance automation, enterprise workflows.

---

## 2. System context

```mermaid
flowchart LR
  user["Planner / architect / engineer<br/>(KKR, JKR, design team)"]
  subgraph vercel["Vercel (static hosting + preview deployments)"]
    page["ClimateShield BIM<br/>single-page Next.js app"]
  end
  gh["GitHub<br/>source of truth"]
  future["MetMalaysia · JPS/DID · NAHRIM · JKR<br/><i>potential future validation sources —<br/>not connected, not data sources</i>"]

  user -- "browser (desktop / mobile)" --> page
  gh -- "push → build → deploy" --> vercel
  future -. "out of scope for MVP" .-> page
```

There are no runtime external dependencies. After the initial page load the app works entirely offline in the browser.

### 2.1 Post-MVP system context

```mermaid
flowchart LR
  user["Planner / architect / engineer<br/>(KKR, JKR, design team)"]
  subgraph vercel["Vercel"]
    page["Static page<br/>(live engine in browser)"]
    api["API route handlers<br/>/api/v1/*"]
  end
  db[("Neon Postgres, Singapore<br/>prod / dev / per-preview branches")]
  auth["Neon Auth<br/>(ticket #15)"]
  mon["Vercel logs and observability,<br/>health check (#23)"]
  gh["GitHub<br/>source of truth + CI"]

  user -- "browser" --> page
  page -- "reference data, save, load" --> api
  api --> db
  api -. "#15" .-> auth
  api & page --> mon
  gh -- "push → CI → migrate → deploy" --> vercel
```

Runtime dependencies become the API and the database. The page still works without them for live results: reference data falls back to a snapshot bundled at build time (§10.3), and only saving and loading need the network. The database is hosted on Neon in Singapore (AWS `ap-southeast-1`), the closest region to Malaysia (§16.3).

---

## 3. Layered architecture

The code is organised in four layers. Dependencies point **downwards only**; the domain layer never imports React, and the data files never contain logic.

```mermaid
flowchart TB
  subgraph UI["Presentation — app/, components/  (React, Tailwind, shadcn/ui, Recharts)"]
    direction LR
    app["ClimateShieldApp<br/>(state owner)"] --> form["ProjectForm"]
    app --> dash["RiskDashboard"]
    app --> chart["ScenarioChart"]
    app --> recs["Recommendations<br/>+ before/after"]
  end

  subgraph DOMAIN["Domain — lib/  (pure TypeScript, no React)"]
    direction LR
    engine["risk-engine.ts<br/>validate · score · band · aggregate"]
    rec["recommendations.ts<br/>rank · apply · compare"]
    rec --> engine
  end

  subgraph ACCESS["Data access — lib/data.ts"]
    loader["parse + validate JSON at module load<br/>export typed datasets + label helpers"]
  end

  subgraph DATA["Data — data/*.json  (synthetic, versioned)"]
    direction LR
    clim["climate-scenarios.json"]
    vul["vulnerability-rules.json"]
    int["intervention-rules.json"]
  end

  types["lib/types.ts — shared vocabulary<br/>(enumerations, input, data and result types)"]

  UI --> DOMAIN
  UI --> ACCESS
  DOMAIN -. "receives datasets as arguments" .-> ACCESS
  ACCESS --> DATA
  types --- UI
  types --- DOMAIN
  types --- ACCESS
```

**Dependency injection by argument.** Engine functions take the dataset and rule objects as parameters (`assessProject(input, dataset, rules)`) instead of importing them. That keeps them pure, lets tests pass small hand-built fixtures (including deliberately broken ones), and means a future data source only has to produce objects of the same type.

### 3.1 Post-MVP layers

The domain layer does not change. It is shared: the browser runs it for live results and the server runs it on save. What changes is where the data comes from and the new API layer.

```mermaid
flowchart TB
  subgraph UI["Presentation — app/, components/"]
    app2["ClimateShieldApp + Save / Load"]
  end
  subgraph CLIENTDATA["Browser data access — lib/reference-data.ts"]
    ref["fetch /api/v1/reference-data<br/>fallback: bundled snapshot"]
  end
  subgraph APIL["API — app/api/v1/*  (server only)"]
    routes["health · reference-data · projects<br/>validation · rate limits · auth"]
  end
  subgraph DOMAIN2["Domain — lib/  (unchanged, shared)"]
    eng2["risk-engine.ts · recommendations.ts<br/>schema.ts (shared validation)"]
  end
  subgraph REPO["Server data access — lib/server/*"]
    repos["db client · repositories<br/>dataset versions · projects · assessments"]
  end
  pg[("Postgres")]
  json["data/*.json<br/>(import source only)"]

  UI --> DOMAIN2
  UI --> CLIENTDATA
  CLIENTDATA --> APIL
  UI -- "save / load" --> APIL
  APIL --> DOMAIN2
  APIL --> REPO
  REPO --> pg
  json -- "npm run db:import (validated)" --> pg
```

Rules carried over: dependencies still point downwards, the domain layer never imports React **or** server code, and engine functions still receive data as arguments, so the browser and the server feed them the same typed objects from different sources.

---

## 4. Module map

| Path | Layer | Responsibility |
| --- | --- | --- |
| `app/layout.tsx` | UI | HTML shell, metadata, viewport. Server component. |
| `app/page.tsx` | UI | Renders `<ClimateShieldApp />`. Server component; the page is prerendered statically. |
| `app/globals.css` | UI | Tailwind v4 theme tokens (navy, teal, neutrals; risk-band colours). |
| `components/climate-shield-app.tsx` | UI | `"use client"`. Owns all interactive state and wires the domain functions to the views (see §8). |
| `components/project-form.tsx` | UI | Controlled form over a raw `FormDraft`; shows per-field errors; reset button. |
| `components/risk-dashboard.tsx` | UI | Overall screening priority, five hazard cards, per-hazard calculation breakdown, unavailable states, assumptions. |
| `components/scenario-chart.tsx` | UI | Recharts chart of each hazard's score across 2026/2030/2050/2075 for the current building. |
| `components/recommendations.tsx` | UI | Prioritised intervention list, apply toggles, before/after table and residual risk. |
| `components/risk-badge.tsx` | UI | Band indicator using **text label + 1–4 level marker + colour** (never colour alone). |
| `components/ui/*` | UI | shadcn/ui primitives (button, card, input, label, badge, native select). |
| `lib/types.ts` | Shared | Const-tuple enumerations and all domain types. Single source of the vocabulary. |
| `lib/risk-engine.ts` | Domain | Score formula, banding, vulnerability derivation, per-hazard and project assessment, horizon sweep. (Input validation moved to `lib/schema.ts` in ticket 05.) |
| `lib/recommendations.ts` | Domain | Rank recommendations, apply interventions via lookup, produce before/after comparison. |
| `lib/data.ts` | Data access | Imports the three JSON files, validates their shape, exports typed objects and label helpers. |
| `lib/demo-project.ts` | Data access | Fictional prefilled demonstration project; restored by Reset. |
| `lib/utils.ts` | UI support | `cn()` class-name helper for shadcn/ui. |
| `data/climate-scenarios.json` | Data | Per location: exposure per hazard; severity per hazard per horizon; provenance; assumptions; metadata and disclaimer. |
| `data/vulnerability-rules.json` | Data | Hazard→characteristic map, characteristic option→vulnerability lookup, building-type criticality adjustment. |
| `data/intervention-rules.json` | Data | One rule per hazard: title, explanation, assumption, and an explicit option→option upgrade table. |
| `tests/*.test.ts` | Test | Vitest unit tests for the domain and data layers. |

`vulnerability-rules.json` is an addition to the brief's suggested structure (§7). The brief requires vulnerability mappings to be stored separately from both climate data and intervention rules (§4), so it gets its own file.

### 4.1 Post-MVP module additions

Built modules are marked **(built)**; the rest are planned, with indicative paths that may change in implementation. The ticket is the source of detail.

| Path | Layer | Responsibility | Ticket |
| --- | --- | --- | --- |
| `app/api/v1/health/route.ts` **(built)** | API | Status, app version, live dataset version, database connectivity | #3, #4 |
| `app/api/[...path]/route.ts` **(built)** | API | JSON 404 envelope for unknown `/api/*` paths | #3 |
| `lib/server/api-response.ts` **(built)** | API | Shared `{ data }` / `{ error: { code, message, fields? } }` envelope; unexpected errors become a generic 500 | #3 |
| `instrumentation.ts`, `lib/server/startup.ts` **(built)** | Server | Validate configuration when the server starts; exit on error | #3 |
| `app/api/v1/reference-data/route.ts` | API | Live (or requested) dataset version for the browser | #21 |
| `app/api/v1/projects/route.ts`, `[id]/route.ts` | API | List (owner's own), create, read, update, rename, delete projects; save runs the engine and stores the snapshot | #9, #16 |
| `app/api/v1/projects/[id]/duplicate/route.ts`, `components/my-projects.tsx` | API, browser | Duplicate; the My projects page | #16 |
| `proxy.ts`, `lib/server/rate-limit.ts` | API | Security headers, rate and size limits | #22 |
| `lib/server/config.ts` **(built)** | Server | Typed environment variables, fail fast | #3 |
| `lib/server/db.ts` **(built)**, `lib/server/datasets.ts` **(built)**, `lib/server/repositories/*` | Server data access | Database client; read/write dataset versions, projects, assessments | #4, #5, #6 |
| `lib/server/schema.ts`, `db/migrations/*`, `scripts/db-migrate.ts` **(built)** | Data | Drizzle schema, generated expand/contract migrations, migration runner | #5 |
| `scripts/db-import.ts`, `scripts/db-promote.ts` **(built)** | Data | Validate and import datasets; mark one version live | #6 |
| `lib/schema.ts` | Domain | Shared input validation (Zod): `validateProjectInput`, same error shape and messages; `lib/server/project-input.ts` uses it for the API | #7 **(built)** |
| `lib/reference-data.ts` | Browser data access | Load reference data; fall back to the bundled snapshot | #21 |
| `app/api/v1/client-errors/route.ts`, `app/api/v1/diagnostics/error/route.ts`, `lib/server/log.ts`, `lib/server/client-errors.ts` **(built)** | API | Browser error reporting, forced-error monitoring check (not in production), structured logs with request ids and personal data removed | #23 |
| `tests/api/*` | Test | Integration, contract and parity tests | #8 |

`lib/data.ts` keeps its parsers (used by the import script and to build the bundled snapshot). Components stop importing `data/*.json` directly and read reference data instead.

---

## 5. Domain model

### 5.1 Enumerations

Defined once in `lib/types.ts` as `as const` tuples, so the same list drives TypeScript types, runtime validation, form options and iteration order.

| Enumeration | Values |
| --- | --- |
| `LOCATION_IDS` | `shah-alam`, `putrajaya`, `kota-bharu`, `johor-bahru`, `george-town` |
| `BUILDING_TYPES` | `government-office`, `school`, `healthcare-facility` |
| `HAZARD_IDS` (fixed order, also the tie-breaker) | `extreme-rainfall`, `flooding`, `extreme-heat`, `humidity`, `strong-winds` |
| `HORIZONS` | `2026` (illustrative baseline), `2030`, `2050`, `2075` |
| `DESIGN_LIFESPANS` | `25`, `50`, `75` years |
| `CHARACTERISTIC_IDS` | `floorElevation`, `drainageAdequacy`, `roofWindResistance`, `thermalEnvelope`, `moistureResistance` |
| `Ordinal` | `1 \| 2 \| 3 \| 4 \| 5` |

### 5.2 Core types

```mermaid
classDiagram
  class ProjectInput {
    projectName: string
    location: LocationId
    buildingType: BuildingType
    designLifespan: DesignLifespan
    horizon: Horizon
    characteristics: Record~CharacteristicId, optionId~
  }
  class Assessment {
    input: ProjectInput
    hazards: HazardResult[5]
    overall: OverallPriority
  }
  class AvailableHazardResult {
    status = "available"
    hazard, severity, exposure, vulnerability
    rawRisk: 1..125
    score: 0..100
    band: RiskBand
    characteristic, characteristicOption
  }
  class UnavailableHazardResult {
    status = "unavailable"
    hazard
    missing: (severity|exposure|vulnerability)[]
  }
  class OverallPriority {
    status: available | unavailable
    hazard, score, band
    partial: boolean
  }
  class Recommendation {
    rank, hazard, score, band
    rule: InterventionRule
    currentOption, proposedOption
    canImprove: boolean
    vulnerabilityBefore, vulnerabilityAfter
    blockedReason
  }
  Assessment --> ProjectInput
  Assessment --> "5" AvailableHazardResult : or
  Assessment --> "5" UnavailableHazardResult : or
  Assessment --> OverallPriority
  Recommendation ..> AvailableHazardResult : derived from
```

**Unavailable is a separate type.** An `UnavailableHazardResult` has no `score` field, so code cannot render a missing hazard as 0 without a type error. That is the main way the "missing data is never zero risk" rule is enforced.

---

## 6. Data architecture

### 6.1 Datasets and what they own

```mermaid
erDiagram
  CLIMATE_SCENARIOS ||--|{ LOCATION : contains
  LOCATION ||--|{ EXPOSURE : "per hazard (constant over time)"
  LOCATION ||--|{ SEVERITY : "per hazard x horizon"
  VULNERABILITY_RULES ||--|{ HAZARD_CHARACTERISTIC : "1 hazard -> 1 characteristic"
  VULNERABILITY_RULES ||--|{ CHARACTERISTIC : defines
  CHARACTERISTIC ||--|{ OPTION : "ordered worst -> best, vulnerability 1-5"
  VULNERABILITY_RULES ||--|{ BUILDING_TYPE : "criticalityAdjustment 0|1"
  INTERVENTION_RULES ||--|{ RULE : "1 per hazard"
  RULE }|--|| CHARACTERISTIC : "targets the mapped characteristic"
  RULE ||--|{ UPGRADE : "optionId -> optionId"
```

| File | Owns | Never contains |
| --- | --- | --- |
| `climate-scenarios.json` | Hazard **severity** (per horizon) and site **exposure** for each location; hazard/horizon labels; provenance; assumptions; `meta.status = "synthetic-demonstration"`; disclaimer; potential validation sources. | Anything about the building. |
| `vulnerability-rules.json` | How building characteristics become **vulnerability**: the hazard→characteristic map, option scores, building-type criticality. | Climate values, interventions. |
| `intervention-rules.json` | What to **review** for each hazard and the assumed category change (`upgrade` table). | Scores or risk reductions. Risk change is always computed, never stored. |

### 6.2 Provenance and honesty rules

- `meta.status` must equal `"synthetic-demonstration"`. The loader rejects anything else, so the synthetic label can't be removed by accident.
- Each location carries a `provenance` string and an `assumptions` list, shown in the dashboard.
- MetMalaysia, JPS/DID, NAHRIM and JKR appear only under `potentialValidationSources`, each with a role description. They are never named as the source of a value.
- `null` is the only way to express a missing value. Zero is not a legal ordinal.

### 6.3 Load-time validation (`lib/data.ts`)

The JSON files are imported statically, so they're bundled into the page with no fetch. They're parsed once at module load by `parseClimateDataset`, `parseVulnerabilityRules` and `parseInterventionRules`, which throw `DataValidationError` with a JSON path on the first problem:

- Every known location is present, and every severity/exposure value is an integer from 1 to 5 or `null`.
- Every hazard maps to a known characteristic, and **no characteristic is mapped to two hazards** (the double-counting guard).
- Every characteristic has options, and each option's vulnerability is an ordinal.
- Every building type has `criticalityAdjustment` of `0` or `1`.
- Every hazard has exactly one intervention rule. It targets that hazard's mapped characteristic, and its `upgrade` table covers every option and points only at valid options.
- Every location has approximate town-centre `coordinates` (`precision: "approximate-town-centre"`), for the map only (#19).
- `riskBands` is marked `provisional: true` and its four bands cover 0–100 in order with no gap or overlap. The engine takes the bands from the dataset (`scoreToBand(score, dataset.riskBands.bands)`); they are no longer constants in `lib/risk-engine.ts`.
- Each list has exactly one entry per known id, and every label and assumption is a non-empty string.

The page is prerendered during `next build`, which loads these modules, so **a malformed data edit fails the build and CI** before it can be deployed.

### 6.4 Database (post-MVP)

Implemented in ticket 03 ([`lib/server/schema.ts`](./lib/server/schema.ts), migration `db/migrations/0000_initial_schema.sql`); `dataset_promotions` added in ticket 04 (`0001_dataset_promotions.sql`); the app role's read grant on Neon Auth user ids added in ticket 13 (`0002_app_reads_auth_users.sql`); `dataset_promotions` made insert-only for the app role (`0003_app_cannot_edit_promotions.sql`); the dataset tables made read-and-add-only for the app role, except switching the live version (`0004_app_cannot_edit_datasets.sql`). Every dataset table is keyed by `(dataset_version_id, …)`, so each imported version is a complete, self-contained copy and old versions stay readable for the assessments that used them.

```mermaid
erDiagram
  DATASET_VERSIONS ||--|{ HAZARDS : "5"
  DATASET_VERSIONS ||--|{ HORIZONS : "4"
  DATASET_VERSIONS ||--|{ LOCATIONS : "5"
  DATASET_VERSIONS ||--|{ CHARACTERISTICS : "5"
  DATASET_VERSIONS ||--|{ BUILDING_TYPES : "3"
  DATASET_VERSIONS ||--|{ RISK_BANDS : "4, provisional"
  LOCATIONS ||--|{ EXPOSURE_VALUES : "per hazard"
  HAZARDS ||--|{ EXPOSURE_VALUES : ""
  LOCATIONS ||--|{ SEVERITY_VALUES : "per hazard x horizon"
  HAZARDS ||--|{ SEVERITY_VALUES : ""
  HORIZONS ||--|{ SEVERITY_VALUES : ""
  CHARACTERISTICS ||--|{ CHARACTERISTIC_OPTIONS : "ordered worst to best"
  HAZARDS ||--|| HAZARD_CHARACTERISTICS : "1 hazard -> 1 characteristic (D4)"
  CHARACTERISTICS ||--o| HAZARD_CHARACTERISTICS : "used by at most 1 hazard"
  HAZARD_CHARACTERISTICS ||--o| INTERVENTION_RULES : "1 rule per hazard, mapped characteristic only"
  DATASET_VERSIONS ||--o{ DATASET_PROMOTIONS : "promotion log"
  PROJECTS ||--o{ ASSESSMENTS : "one per save"
  DATASET_VERSIONS ||--o{ ASSESSMENTS : "assessed with (RESTRICT)"

  DATASET_VERSIONS {
    uuid id PK
    text version UK "climate-scenarios meta.version"
    text vulnerability_rules_version
    text intervention_rules_version
    enum status "synthetic-demonstration"
    text title
    text disclaimer
    jsonb assumptions
    jsonb vulnerability_assumptions
    jsonb potential_validation_sources
    bool bands_provisional
    text checksum UK "sha256"
    bool is_live "at most one true"
    timestamptz imported_at
    timestamptz promoted_at
  }
  HAZARDS {
    enum hazard PK
    text label
    text description
  }
  HORIZONS {
    enum horizon PK
    text label
  }
  LOCATIONS {
    enum location PK
    text name
    text state
    float latitude "nullable"
    float longitude "nullable"
    text provenance
    jsonb assumptions
  }
  EXPOSURE_VALUES {
    enum location PK
    enum hazard PK
    smallint exposure "1-5 or NULL"
  }
  SEVERITY_VALUES {
    enum location PK
    enum hazard PK
    enum horizon PK
    smallint severity "1-5 or NULL"
  }
  CHARACTERISTICS {
    enum characteristic PK
    text label
    text help
  }
  CHARACTERISTIC_OPTIONS {
    enum characteristic PK
    text option_id PK
    text label
    smallint vulnerability "1-5"
  }
  HAZARD_CHARACTERISTICS {
    enum hazard PK
    enum characteristic UK
  }
  BUILDING_TYPES {
    enum building_type PK
    text label
    smallint criticality_adjustment "0 or 1"
    text rationale
  }
  INTERVENTION_RULES {
    text rule_id PK
    enum hazard UK
    enum characteristic FK
    text title
    jsonb upgrade "option -> option"
    text assumption
  }
  RISK_BANDS {
    enum band PK
    text label
    smallint min_score
    smallint max_score
  }
  DATASET_PROMOTIONS {
    uuid id PK
    uuid dataset_version_id FK "RESTRICT"
    uuid previous_dataset_version_id FK "NULL for the first"
    text promoted_by
    text database_role "current_user"
    timestamptz promoted_at
  }
  PROJECTS {
    uuid id PK "random, never sequential"
    text name "1-100 chars"
    enum location
    enum building_type
    smallint design_lifespan "25, 50 or 75"
    enum horizon
    jsonb characteristics
    enum_array applied_hazards
    text owner_id "NULL until accounts (#15)"
    text edit_token_hash "anonymous saves"
    timestamptz created_at
    timestamptz updated_at
  }
  ASSESSMENTS {
    uuid id PK
    uuid project_id FK "CASCADE"
    uuid dataset_version_id FK "RESTRICT"
    jsonb input_snapshot "input + applied hazards"
    jsonb result_snapshot "assessment, sweep, comparison"
    timestamptz created_at
  }
```

The dataset child tables also carry `dataset_version_id` (part of every primary key, `ON DELETE CASCADE` from `dataset_versions`) and a `sort_order` that keeps the JSON order.

**Constraints the database enforces** (tested in `tests/db/`):

- **Enumerations** are Postgres enum types built from the const tuples in `lib/types.ts` (`location_id`, `building_type`, `hazard_id`, `horizon`, `characteristic_id`, `risk_band`), so any other value is rejected.
- **Missing is `NULL`:** `severity` and `exposure` are nullable with no default and a `CHECK` of 1–5; 0 is rejected.
- **One live version:** a partial unique index on `is_live` where it is true.
- **D4 in the schema:** `hazard_characteristics` has the hazard as key and a unique characteristic, so no characteristic can be counted for two hazards. An intervention rule's foreign key points at the (hazard, characteristic) pair, so it can only target its hazard's mapped characteristic.
- **Traceability:** an assessment's dataset version cannot be deleted (`RESTRICT`).
- Coordinates within range and set together; criticality adjustment 0 or 1; design lifespan 25, 50 or 75; trimmed project name of 1–100 characters (as `validateProjectInput`).

Exposure has its own table because it is constant across horizons (§6.1), so it is stored once per location and hazard rather than repeated per horizon. The upgrade table of an intervention rule is JSON; the import validators (ticket 04) check that it covers every option.

- **Datasets are versioned and one version is live (D13).** Implemented in ticket 04 ([`lib/server/datasets.ts`](./lib/server/datasets.ts), [`docs/database.md`](./docs/database.md#datasets)). `npm run db:import` runs the §6.3 parsers before connecting; invalid data is rejected and nothing is written. A SHA-256 checksum of the stored rows makes re-importing unchanged data a no-op. `npm run db:promote -- <version>` makes one version live and records it in `dataset_promotions`. New saves and the reference-data API use the live version (`getLiveDataset`); stored assessments keep theirs. Reading a version back rebuilds the JSON shapes and runs the same parsers, so the engine receives exactly the types it uses today.
- **Validation moves from build to import.** The §6.3 checks, including the `synthetic-demonstration` guard and the double-counting guard, still run; they now gate the import rather than the build. The bundled offline snapshot (§10.3) is still validated at build.
- **`NULL` is the only missing value**, end to end: columns are nullable with no default, and a `NULL` reaches the engine as `null` and comes out `unavailable`.
- **Enumerations** are constrained in the schema to match `lib/types.ts`.
- **Moved into data:** location coordinates (approximate town-centre points, for the map, #19) and the risk bands (`riskBands` in `climate-scenarios.json`, still provisional, §15). Dataset version `0.2.0` is the first with both.
- **Snapshots** store the full result (assessment, scenario sweep, intervention comparison) so a saved project, explanation or PDF never needs recalculating to be shown.
- **Migrations are expand/contract** so the previous app version still works against the new schema (§12.3). Rules and workflow: [`docs/database.md`](./docs/database.md#expandcontract-rules).

---

## 7. Risk methodology as implemented

### 7.1 Calculation pipeline (per hazard)

```mermaid
flowchart LR
  subgraph inputs
    loc["location"]
    hor["horizon"]
    bt["building type"]
    ch["characteristics"]
  end
  loc & hor --> sev["severity<br/>climate[location].severity[horizon][hazard]"]
  loc --> exp["exposure<br/>climate[location].exposure[hazard]"]
  ch --> map["hazardCharacteristic[hazard]<br/>→ one characteristic"]
  map --> opt["option.vulnerability (1–5)"]
  bt --> adj["+ criticalityAdjustment"]
  opt & adj --> vul["vulnerability<br/>clamp(1, 5)"]
  sev & exp & vul --> chk{"all three<br/>integers 1–5?"}
  chk -- no --> un["unavailable<br/>(missing: [...])"]
  chk -- yes --> raw["rawRisk = S × E × V<br/>(1–125)"]
  raw --> score["score = round(raw / 125 × 100)"]
  score --> band["band<br/>Low ≤20 · Moderate ≤40 · High ≤60 · Very High ≤100"]
```

```ts
// lib/risk-engine.ts — brief §4, verbatim
const rawRisk = hazardSeverity * exposure * vulnerability; // each integer 1–5
const score = Math.round((rawRisk / 125) * 100);
```

| Factor | Varies with | Held constant across |
| --- | --- | --- |
| Severity | location, **horizon** | building characteristics, interventions |
| Exposure | location | horizon, building characteristics, interventions |
| Vulnerability | **one** characteristic + building type | location, horizon |

Each building attribute affects exactly one factor of exactly one hazard. Exposure describes the site and severity describes the climate, so neither reads building attributes. That is how the brief's "avoid counting the same characteristic twice" rule (§4) is met.

**Building-type criticality.** A healthcare facility adds +1 to vulnerability for every hazard, capped at 5, with the rationale stored in the data. It's applied inside vulnerability rather than as a separate multiplier, so the formula stays exactly as written in the brief.

### 7.2 Hazard → characteristic mapping

| Hazard | Characteristic | Intervention (for technical review) |
| --- | --- | --- |
| Extreme rainfall | Drainage adequacy | Review roof drainage and stormwater capacity |
| Flooding | Floor elevation relative to assumed flood level | Review floor elevation and critical equipment placement |
| Extreme heat | Thermal envelope | Review shading, insulation and passive cooling |
| Humidity | Moisture resistance | Review moisture-resistant materials and ventilation |
| Strong winds | Roof / wind resistance | Review roof fixings and facade resistance |

### 7.3 Aggregation

- **Overall screening priority = the single highest hazard score.** Scores are never averaged.
- Ties go to the first hazard in `HAZARD_IDS` order, so the result is deterministic.
- If some hazards are unavailable, the overall is computed from the available ones and flagged `partial: true`. The UI says so. If all are unavailable, the overall is `unavailable`.

### 7.4 Scenario sweep

`assessAcrossHorizons(input, …)` runs `assessProject` once per horizon with everything else unchanged. It feeds the scenario chart and shows how the same building scores as assumed climate severity changes. `designLifeEndYear(lifespan)` (2026 + lifespan) is shown next to the chart for context. It does not change any score.

---

## 8. Application state and data flow

### 8.1 State ownership

All interactive state lives in **one client component**, `ClimateShieldApp`, using `useState`/`useMemo`. There's one page and a handful of values, so a context or state library isn't needed.

| State | Type | Notes |
| --- | --- | --- |
| `draft` | `FormDraft` | Raw form values (strings), possibly invalid. Initialised from `DEMO_PROJECT`. |
| `appliedHazards` | `HazardId[]` | Interventions the user has toggled on. |

Everything else is **derived** on each render. Nothing derived is stored, so it can't go stale:

```mermaid
flowchart TB
  draft["draft (FormDraft)"] --> validate["validateProjectInput(draft, vulnerabilityRules)"]
  validate -- "ok: false" --> errors["field errors → ProjectForm<br/>results area shows 'complete the form'<br/>(never stale or zero scores)"]
  validate -- "ok: true → input" --> assess["assessProject(input)"]
  validate -- "ok: true" --> sweep["assessAcrossHorizons(input)"]
  assess --> dashboard["RiskDashboard"]
  assess --> rank["buildRecommendations(assessment)"]
  sweep --> chart["ScenarioChart"]
  applied["appliedHazards"] --> compare["compareInterventions(input, appliedHazards)"]
  validate -- "ok: true" --> compare
  rank --> recsUI["Recommendations"]
  compare --> recsUI
```

### 8.2 Interactions

| User action | State change | Effect |
| --- | --- | --- |
| Edit any field | `draft` updated | Re-validated; results recompute right away (no submit step, which keeps the demo fast). |
| Change horizon | `draft.horizon` | Severity changes, vulnerability doesn't; chart highlights the selected horizon. |
| Change a characteristic | `draft.characteristics[x]` | Only the mapped hazard's score changes. |
| Toggle an intervention | `appliedHazards` ± hazard | "After" recomputed. Severity, exposure, location and horizon are untouched. |
| Reset | `draft = DEMO_PROJECT`, `appliedHazards = []` | Returns to the prefilled demonstration. |

Applied interventions stay on when other inputs change, and the comparison is recomputed from the current input. Reset is the single "start over" control.

### 8.3 Validation boundary

`validateProjectInput(raw: unknown, rules)` is the **only** way from untrusted UI state into the domain. It never throws, returns a per-field error map, coerces design lifespan from string to number, trims and length-limits the project name, and checks every enum and characteristic option against the loaded rules. Inside the boundary, functions accept only `ProjectInput` and can rely on its types. `calculateScore` and `scoreToBand` still throw `RangeError` on impossible values as a last check.

**Post-MVP (implemented, ticket 05):** the rules are a shared Zod schema in [`lib/schema.ts`](./lib/schema.ts) (`zod/mini`, about 7 kB in the page). The form calls `validateProjectInput(raw, rules)`: same result shape, same messages, now defined once in `VALIDATION_MESSAGES`. Every API endpoint that accepts project input calls `readProjectInput` ([`lib/server/project-input.ts`](./lib/server/project-input.ts)), which checks characteristic options against the **live dataset version** and answers invalid input with `422 { error: { code: "validation_failed", message, fields } }`, before anything is written; a body that is not JSON gets `400`, and no live version gets `503`. Since ticket 20 the body is size-limited and strict (`413`/`415`/`400`), and the API rejects unknown fields (`422`) where the form drops them (`validateProjectInput(raw, rules, { unknownFields: "reject" })`). A test fails if a `POST`, `PUT` or `PATCH` route skips it. The same table of cases runs through the form path and the API path, so the two cannot disagree. In the browser the rules come from the live dataset served by the reference-data API (#21), with the bundled copy until it arrives or when offline.

### 8.4 Save and load path (post-MVP)

Editing is unchanged: `draft` and `appliedHazards` stay in `ClimateShieldApp`, and every result is derived in the browser with no network request (D10, D12). Three values are added to state: the saved `projectId`, the `datasetVersion` in use, and (for anonymous saves) an `editToken`.

```mermaid
sequenceDiagram
  participant U as User
  participant App as ClimateShieldApp (browser)
  participant API as /api/v1/projects
  participant Eng as lib/ engine (server)
  participant DB as Postgres
  U->>App: edit inputs, toggle interventions
  App->>App: validate + assess locally (no network)
  U->>App: Save
  App->>API: POST { input, appliedHazards }
  API->>API: rate limit, size limit, shared schema → 422 on error
  API->>DB: load live dataset version
  API->>Eng: assessProject · assessAcrossHorizons · compareInterventions
  API->>DB: insert project + assessment snapshot (one transaction)
  API-->>App: { projectId, datasetVersion, snapshot, editToken? }
  App-->>U: "Saved" + shareable link
```

- **Loading** a project shows its stored snapshot. If its dataset version is not the live one, the screen says so and offers to recalculate with the live version.
- **Offline:** live results keep working from the bundled snapshot; Save is disabled with an explanation.
- **Parity:** the stored snapshot must equal what the browser computed for the same input and dataset version (tested in #8).

---

## 9. Interventions and before/after comparison

```mermaid
sequenceDiagram
  participant U as User
  participant App as ClimateShieldApp
  participant Rec as recommendations.ts
  participant Eng as risk-engine.ts
  U->>App: toggle "Review floor elevation…"
  App->>Rec: compareInterventions(input, ["flooding"], data…)
  Rec->>Eng: assessProject(input) → before
  Rec->>Rec: applyInterventions(characteristics, ["flooding"])<br/>floorElevation: "at" → "slightly-above" (lookup)
  Rec->>Eng: assessProject({...input, characteristics: after}) → after
  Rec-->>App: { before, after, comparisons[5], changes[] }
  App-->>U: before/after table, residual risk, assumption text
```

Rules:

1. **Ranking.** Recommendations are built only for scored hazards and sorted by score, highest first, with ties broken by hazard order. An intervention is offered (`canImprove: true`) only when it actually lowers vulnerability. Otherwise it is listed, not hidden, with the checkbox disabled and a plain-English `blockedReason`:
   - `best-category`: the characteristic is already at its best documented category.
   - `criticality-cap`: the category would improve, but the building-type criticality adjustment keeps vulnerability at the cap of 5. Example: a healthcare facility with the floor below the flood level is 5 + 1 → 5; one step up is 4 + 1 → 5, so nothing changes.
   - `unavailable`: vulnerability could not be derived.
2. **One explicit step.** Each intervention moves its characteristic one documented category, using the `upgrade` table in JSON. Selecting the same intervention twice applies it once. `compareInterventions` ignores any selection that would not lower vulnerability (for example, one left ticked after the inputs changed), so the before/after never shows a change that does nothing.
3. **Climate held constant.** The "after" assessment uses the same location and horizon, so severity and exposure are identical by construction. A unit test asserts this.
4. **Language.** The UI shows the assumed category change and the **residual** score and band. It does not say "risk reduced by X%", prescribe dimensions or specifications, or present the change as verified. Each rule's `assumption` text is displayed with it.

---

## 10. Presentation architecture

### 10.1 Page layout

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Header: ClimateShield BIM · purpose line                                 │
│ ▌Persistent notice: Demonstration only — synthetic data and unvalidated  │
│ ▌screening methodology. Not for engineering design or statutory approval.│
├──────────────────────────┬───────────────────────────────────────────────┤
│ ProjectForm              │ RiskDashboard                                 │
│  · project name          │  · overall screening priority (highest hazard)│
│  · location              │  · 5 hazard cards: score, band badge,         │
│  · building type         │    S × E × V = raw → score, characteristic    │
│  · design lifespan       │  · unavailable hazards shown as "Unavailable" │
│  · horizon               ├───────────────────────────────────────────────┤
│  · 5 characteristics     │ ScenarioChart (score by horizon, per hazard)  │
│  · [Reset to demo]       ├───────────────────────────────────────────────┤
│                          │ Recommendations                               │
│                          │  · ranked list + apply toggles                │
│                          │  · before / after table + residual band       │
├──────────────────────────┴───────────────────────────────────────────────┤
│ Data & assumptions: provenance, bands are provisional, scores are        │
│ ordinal indices (not probabilities), potential validation sources        │
└──────────────────────────────────────────────────────────────────────────┘
   Mobile (< lg): single column in the order form → dashboard → chart → recs
```

### 10.2 UI principles

- **Theme:** navy (primary), teal (accent), neutral backgrounds, defined as Tailwind v4 CSS variables in `globals.css`. shadcn/ui primitives keep the styling consistent.
- **Accessibility:** every input has a `<Label>`. Errors are linked with `aria-describedby` and announced with `role="alert"`. Risk bands always show a **text label** ("Very High"), so colour is never the only signal. Native `<select>` is used for robust mobile and keyboard behaviour. The chart has a text/table equivalent of its data.
- **Show the working:** every hazard card shows the three factors, the multiplication, the score, and which characteristic produced the vulnerability.
- **Disclosure:** the notice is outside any collapsible region and visible on every viewport. The assumptions panel reads straight from the `assumptions` and `disclaimer` fields in JSON, so the text and the data can't drift apart.

### 10.3 Server and client split

`layout.tsx` and `page.tsx` are server components and the page is statically prerendered. `ClimateShieldApp` and its children are client components. The JSON is small (a few KB), so bundling it to the client is cheaper and simpler than any data-fetching layer.

**Post-MVP:** the page itself stays statically prerendered; only `/api/v1/*` runs on the server. On load the browser fetches `GET /api/v1/reference-data` (the live dataset: options, labels, coordinates, rules, bands, climate values with nulls, provenance, assumptions, disclaimer). Responses are cached per version. If the request fails, the app uses a snapshot of the live version bundled at build time and shows which version it is using. The assumptions panel and the persistent notice read from this reference data, so the §10.2 rule that text and data cannot drift apart still holds.

**Implemented (ticket 19).**
- `GET /api/v1/reference-data` ([route](./app/api/v1/reference-data/route.ts)) returns `{ version, checksum, climate, vulnerability, interventions }` for the live version: `ETag` is the checksum and `Cache-Control: public, no-cache`, so a repeat request is a cheap `304` (one small query, no data loaded). `?version=0.2.0` returns that version with `Cache-Control: public, max-age=31536000, immutable`; `404` if unknown, `400` for a malformed version, `503` if nothing is live.
- `ReferenceDataProvider` ([`components/reference-data-provider.tsx`](./components/reference-data-provider.tsx)) starts from the bundled copy (`BUNDLED_REFERENCE_DATA`, the `data/*.json` files, which are what `db:import` stores and CI validates), so the prerendered HTML and first render are unchanged. It then fetches the live version once, validates it with the §6.3 parsers (`parseReferenceData`), and swaps it in. On an error, invalid data or no answer within 10 seconds it keeps the bundled copy. Components read data and labels (`hazardLabel`, `optionLabel`, `bandLabel`, …) from `useReferenceData()`; nothing in `components/` imports `data/*.json` any more.
- The assumptions panel, including the band ranges, is built from the reference data and ends with the version in use: "Dataset version 0.2.0 (live)" or "(copy bundled with the app; live reference data could not be loaded)". The synthetic-data notice is unchanged and always visible.
- The bundled copy is the repository's `data/*.json`, not a build-time download from the database. Until ticket 21 adds a deploy check, keep the promoted version equal to the files in `main` (`npm run db:import -- --dry-run` prints the checksum to compare).

---

## 11. Quality architecture

### 11.1 Testing strategy

| Level | Tool | What is covered |
| --- | --- | --- |
| Unit (domain) | Vitest (`tests/risk-engine.test.ts`) | Formula; band boundaries (20/21, 40/41, 60/61) and out-of-range rejection; vulnerability derivation and clamping; one-characteristic-per-hazard; determinism; characteristic changes affect only the mapped hazard; horizon changes affect only severity; missing data → unavailable (never 0); max-not-average aggregation; tie-break; partial flag. Input validation: `tests/schema.test.ts` (form) and `tests/api/project-input.test.ts` (API), over one shared table of cases. |
| Unit (data) | Vitest | Loader accepts `null` and rejects out-of-range values; rejects double-counting rule sets. |
| Unit (interventions) | Vitest (`tests/recommendations.test.ts`) | Ranking; lookup-only change; idempotent apply; no mutation; residual risk drops only for the applied hazard; severity and exposure unchanged; overall recomputed; empty selection → identical before/after. |
| Static | `tsc --noEmit` (strict), ESLint (`next/core-web-vitals`, TypeScript) | Types and lint. |
| Build | `next build` | Prerender runs the data validators. Bad data fails the build. |
| Manual demo script | Browser, desktop and mobile widths | The under-three-minute walkthrough in §12.2, run before each demo. |

A single command runs the whole gate:

```bash
npm run check   # typecheck → lint → test → build
```

**Post-MVP additions** (#8, #22). The unit tests above stay and keep running without a database.

| Level | Tool | What is covered |
| --- | --- | --- |
| API integration | Vitest against a throwaway database branch created per CI run | Every endpoint; save → load round trip; 422 errors; nothing written on invalid input |
| Contract | OpenAPI (or typed schema) checked against real responses | Response shapes the screens rely on; no 0 score for missing data anywhere |
| Parity | Vitest | Stored snapshot equals `assessProject`, `assessAcrossHorizons` and `compareInterventions` run in the browser, for all locations × building types × horizons |
| Data import | Vitest | Import round-trips to objects equal to today's `lib/data.ts` output; invalid datasets rejected; nulls preserved |
| Security | Vitest + preview checks | Rate limits (429), size limits (413), edit-token enforcement, security headers |
| Demo | Manual, §12.2 | Walkthrough still passes, including with the network disconnected after load |

**Implemented (ticket 06).** The API description is [`lib/server/api-contract.ts`](./lib/server/api-contract.ts) (Zod), published as [`docs/openapi.json`](./docs/openapi.json) by `npm run api:docs`. `tests/api/contract.test.ts` checks that every route file is described, that the published file is up to date, and that real responses from the handlers match the description for every status they answer. `tests/parity.test.ts` runs the engine on the bundled dataset and on the same dataset after the database and API round trip, for all 5 locations × 3 building types × 4 horizons × 5 categories, and requires identical results; ticket 07 adds the stored snapshot. `tests/api/rate-limits.test.ts` pins the Firewall rules to the limits in §16.3. `tests/api/api.db.test.ts` runs the real handlers against the throwaway database branch in the CI `migrations` job, after the dataset is promoted. Save, load and edit-token tests arrive with ticket 07, which adds those endpoints.

### 11.2 Acceptance-criteria traceability

| Brief §8 criterion | Where it is satisfied |
| --- | --- |
| Complete screening with demo or custom inputs | `DEMO_PROJECT`, `ProjectForm`, `validateProjectInput` |
| Five hazards calculate consistently | `assessProject`, `HAZARD_IDS` fixed order; determinism test |
| Characteristic or horizon change updates per documented rules | `deriveVulnerability`, severity lookup; targeted tests |
| Dashboard explains each score, identifies top hazard | `AvailableHazardResult` carries S/E/V; `overallPriority`; `RiskDashboard` |
| Intervention updates vulnerability and residual risk only | `applyInterventions`, `compareInterventions`; constant-climate test |
| Synthetic data, provisional thresholds, limitations disclosed | `meta.status` guard, persistent notice, assumptions panel |
| Invalid or missing inputs handled safely | Validation boundary, `unavailable` union, load-time data validation |
| Tests cover boundaries, missing data, aggregation, interventions | `tests/*.test.ts` |
| Typecheck, lint, tests, build pass | `npm run check`, CI on push and PR |
| Runs on Vercel, desktop and mobile | Static Next.js deploy; responsive layout |

**Post-MVP:** every criterion above must still hold. The screen tickets (#9–#14) repeat them as acceptance criteria, and the parity tests prove the server gives the same results as the browser. New requirements are traced in each ticket's acceptance criteria (see [`tickets/README.md`](./tickets/README.md)).

---

## 12. Build, deployment and operation

### 12.1 Pipeline

```mermaid
flowchart LR
  dev["Local<br/>npm install · npm run dev"] --> push["git push<br/>(feature branch)"]
  push --> pr["Pull request on GitHub"]
  pr --> ci["CI: npm ci → npm run check"]
  pr --> preview["Vercel preview deployment<br/>(per branch / PR)"]
  ci & preview --> review["Review"]
  review --> main["merge → main"]
  main --> prod["Vercel production deployment"]
```

- **Runtime:** Node ≥ 20. `package-lock.json` is committed and CI uses `npm ci`.
- **Vercel:** default Next.js preset, no environment variables, no secrets. Every PR gets a preview URL for review. *(Since the demo freeze, production deploys from the `demo` branch only, and `main` gets previews; see §16.2.)*
- **CI:** a minimal GitHub Actions workflow (`.github/workflows/ci.yml`) running `npm ci && npm run check` on push and pull request. It's recommended because Vercel builds the app but doesn't run lint or tests.
- **Rollback:** promote a previous Vercel deployment. *(MVP and the `demo` branch only. With the database, this rule is replaced by the three-part rollback in §12.3: data and the schema are no longer versioned with the code.)*

### 12.2 Demonstration walkthrough (target < 3 minutes)

1. The page loads with the prefilled *District Health Clinic, Shah Alam, 2050* project. The overall priority and five scores are visible straight away.
2. Open one hazard card and walk through **S × E × V → score → band**.
3. Change the horizon to 2075 and watch severity-driven scores rise in the dashboard and chart.
4. Change *thermal envelope* and show that only extreme heat moves.
5. Apply the top-ranked intervention and show the before/after table and residual band, with severity and exposure unchanged.
6. Point out the persistent notice and the assumptions panel. Press **Reset**.

### 12.3 Post-MVP pipeline, rollback and operations

```mermaid
flowchart LR
  push["git push (feature branch)"] --> pr["Pull request"]
  pr --> ci["CI: npm ci → npm run check<br/>+ API tests on throwaway DB branch"]
  pr --> preview["Vercel preview<br/>+ own DB branch, migrated"]
  ci & preview --> review["Review"]
  review --> main["merge → main"]
  main --> mig["Run migrations (production)"]
  mig --> prod["Vercel production deployment"]
```

- **Configuration:** the "no environment variables, no secrets" rule in §12.1 no longer holds. Database connection strings and auth secrets live in Vercel environment variables; the database API key for CI lives in GitHub Actions secrets; local developers use a gitignored `.env.local`. Nothing secret is committed (#4).
- **Migrations** run before the new version takes traffic and follow expand/contract, so the previous deployment still works against the new schema (#5, #23). A preview's Vercel build migrates the Neon branch its own `DATABASE_URL` points at, then imports and promotes the bundled dataset, before `next build`; it refuses the production branch (`scripts/vercel-build.ts`). The production branch is migrated only by the owner-approved *Migrate production database* workflow, run before a release takes traffic. Runbook: [`docs/operations.md`](./docs/operations.md).
- **Rollback:** §12.1's "data and code are versioned together, so every deployment is self-consistent" no longer holds. **New rule: code, data and schema are versioned separately; any previous deployment is a safe rollback because migrations are expand-only until no rollback candidate uses the old shape.** Three-part runbook in [`docs/operations.md`](./docs/operations.md#rolling-back) (#23):
  1. App: promote the previous Vercel deployment (safe because of expand/contract).
  2. Data: promote the previous dataset version (`npm run db:promote`).
  3. Database: point-in-time restore, last resort.
- **Monitoring:** Vercel's built-in logs and observability, with no third-party service. Structured JSON server logs with a request id (`X-Request-Id`, the id Vercel's logs show) and personal data scrubbed (`lib/server/log.ts`); browser errors reported to `POST /api/v1/client-errors`, which logs them; a GitHub Actions check of `/api/v1/health` every 15 minutes that opens an `incident` issue when the API is down and closes it when it recovers. A 5xx/429 spike alert is still to do (needs a Vercel API token, and ticket 20 for 429s) (#23).
- **Security baseline:** same-origin only, Content-Security-Policy, HSTS and related headers, rate and body-size limits, no stack traces in errors, dependency audit and secret scanning in CI (#22).

  **Implemented (ticket 20)**, details in [`docs/security.md`](./docs/security.md):
  - Rate limits are Vercel Firewall rules kept in [`security/firewall-rules.json`](./security/firewall-rules.json) and applied with `npm run firewall:apply`: per IP, 10 writes and 120 requests per minute on `/api/v1/`, then `429`.
  - Bodies go through `readJsonBody` ([`lib/server/json-body.ts`](./lib/server/json-body.ts)) inside `readProjectInput`, so the following are rejected before anything is written: 16 KB maximum (`413`), `application/json` only (`415`), a JSON object only (`400`), no unknown top-level fields (`400`), no unknown input fields (`422`).
  - [`proxy.ts`](./proxy.ts) refuses cross-origin `POST`/`PUT`/`PATCH`/`DELETE` with `403`. No CORS headers are sent.
  - [`lib/server/project-access.ts`](./lib/server/project-access.ts) has UUID id parsing (a malformed id is a `404`), edit tokens (256-bit, only the SHA-256 hash stored, `Authorization: Bearer`, constant-time check, `403`) and a test that forbids a project listing. Ticket 07 uses these.
  - Security headers come from [`lib/security-headers.ts`](./lib/security-headers.ts): CSP, HSTS, nosniff, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and COOP. The API gets `default-src 'none'`. The page CSP allows inline scripts because the page is static (no nonces); everything else is `'self'`.
  - CI fails on a high or critical advisory in a production dependency (`npm run audit:prod`). Dependabot covers npm and Actions.

---

## 13. Implementation status

| Area | Status |
| --- | --- |
| Domain and data (`lib/`, `data/`) | Implemented |
| `tests/`: 48 unit tests | Passing |
| UI: `climate-shield-app.tsx`, `project-form.tsx`, `risk-dashboard.tsx`, `scenario-chart.tsx`, `recommendations.tsx`, `assumptions-panel.tsx`, `risk-badge.tsx` | Implemented to match the screen mockup (8 states, desktop and mobile) |
| `npm run check` (typecheck, lint, test, build) | Passing; the page is prerendered as static content |
| `README.md` | Setup, scripts, structure, deployment and limitations |
| `.github/workflows/ci.yml` | Runs `npm ci && npm run check` on push and pull request |
| Vercel project | Connect the GitHub repository in Vercel (§12.1) |

**Post-MVP backlog.** In progress. Built: ticket 01 (#3: `/api/v1/health`, response envelope, typed configuration, CI smoke test), ticket 02 (#4: Neon `production` and `development` branches, least-privilege app role, Drizzle client, database health check, restore drill), ticket 03 (#5: schema and migrations, migrated on `development`), ticket 04 (#6: dataset import, versions and promotion; `0.2.0` live on `development`), ticket 05 (#7: shared Zod input schema for the form and the API, 422 per-field errors), ticket 06 (#8: API description in `docs/openapi.json` checked against real responses, server/browser parity tests, API tests against a CI database branch), tickets 08–12 (#10–#14: the stored snapshot adds the score explanation, design-life end year and recommendations; server 422 errors shown on the same form fields; missing data stays unavailable in snapshots), ticket 07 (#9: saving: `POST /api/v1/projects`, `GET/PUT/DELETE /api/v1/projects/{id}` with edit tokens, the result snapshot calculated on the server by the shared `calculateSnapshot` in `lib/snapshot.ts`, the Save button states, offline banner and the saved-project page `/p/{id}`), ticket 19 (#21: `GET /api/v1/reference-data` with ETag and per-version caching; the page loads the live dataset and falls back to the bundled copy), ticket 20 (#22: Firewall rate-limit rules as code, body limits, same-origin writes, edit tokens, security headers, dependency audit in CI; [`docs/security.md`](./docs/security.md)) and ticket 21 (#23: previews migrate their own database branch in the Vercel build, owner-approved production migration workflow, rollback runbook in `docs/operations.md`, structured logs with request ids, browser error reporting, scheduled health check with incident issues). The health endpoint still reports the bundled dataset version; saves (#9) and the reference-data API (#21) are the first readers of the live version. 21 tickets in [`tickets/`](./tickets/README.md), mirrored as GitHub issues #3–#23. Ticket 23 (go live: production database, switching production to `main`, scheduled jobs, open checks on closed issues) was added on 3 December 2026. Order: #20 (decisions and approval, §16) first, then foundation (#3–#8, #21–#23), then screens (#9–#14), then new features (#15–#19).

**Mobile layout.** Below the `lg` breakpoint the form collapses into a summary card with an **Edit inputs** button, and a sticky Scores / Scenarios / Actions bar jumps between result sections. The form opens automatically when inputs are invalid. This refines the plain single-column order in §10.1 so that results are visible on the first screen.

---

## 14. Key decisions

| # | Decision | Alternatives considered | Rationale |
| --- | --- | --- | --- |
| D1 | Client-side computation in one static page | API routes, server actions | The brief forbids a backend. Pure functions are instant and work offline during a demo. **Post-MVP: superseded by D12** (live computation stays client-side; an API is added for saving). |
| D2 | JSON validated at module load, failing the build | Zod schemas; no validation | Keeps dependencies to zero while catching bad data before deployment. Zod could replace the hand-written checks later without changing the API. **Post-MVP: amended by D13** (same checks gate the database import; input validation is a shared Zod schema, `lib/schema.ts`, #7). |
| D3 | Engine takes data as arguments | Engine imports data directly | Purity, testability with fixtures, and an easy swap to validated real data later. |
| D4 | One characteristic per hazard, enforced in data validation | Weighted multi-characteristic vulnerability | Directly meets "avoid counting the same characteristic twice". Easiest to explain. |
| D5 | Building-type criticality as +0/+1 inside vulnerability, clamped | Separate multiplier; ignore building type | Keeps the brief's three-factor formula intact while letting building type matter. Rationale is stored in data. |
| D6 | `unavailable` as a separate union member with no score | `score: 0` or `NaN` | Makes "missing is never zero" a compile-time guarantee. |
| D7 | Overall = max score, deterministic tie-break | Mean, weighted sum | Required by the brief, so a critical hazard can't be averaged away. |
| D8 | Interventions as a one-step category lookup in JSON | Free-form vulnerability edits; % reductions | Explicit, reviewable and honest: the app shows an assumed category change, not a claimed reduction. |
| D9 | Local `useState`/`useMemo`, all results derived | Redux, Zustand, context | One page with two state values. Derived data can't go stale. |
| D10 | Live recalculation, no submit button | Submit-then-show | Faster demo. Validation still blocks results until inputs are valid. |
| D11 | Separate `vulnerability-rules.json` | Fold into climate or intervention file | The brief requires vulnerability mappings to be stored separately. |
| D12 | **Post-MVP. Hybrid calculation:** live results in the browser; the server runs the same `lib/` engine only on save and stores the snapshot | All calculation on the server per change; calculation only in the browser and trust its result | Keeps D10 and the offline demo, avoids a database write and a network/cold-start delay per keystroke, and still gives a trusted stored result. One engine, two callers, proven equal by parity tests. |
| D13 | **Post-MVP. Datasets in Postgres, versioned, one live version; bundled snapshot as offline fallback.** Validation gates import instead of build | Keep JSON in the repo; load JSON at runtime from storage | Saved results must be traceable to the data used; data can be corrected or validated (§15) without a code release; rollback of data is a promotion, not a deploy. |
| D14 | **Post-MVP. Persistence and identity:** UUID project ids; anonymous saves (read by link, edit with a secret token) until accounts ship (#15), then sign-in required to save; rate and size limits on all endpoints | Require accounts from day one; sequential ids | Lets saving ship before accounts without exposing other users' projects; guessing or enumerating projects is impractical. |

---

## 15. Evolution path (post-MVP, requires approval)

The structure leaves room to grow. The post-MVP backlog (§16, [`tickets/`](./tickets/README.md)) now covers part of this list: BIM attributes from models (#17) and moving bands into data (#6). Validated data and more locations or hazards are **not** ticketed; they need stakeholder input first.

- **Validated data.** Replace the synthetic JSON with values reviewed against MetMalaysia, JPS/DID, NAHRIM and JKR, using the same types and loader. `meta.status` and provenance fields would change to say so.
- **More locations or hazards.** Add entries to the enumerations and JSON. The validators enforce completeness.
- **BIM attributes from models.** An IFC parser could produce the same `BuildingCharacteristics` object that the form produces today. The engine doesn't change.
- **Stakeholder-tuned bands and aggregation.** The bands are now data (`riskBands`, ticket 04) but still provisional; tune them once thresholds are reviewed, then drop the `provisional` guard.

---

## 16. Post-MVP approval and rollout

The brief says not to expand scope without approval. Post-MVP work (D12–D14, tickets #3–#23) starts only when this section is completed. Tracked in ticket #20.

### 16.1 Approval

| Item | Value |
| --- | --- |
| Approved by | Pauldevaraj (GitHub) |
| Role | Project owner |
| Date | 2 December 2026 |
| Scope approved | Post-MVP architecture (D12–D14) and the full backlog, tickets #3–#23 |

### 16.2 Protecting the January 2027 demo

**Decision: demo freeze (Option A).**

- The MVP is frozen at commit `70f2c01` on the **`demo`** branch (no tag; the branch is the freeze). The app code at that commit is identical to the merged MVP (PR #2); later commits on `main` before the freeze changed documentation only.
- The demo runs on the Vercel project `climateshield-bim-mockups` (https://climateshield-bim-mockups.vercel.app), linked to this repository. Its production branch should be `demo` (Settings → Environments → Production → Branch Tracking); `main` and pull requests get preview deployments.
- **Safeguard:** the project's *Ignored Build Step* skips any production build whose branch is not `demo`. Even if the production branch were set to `main`, a merge to `main` cannot replace the demo.
- Vercel Functions run in Singapore (`sin1`), next to the database. Framework Next.js, Node 22.
- Only demo-critical fixes go to `demo` (by pull request), and each one is also merged back to `main`.
- Backend work merges to `main` normally.
- The §12.2 walkthrough must pass on the demo deployment, including offline, before the demonstration.

The rejected alternative was a feature flag on `main`. It is riskier because unfinished backend code would ship in the same build as the demo.

### 16.3 Decisions and open items

| Decision | Status | Ticket |
| --- | --- | --- |
| App hosting | **Decided:** Vercel. The demo deploys from the `demo` branch; post-MVP work deploys from `main` with a preview for every pull request. | #3, #23 |
| Database hosting region | **Decided:** Singapore, AWS `ap-southeast-1`. Personal data from accounts (#15) is transferred outside Malaysia, so the privacy notice must say so and the transfer must meet PDPA cross-border rules. **Owner:** the project owner handles PDPA and KKR/JKR acceptance before accounts ship. | #4, #15 |
| Database provider | **Decided:** Neon (Postgres 18), project in `ap-southeast-1`. | #4 |
| Backup / restore window | **Decided for now:** the current Neon plan's 6 hours of point-in-time restore history. Revisit before real user data is stored. Restore rehearsed on `development` (runbook in [`docs/database.md`](./docs/database.md)). | #4, #23 |
| ORM / query layer | **Decided:** Drizzle ORM with the Neon serverless driver. | #4 |
| Auth provider | **Decided:** Neon Auth (users stored in the project database). | #15 |
| Rate limiting | **Decided:** Vercel Firewall rules, kept in `security/firewall-rules.json` (10 writes and 120 requests per minute per IP on `/api/v1/`). | #22 |
| Error monitoring | **Decided:** Vercel's built-in logs and observability. No third-party error-monitoring service. | #23 |
| Extra libraries for the database tickets | **Decided (3 December 2026):** `zod` for the shared input validation (D2, #7). Development tools only, never shipped to users: `drizzle-kit` (migrations), `pg` and `@types/pg` (migration scripts and database tests), `tsx` (runs the `db:*` scripts). `main` only, never `demo`. | #5, #6, #7 |
| Data retention period | **Decided (3 December 2026):** uploaded IFC files deleted within 24 hours of parsing (only the extracted attributes are kept); anonymous projects deleted after 12 months without an edit; an account's data deleted within 30 days of the account being deleted. Minimal data for PDPA. | #15, #17 |
| IFC file storage | **Decided (3 December 2026):** a private Vercel Blob store in Singapore (`sin1`). Size limit, type check and malware scan before parsing. **Upload path (3 December 2026 review):** Vercel Functions accept request bodies of at most 20 MB, so a 50 MB file cannot pass through our route. The browser uploads directly to the store with a short-lived, single-file token issued by our server (Blob client upload); only the server reads files, and the store stays private. The page CSP `connect-src` adds the Blob upload host. | #17 |
| Background jobs | **Decided (3 December 2026):** a job table in Neon. The upload route records a job and starts processing it after the response; a scheduled function retries jobs that failed or stalled. Vercel Queues not used while it is in beta. | #17 |
| IFC parser | **Decided (3 December 2026):** `web-ifc` (open source, WebAssembly), run on the server only. Produces the same `BuildingCharacteristics` the form produces; values it cannot read stay blank. | #17 |
| PDF generation | **Decided (3 December 2026):** `@react-pdf/renderer`, run on the server from the stored snapshot. No headless browser. | #18 |
| Map picker | **Decided (3 December 2026):** a static map of Peninsular Malaysia drawn in the app, with the five locations as pins. No tile service, no API key, works offline; the dropdown stays. | #19 |
| Password-reset email | **Decided (3 December 2026):** Neon Auth's built-in shared sender in development and preview; Resend as Neon Auth's custom SMTP sender before accounts launch (Neon rate-limits the shared sender and recommends a custom provider for production). | #15 |
| IFC upload size limit | **Decided (3 December 2026):** 50 MB per file; larger files are rejected with a clear message (mockup screen 22). | #17, #22 |
| Password minimum | **Decided (3 December 2026):** at least 12 characters (mockup screens 13 and 14). | #15 |
| Next.js version | **Decided (3 December 2026):** `main` moves to Next.js 16 so Neon Auth's supported package can be used. `demo` stays on 15.5. | #15 |
| Map picker logic | **Decided (3 December 2026 review):** only the five pins select a location, in the browser from reference-data coordinates. Any other point shows "No data for this location". No server lookup, no nearest-location guess. | #19 |

### 16.4 Not yet placed

The choices listed here earlier on 3 December 2026 (file storage, background jobs, IFC parser, PDF library, map, password-reset email, data retention) were decided the same day and moved to §16.3. The ticket-versus-architecture review the same day found these still open. Each is for the owner; ticket 23 tracks them.

| Item | Recommendation | Ticket |
| --- | --- | --- |
| IFC malware scanner | None chosen. Until one is, IFC upload stays off in production. | #17, ticket 23 |
| How scheduled jobs run (IFC retries and deletion, retention deletions) | Vercel Cron Jobs calling `/api/v1/jobs/*` with a secret; part of the approved Vercel platform, no new service. | #15, #17, ticket 23 |
| Migrating the production database branch | Owner runs the *Migrate production database* workflow, then imports and promotes the bundled dataset, before production switches to `main`. | ticket 23 |
| Neon API key in CI | Without it the API tests on a database branch are skipped in CI (§11.1). Owner decides whether to add it. | #8, ticket 23 |
| Backup window before real user data | Revisit the 6-hour restore window before accounts launch. | #4, ticket 23 |
| How IFC properties map to the five characteristics | A mapping table and a sample file in ticket 15; anything not in the table stays blank. | #17 |

Add a row here whenever a ticket needs something this document does not decide.

---

## 17. Definition of done

A ticket is done only when every line holds. Reviewers check this list, not "the AI said it was done".

1. It does what the ticket says, every acceptance criterion is ticked in the ticket file, and someone saw it work in the browser (desktop and 390 px mobile) on the Vercel preview.
2. Automated tests cover the main path and at least one failure path. Any scoring change comes with tests (house rule 8).
3. The brief's rules still hold: inputs are integers 1–5 and validated, missing data shows "unavailable" never 0, overall priority is the highest score, interventions change vulnerability only, data is labelled synthetic and the notice is visible (house rules 3–6).
4. Inputs are validated on the server and private data has an ownership check (§0.6).
5. Errors show the user a plain message and log the detail privately, with no personal data in the logs.
6. No secrets in the code, the browser bundle or the chat. No new service or library without the owner's OK.
7. `npm run check` (typecheck, lint, tests, build) passes locally and in CI.
8. A different model reviewed the change, and every finding is fixed or answered in the pull request.
9. This document is updated if the change adds a page, route, table, outside service or decision (§0, §14).
10. It is merged to `main` by pull request with a clear commit message; nothing reaches `demo` unless it is a demo-critical fix (§16.2).
