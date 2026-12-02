# ClimateShield BIM — MVP Project Brief

**Capstone:** BIM-Enabled Climate Risk Screening and Forecasting for Resilient Federal Building Projects  
**Target:** January 2027 demonstration  
**Status:** Proof of concept

## 1. Purpose

Malaysia is designing tomorrow's infrastructure without bringing tomorrow's climate into today's decisions.

Build a small, functional web application demonstrating how early climate-risk screening can inform the design of Malaysian federal buildings before construction. The MVP is intended for KKR, JKR, architects, engineers and project planners. It is not an engineering certification or operational forecasting system.

## 2. Technology stack

- TypeScript with strict mode; Next.js (App Router) and React.
- Tailwind CSS and shadcn/ui for the interface; Recharts for charts.
- Local JSON datasets and pure TypeScript risk calculation functions.
- GitHub for source control; Vercel for deployment.
- No database, authentication, paid API or separate backend.

> **Note (added December 2026):** this constraint, and §10 below, apply to the MVP and the January 2027 demonstration. A post-MVP backend is proposed in [`architecture.md`](./architecture.md) (decisions D12–D14) and [`tickets/`](./tickets/README.md), and needs separate approval (architecture §16) before work starts.

## 3. MVP scope and user journey

Build a single responsive page with an input form and results dashboard.

1. Select a project location, building type and design lifespan.
2. Enter simplified BIM-related building characteristics.
3. Select a climate assessment horizon.
4. Calculate and display risk scores for five hazards.
5. Present prioritised design interventions and allow a before/after comparison.

Provide a prefilled demonstration project and a reset button. The entire demonstration should take under three minutes.

### Proposed coverage

- Locations: Shah Alam, Putrajaya, Kota Bharu, Johor Bahru and George Town.
- Building types: government office, school and healthcare facility.
- Hazards: extreme rainfall, flooding, extreme heat, humidity and strong winds.
- Assessment horizons: illustrative baseline (2026), 2030, 2050 and 2075.
- Building inputs: floor elevation relative to assumed flood level, drainage adequacy, roof/wind resistance, thermal envelope and moisture resistance. Use simple labelled categories rather than unsupported engineering precision.

## 4. Data and risk methodology

Use deterministic synthetic demonstration data. Do not present invented values as measured or official Malaysian climate data. Store location, hazard, horizon, severity, exposure, provenance and assumptions in JSON. Store vulnerability mappings and intervention rules separately. Identify MetMalaysia, JPS/DID, NAHRIM and JKR as potential future validation sources, not as sources of synthetic values.

For each hazard calculate:

```ts
// All three inputs must be integers from 1 to 5.
const rawRisk = hazardSeverity * exposure * vulnerability;
const score = Math.round((rawRisk / 125) * 100);
```

Hazard severity represents the assumed climate intensity at the selected horizon; exposure represents assumed site exposure; vulnerability is derived from the relevant building characteristics using explicit lookup rules. Avoid counting the same characteristic twice. Validate all inputs. Missing data must be shown as unavailable, never as zero risk.

Use provisional bands on the displayed 0–100 scale: Low (0–20), Moderate (21–40), High (41–60), Very High (61–100). Use the highest individual hazard score as the overall screening priority; do not average away critical hazards. Show the three contributing inputs and calculation for each hazard. These ordinal scores are illustrative indices, not probabilities or validated engineering thresholds.

## 5. Design interventions

Use deterministic rules linked to the relevant hazard and vulnerable building feature:

| Hazard | Example intervention for technical review |
| --- | --- |
| Extreme rainfall | Review roof drainage and stormwater capacity |
| Flooding | Review floor elevation and critical equipment placement |
| Extreme heat | Review shading, insulation and passive cooling |
| Humidity | Review moisture-resistant materials and ventilation |
| Strong winds | Review roof fixings and facade resistance |

Prioritise higher-risk hazards. Allow users to apply an illustrative intervention and recalculate vulnerability using explicit lookup rules. Hold hazard and exposure constant for before/after comparisons at the same horizon. Show assumed changes and residual risk; do not claim proven risk reductions or prescribe engineering dimensions.

## 6. Interface requirements

- Clean, professional government-facing design; navy, teal and neutral backgrounds.
- Project input form with clear labels and validation.
- Overall screening priority, five hazard scores and readable risk bands.
- Simple scenario comparison chart and before/after risk comparison.
- Prioritised recommendations with explanations and data assumptions.
- Responsive desktop and mobile layout; accessible labels and risk indicators that do not rely on colour alone.
- Persistent notice: **Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.**

## 7. Suggested repository structure

```text
PROJECT_BRIEF.md
README.md
app/
  layout.tsx
  page.tsx
  globals.css
components/
  project-form.tsx
  risk-dashboard.tsx
  scenario-chart.tsx
  recommendations.tsx
data/
  climate-scenarios.json
  intervention-rules.json
lib/
  types.ts
  risk-engine.ts
  recommendations.ts
tests/
  risk-engine.test.ts
  recommendations.test.ts
```

## 8. Acceptance criteria

- [ ] A user can complete screening using the prefilled example or valid custom inputs.
- [ ] All five hazards calculate consistently from the selected inputs and scenario.
- [ ] Changing a relevant building characteristic or horizon updates the results according to documented rules.
- [ ] The dashboard explains each score and identifies the highest-priority hazard.
- [ ] Applying an intervention updates relevant vulnerability and residual risk without changing climate assumptions.
- [ ] Synthetic data, provisional thresholds and limitations are clearly disclosed.
- [ ] Invalid or missing inputs are handled safely.
- [ ] Unit tests cover scoring boundaries, missing data, aggregation and intervention behaviour.
- [ ] Type checking, linting, tests and production build pass.
- [ ] The application runs on Vercel and works on desktop and mobile.

## 9. Deployment and implementation

1. Initialise the Next.js TypeScript repository and commit this brief.
2. Define typed data structures, synthetic scenarios and tested scoring functions.
3. Build the input form and dashboard.
4. Add recommendations and intervention comparison.
5. Test the complete demonstration flow and deploy the GitHub repository to Vercel.

Document local setup (`npm install`, `npm run dev`), testing and build commands in README.md. Commit the lockfile. Use GitHub as the source of truth and Vercel preview deployments for review. No secrets or personal project data are required.

## 10. Explicitly out of scope

Actual IFC/BIM uploads, 3D viewers, digital twins, nationwide GIS, live weather APIs, scientific climate forecasting, AI/ML, user accounts, databases, PDF exports, automated compliance checks and enterprise workflows.

> **Note:** out of scope for the MVP. User accounts, databases, PDF export, IFC upload of the five building attributes and a map location picker are proposed post-MVP, subject to approval (architecture §1.1 and §16).

## 11. Success and limitations

Success means demonstrating how climate assumptions and building characteristics can influence an early design decision. BIM integration is represented only through manually entered BIM-related attributes. Future climate scenarios are illustrative, not forecasts. Locations, building types, scoring bands and aggregation rules are proposed defaults requiring stakeholder review and technical validation before operational use.

**Development instruction:** Build only the functionality specified in this brief. Prefer simplicity, transparent calculations and a reliable demonstration over additional features. Do not expand scope without approval.
