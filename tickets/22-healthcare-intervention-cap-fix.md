# Ticket 22: [Fix] Interventions that change nothing for healthcare at the worst category

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#31](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/31)  
**Labels:** bug

> **Demo-critical fix.** Goes to `demo` by pull request (architecture §16.2) and is merged back to `main`.

## Problem
A healthcare facility adds +1 to vulnerability, and vulnerability is capped at 5. When a building input is at its worst category (vulnerability 5), the result is 5 + 1 → 5. The intervention moves the input up one category, to 4 + 1 → 5, so **nothing changes**, but the app still offered the intervention and let the user apply it.

The same thing happened if an intervention was applied and the user then changed the inputs so that it no longer helped: the before/after table showed "V 5 → 5".

## Fix
- An intervention is offered only when it actually lowers vulnerability (`interventionEffect` in `lib/recommendations.ts`, using the risk engine's `deriveVulnerability`).
- If it doesn't, it is still listed, with the checkbox disabled and a plain-English reason (`blockedReason`: `best-category`, `criticality-cap` or `unavailable`).
- `compareInterventions` ignores any selected intervention that would not lower vulnerability.
- No scoring rule changes. Hazard severity and exposure stay fixed. Each intervention is still exactly one documented category (architecture §9).
- `buildRecommendations` now also takes the vulnerability rules.

## Acceptance criteria
- [x] Healthcare at the worst category of every input: no intervention is offered, and each one shows the reason.
- [x] Healthcare one category better than the worst: the intervention is offered and lowers vulnerability 5 → 4.
- [x] Government office and school at the worst category: interventions are still offered.
- [x] For every building type, category and hazard: offered ⇔ vulnerability goes down; severity and exposure never change.
- [x] A capped intervention left selected changes nothing in the before/after.
- [x] `npm run check` passes in CI.
- [x] The §12.2 walkthrough passes on the demo deployment, including offline (checked 3 December 2026 on climateshield-bim-mockups.vercel.app, desktop and 390 px; no network requests after page load).

## Depends on
None
