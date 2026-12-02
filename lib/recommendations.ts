/**
 * Deterministic design-intervention rules and before/after comparison.
 *
 * Applying an intervention ONLY changes the mapped building characteristic
 * via an explicit upgrade lookup. Location, horizon, hazard severity and
 * exposure are held constant, so any change in score comes solely from
 * the assumed change in vulnerability.
 */
import { assessProject } from "@/lib/risk-engine";
import {
  HAZARD_IDS,
  type Assessment,
  type BuildingCharacteristics,
  type ClimateDataset,
  type HazardComparison,
  type HazardId,
  type InterventionRules,
  type ProjectInput,
  type Recommendation,
  type VulnerabilityRules,
} from "@/lib/types";

/** Recommendations for every scored hazard, highest risk first (ties by fixed hazard order). */
export function buildRecommendations(
  assessment: Assessment,
  rules: InterventionRules,
): Recommendation[] {
  const scored = assessment.hazards
    .filter((h) => h.status === "available")
    .sort(
      (a, b) => b.score - a.score || HAZARD_IDS.indexOf(a.hazard) - HAZARD_IDS.indexOf(b.hazard),
    );

  return scored.flatMap((h, i) => {
    const rule = rules.rules.find((r) => r.hazard === h.hazard);
    if (!rule) return [];
    const currentOption = assessment.input.characteristics[rule.characteristic];
    const proposedOption = rule.upgrade[currentOption] ?? currentOption;
    return [
      {
        rank: i + 1,
        hazard: h.hazard,
        score: h.score,
        band: h.band,
        rule,
        currentOption,
        proposedOption,
        canImprove: proposedOption !== currentOption,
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
  const afterCharacteristics = applyInterventions(input.characteristics, appliedHazards, interventions);
  // Same location and horizon: only characteristics differ.
  const after = assessProject({ ...input, characteristics: afterCharacteristics }, dataset, vulnerability);

  const changes = interventions.rules
    .filter((r) => appliedHazards.includes(r.hazard))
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
