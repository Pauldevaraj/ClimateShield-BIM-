# ClimateShield BIM — Architecture

**Scope:** MVP proof of concept described in [`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md)
**Target:** January 2027 demonstration
**Status of this document:** describes the intended architecture and maps it onto the code currently in the repository (see [§13 Implementation status](#13-implementation-status)).

> Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.

---

## 1. Goals and constraints

The architecture exists to serve one outcome from the brief: *show, in under three minutes, how climate assumptions and building characteristics change an early design decision.* Every choice below is judged against that and against the brief's constraints.

| Driver | Architectural consequence |
| --- | --- |
| Transparent, explainable calculations | Scoring lives in **pure TypeScript functions** with no hidden state; every result carries its three inputs so the UI can show the working. |
| Deterministic synthetic data | Data is **static JSON in the repo**, versioned with the code, validated at load. No randomness, no network. |
| No database, auth, paid API or backend | The app is a **single statically rendered page**; all computation runs in the browser. |
| Missing data ≠ zero risk | Results are a **discriminated union** (`available` / `unavailable`); there is no numeric value for "missing". |
| Don't count a characteristic twice | **One hazard → one characteristic** mapping, enforced by a data validator. |
| Interventions must not alter climate assumptions | Before/after comparison re-runs the **same engine with only the characteristics changed**. |
| Reliable demo, minimal scope | Small module count, no state library, no routing, no server actions. |

Explicitly **not** in the architecture (brief §10): IFC/BIM upload, 3D viewers, GIS, live weather APIs, forecasting models, AI/ML, accounts, databases, PDF export, compliance automation.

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
| `lib/risk-engine.ts` | Domain | Input validation, score formula, banding, vulnerability derivation, per-hazard and project assessment, horizon sweep. |
| `lib/recommendations.ts` | Domain | Rank recommendations, apply interventions via lookup, produce before/after comparison. |
| `lib/data.ts` | Data access | Imports the three JSON files, validates their shape, exports typed objects and label helpers. |
| `lib/demo-project.ts` | Data access | Fictional prefilled demonstration project; restored by Reset. |
| `lib/utils.ts` | UI support | `cn()` class-name helper for shadcn/ui. |
| `data/climate-scenarios.json` | Data | Per location: exposure per hazard; severity per hazard per horizon; provenance; assumptions; metadata and disclaimer. |
| `data/vulnerability-rules.json` | Data | Hazard→characteristic map, characteristic option→vulnerability lookup, building-type criticality adjustment. |
| `data/intervention-rules.json` | Data | One rule per hazard: title, explanation, assumption, and an explicit option→option upgrade table. |
| `tests/*.test.ts` | Test | Vitest unit tests for the domain and data layers. |

`vulnerability-rules.json` is an addition to the brief's suggested structure (§7). The brief requires vulnerability mappings to be stored separately from both climate data and intervention rules (§4), so it gets its own file.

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

The page is prerendered during `next build`, which loads these modules, so **a malformed data edit fails the build and CI** before it can be deployed.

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

`validateProjectInput(raw: unknown)` is the **only** way from untrusted UI state into the domain. It never throws, returns a per-field error map, coerces design lifespan from string to number, trims and length-limits the project name, and checks every enum and characteristic option against the loaded rules. Inside the boundary, functions accept only `ProjectInput` and can rely on its types. `calculateScore` and `scoreToBand` still throw `RangeError` on impossible values as a last check.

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

---

## 11. Quality architecture

### 11.1 Testing strategy

| Level | Tool | What is covered |
| --- | --- | --- |
| Unit (domain) | Vitest (`tests/risk-engine.test.ts`) | Formula; band boundaries (20/21, 40/41, 60/61) and out-of-range rejection; vulnerability derivation and clamping; one-characteristic-per-hazard; determinism; characteristic changes affect only the mapped hazard; horizon changes affect only severity; missing data → unavailable (never 0); max-not-average aggregation; tie-break; partial flag; input validation. |
| Unit (data) | Vitest | Loader accepts `null` and rejects out-of-range values; rejects double-counting rule sets. |
| Unit (interventions) | Vitest (`tests/recommendations.test.ts`) | Ranking; lookup-only change; idempotent apply; no mutation; residual risk drops only for the applied hazard; severity and exposure unchanged; overall recomputed; empty selection → identical before/after. |
| Static | `tsc --noEmit` (strict), ESLint (`next/core-web-vitals`, TypeScript) | Types and lint. |
| Build | `next build` | Prerender runs the data validators. Bad data fails the build. |
| Manual demo script | Browser, desktop and mobile widths | The under-three-minute walkthrough in §12.2, run before each demo. |

A single command runs the whole gate:

```bash
npm run check   # typecheck → lint → test → build
```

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
- **Vercel:** default Next.js preset, no environment variables, no secrets. Every PR gets a preview URL for review, and `main` deploys to production.
- **CI:** a minimal GitHub Actions workflow (`.github/workflows/ci.yml`) running `npm ci && npm run check` on push and pull request. It's recommended because Vercel builds the app but doesn't run lint or tests.
- **Rollback:** promote a previous Vercel deployment. Data and code are versioned together, so every deployment is self-consistent.

### 12.2 Demonstration walkthrough (target < 3 minutes)

1. The page loads with the prefilled *District Health Clinic, Shah Alam, 2050* project. The overall priority and five scores are visible straight away.
2. Open one hazard card and walk through **S × E × V → score → band**.
3. Change the horizon to 2075 and watch severity-driven scores rise in the dashboard and chart.
4. Change *thermal envelope* and show that only extreme heat moves.
5. Apply the top-ranked intervention and show the before/after table and residual band, with severity and exposure unchanged.
6. Point out the persistent notice and the assumptions panel. Press **Reset**.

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

**Mobile layout.** Below the `lg` breakpoint the form collapses into a summary card with an **Edit inputs** button, and a sticky Scores / Scenarios / Actions bar jumps between result sections. The form opens automatically when inputs are invalid. This refines the plain single-column order in §10.1 so that results are visible on the first screen.

---

## 14. Key decisions

| # | Decision | Alternatives considered | Rationale |
| --- | --- | --- | --- |
| D1 | Client-side computation in one static page | API routes, server actions | The brief forbids a backend. Pure functions are instant and work offline during a demo. |
| D2 | JSON validated at module load, failing the build | Zod schemas; no validation | Keeps dependencies to zero while catching bad data before deployment. Zod could replace the hand-written checks later without changing the API. |
| D3 | Engine takes data as arguments | Engine imports data directly | Purity, testability with fixtures, and an easy swap to validated real data later. |
| D4 | One characteristic per hazard, enforced in data validation | Weighted multi-characteristic vulnerability | Directly meets "avoid counting the same characteristic twice". Easiest to explain. |
| D5 | Building-type criticality as +0/+1 inside vulnerability, clamped | Separate multiplier; ignore building type | Keeps the brief's three-factor formula intact while letting building type matter. Rationale is stored in data. |
| D6 | `unavailable` as a separate union member with no score | `score: 0` or `NaN` | Makes "missing is never zero" a compile-time guarantee. |
| D7 | Overall = max score, deterministic tie-break | Mean, weighted sum | Required by the brief, so a critical hazard can't be averaged away. |
| D8 | Interventions as a one-step category lookup in JSON | Free-form vulnerability edits; % reductions | Explicit, reviewable and honest: the app shows an assumed category change, not a claimed reduction. |
| D9 | Local `useState`/`useMemo`, all results derived | Redux, Zustand, context | One page with two state values. Derived data can't go stale. |
| D10 | Live recalculation, no submit button | Submit-then-show | Faster demo. Validation still blocks results until inputs are valid. |
| D11 | Separate `vulnerability-rules.json` | Fold into climate or intervention file | The brief requires vulnerability mappings to be stored separately. |

---

## 15. Evolution path (post-MVP, requires approval)

The structure leaves room to grow, but none of this is in scope:

- **Validated data.** Replace the synthetic JSON with values reviewed against MetMalaysia, JPS/DID, NAHRIM and JKR, using the same types and loader. `meta.status` and provenance fields would change to say so.
- **More locations or hazards.** Add entries to the enumerations and JSON. The validators enforce completeness.
- **BIM attributes from models.** An IFC parser could produce the same `BuildingCharacteristics` object that the form produces today. The engine doesn't change.
- **Stakeholder-tuned bands and aggregation.** Move `RISK_BANDS` into JSON once thresholds are reviewed.
