/**
 * Deterministic design-intervention rules and before/after comparison.
 *
 * Applying an intervention ONLY changes the mapped building characteristic
 * via an explicit upgrade lookup. Location, horizon, hazard severity and
 * exposure are held constant, so any change in score comes solely from
 * the assumed change in vulnerability.
 *
 * An intervention is only offered (and only applied) when it actually lowers
 * vulnerability. Moving up a category is not enough on its own: for a
 * healthcare facility the +1 criticality adjustment can keep vulnerability at
 * the cap of 5 (e.g. 5 + 1 → 5 before, 4 + 1 → 5 after).
 */
import { assessProject, deriveVulnerability } from "@/lib/risk-engine";
import {
  HAZARD_IDS,
  type Assessment,
  type BuildingCharacteristics,
  type BuildingType,
  type ClimateDataset,
  type HazardComparison,
  type HazardId,
  type InterventionBlockReason,
  type InterventionRule,
  type InterventionRules,
  type Ordinal,
  type ProjectInput,
  type Recommendation,
  type VulnerabilityRules,
} from "@/lib/types";

export interface InterventionEffect {
  from: string;
  to: string;
  vulnerabilityBefore: Ordinal | null;
  vulnerabilityAfter: Ordinal | null;
  /** True only when vulnerability goes down. */
  lowersVulnerability: boolean;
  /** Why the intervention does nothing; null when it lowers vulnerability. */
  blockedReason: InterventionBlockReason | null;
}

/**
 * Works out what one intervention would actually do to vulnerability for this
 * building, using the same vulnerability rules as the risk engine.
 * Hazard severity and exposure play no part, so they cannot change.
 */
export function interventionEffect(
  rule: InterventionRule,
  characteristics: BuildingCharacteristics,
  buildingType: BuildingType,
  vulnerability: VulnerabilityRules,
): InterventionEffect {
  const from = characteristics[rule.characteristic];
  const to = rule.upgrade[from] ?? from;
  const before = deriveVulnerability(rule.hazard, characteristics, buildingType, vulnerability);
  const after = deriveVulnerability(
    rule.hazard,
    { ...characteristics, [rule.characteristic]: to },
    buildingType,
    vulnerability,
  );
  const vulnerabilityBefore = before?.vulnerability ?? null;
  const vulnerabilityAfter = after?.vulnerability ?? null;

  let blockedReason: InterventionBlockReason | null = null;
  if (to === from) blockedReason = "best-category";
  else if (vulnerabilityBefore === null || vulnerabilityAfter === null) blockedReason = "unavailable";
  else if (vulnerabilityAfter >= vulnerabilityBefore) blockedReason = "criticality-cap";

  return {
    from,
    to,
    vulnerabilityBefore,
    vulnerabilityAfter,
    lowersVulnerability: blockedReason === null,
    blockedReason,
  };
}

/** Recommendations for every scored hazard, highest risk first (ties by fixed hazard order). */
export function buildRecommendations(
  assessment: Assessment,
  rules: InterventionRules,
  vulnerability: VulnerabilityRules,
): Recommendation[] {
  const scored = assessment.hazards
    .filter((h) => h.status === "available")
    .sort(
      (a, b) => b.score - a.score || HAZARD_IDS.indexOf(a.hazard) - HAZARD_IDS.indexOf(b.hazard),
    );

  return scored.flatMap((h, i) => {
    const rule = rules.rules.find((r) => r.hazard === h.hazard);
    if (!rule) return [];
    const effect = interventionEffect(
      rule,
      assessment.input.characteristics,
      assessment.input.buildingType,
      vulnerability,
    );
    return [
      {
        rank: i + 1,
        hazard: h.hazard,
        score: h.score,
        band: h.band,
        rule,
        currentOption: effect.from,
        proposedOption: effect.to,
        canImprove: effect.lowersVulnerability,
        vulnerabilityBefore: effect.vulnerabilityBefore,
        vulnerabilityAfter: effect.vulnerabilityAfter,
        blockedReason: effect.blockedReason,
      },
    ];
  });
}

/** Returns new characteristics with the selected hazards' interventions applied once each. */
export function applyInterventions(
  characteristics: BuildingCharacteristics,
  hazards: readonly HazardId[],
  rules: InterventionRules,
): BuildingCharacteristics {
  const next = { ...characteristics };
  for (const hazard of new Set(hazards)) {
    const rule = rules.rules.find((r) => r.hazard === hazard);
    if (!rule) continue;
    const current = characteristics[rule.characteristic];
    next[rule.characteristic] = rule.upgrade[current] ?? current;
  }
  return next;
}

export interface InterventionScenario {
  before: Assessment;
  after: Assessment;
  comparisons: HazardComparison[];
  changes: { hazard: HazardId; characteristic: string; from: string; to: string }[];
}

export function compareInterventions(
  input: ProjectInput,
  appliedHazards: readonly HazardId[],
  dataset: ClimateDataset,
  vulnerability: VulnerabilityRules,
  interventions: InterventionRules,
): InterventionScenario {
  const before = assessProject(input, dataset, vulnerability);
  // Ignore selections that would not lower vulnerability, e.g. one left ticked
  // after the user changed the building type or category.
  const effective = appliedHazards.filter((hazard) => {
    const rule = interventions.rules.find((r) => r.hazard === hazard);
    return (
      rule !== undefined &&
      interventionEffect(rule, input.characteristics, input.buildingType, vulnerability).lowersVulnerability
    );
  });
  const afterCharacteristics = applyInterventions(input.characteristics, effective, interventions);
  // Same location and horizon: only characteristics differ.
  const after = assessProject({ ...input, characteristics: afterCharacteristics }, dataset, vulnerability);

  const changes = interventions.rules
    .filter((r) => effective.includes(r.hazard))
    .map((r) => ({
      hazard: r.hazard,
      characteristic: r.characteristic,
      from: input.characteristics[r.characteristic],
      to: afterCharacteristics[r.characteristic],
    }));

  return {
    before,
    after,
    comparisons: HAZARD_IDS.map((hazard, i) => ({
      hazard,
      before: before.hazards[i],
      after: after.hazards[i],
    })),
    changes,
  };
}
