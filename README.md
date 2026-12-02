# ClimateShield BIM

BIM-enabled climate risk screening for resilient federal building projects in Malaysia: a proof-of-concept web app for the January 2027 capstone demonstration.

> **Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.**

Planners, architects and engineers (KKR, JKR and design teams) pick a location, building type, design lifespan and climate horizon, and enter five simplified BIM-related building characteristics. The app then:

- scores five hazards (extreme rainfall, flooding, extreme heat, humidity, strong winds) as `severity × exposure × vulnerability`, scaled to 0–100;
- shows the calculation behind every score and the overall screening priority, which is the highest hazard score and never an average;
- compares the same building across the 2026 baseline and the 2030, 2050 and 2075 horizons;
- ranks design interventions for technical review and shows an illustrative before/after with climate assumptions held constant.

All data is synthetic and stored as local JSON. There is no backend, database, authentication or paid API.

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

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run typecheck` | TypeScript strict type check |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (scoring, bands, missing data, aggregation, interventions) |
| `npm run build` | Production build. Also validates the JSON datasets, so bad data fails the build |
| `npm run check` | All of the above, in order. CI runs this on every push and pull request |

## Project structure

```text
app/          layout, page, theme (Tailwind v4)
components/   ClimateShieldApp (state owner), form, dashboard, chart, recommendations, assumptions
lib/          types, risk engine, recommendations, data loading and validation, demo project
data/         climate-scenarios.json, vulnerability-rules.json, intervention-rules.json (synthetic)
tests/        unit tests
```

## Deployment

The app deploys to Vercel as a static Next.js site with no environment variables or secrets. Connect the GitHub repository in Vercel: pushes to `main` deploy to production, and every other branch or pull request gets a preview URL.

## Screen mockups

`mockup/` is a standalone static site containing the eight designed screens: an index page plus one HTML file per screen. It has no build step and no dependency on the app. To deploy it as its own Vercel project, set **Root Directory** to `mockup` and **Framework Preset** to *Other*.

## Limitations

Scores are illustrative ordinal indices, not probabilities or validated engineering thresholds. Climate values are invented for demonstration and are not MetMalaysia, JPS/DID, NAHRIM or JKR data; those bodies are listed only as potential future validation sources. Locations, building types, bands and aggregation rules are proposed defaults that need stakeholder review and technical validation before any operational use.
