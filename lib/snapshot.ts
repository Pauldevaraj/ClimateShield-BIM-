/**
 * The result snapshot stored when a project is saved (tickets 07–12).
 *
 * Pure and shared: the server calls `calculateSnapshot` when saving, and the
 * browser calls the same function for its live results, so a saved project
 * reopens with exactly what the user saw (tests/parity.test.ts).
 */
import { buildRecommendations, compareInterventions } from "@/lib/recommendations";
import { assessAcrossHorizons, assessProject, designLifeEndYear } from "@/lib/risk-engine";
import type {
  Assessment,
  CharacteristicId,
  ClimateDataset,
  HazardId,
  InterventionRules,
  Ordinal,
  ProjectInput,
  Recommendation,
  VulnerabilityRules,
} from "@/lib/types";

/** How one hazard's vulnerability was derived (ticket 08, decisions D4 and D5). */
export interface HazardExplanation {
  hazard: HazardId;
  /** The one characteristic this hazard takes its vulnerability from (D4). */
  characteristic: CharacteristicId;
  option: string | null;
  /** The option's vulnerability before the building-type adjustment; null if unavailable. */
  baseVulnerability: Ordinal | null;
}

/** Where the values came from, as stored with the result (ticket 08). */
export interface SnapshotExplanation {
  datasetVersion: string;
  datasetStatus: string;
  /** Added to every hazard's vulnerability, then capped at 5 (D5). */
  criticalityAdjustment: number;
  /** The location's synthetic provenance note. */
  locationProvenance: string;
  hazards: HazardExplanation[];
}

/** Everything the screens show for a saved project, so it never needs recalculating. */
export interface ResultSnapshot {
  assessment: Assessment;
  /** All horizons for the scenario chart (ticket 09). */
  scenarioSweep: ReturnType<typeof assessAcrossHorizons>;
  /** Final year of the design life, from the 2026 baseline (ticket 09). */
  designLifeEndYear: number;
  /** Ranked interventions, offered only where they lower vulnerability (ticket 10). */
  recommendations: Recommendation[];
  /** Before and after the applied interventions; climate values never change (ticket 10). */
  interventionComparison: ReturnType<typeof compareInterventions>;
  explanation: SnapshotExplanation;
}

/** What the user entered: the form input and the interventions they applied. */
export interface InputSnapshot {
  input: ProjectInput;
  appliedHazards: HazardId[];
}

export interface SnapshotData {
  climate: ClimateDataset;
  vulnerability: VulnerabilityRules;
  interventions: InterventionRules;
}

function explain(input: ProjectInput, { climate, vulnerability }: SnapshotData): SnapshotExplanation {
  const buildingType = vulnerability.buildingTypes.find((b) => b.id === input.buildingType);
  const location = climate.locations.find((l) => l.id === input.location);
  return {
    datasetVersion: climate.meta.version,
    datasetStatus: climate.meta.status,
    criticalityAdjustment: buildingType?.criticalityAdjustment ?? 0,
    locationProvenance: location?.provenance ?? "",
    hazards: (Object.keys(vulnerability.hazardCharacteristic) as HazardId[]).map((hazard) => {
      const characteristic = vulnerability.hazardCharacteristic[hazard];
      const option = input.characteristics[characteristic] ?? null;
      const def = vulnerability.characteristics.find((c) => c.id === characteristic);
      return {
        hazard,
        characteristic,
        option,
        baseVulnerability: def?.options.find((o) => o.id === option)?.vulnerability ?? null,
      };
    }),
  };
}

export function calculateSnapshot(
  input: ProjectInput,
  appliedHazards: readonly HazardId[],
  data: SnapshotData,
): ResultSnapshot {
  const { climate, vulnerability, interventions } = data;
  const assessment = assessProject(input, climate, vulnerability);
  return {
    assessment,
    scenarioSweep: assessAcrossHorizons(input, climate, vulnerability),
    designLifeEndYear: designLifeEndYear(input.designLifespan),
    recommendations: buildRecommendations(assessment, interventions, vulnerability),
    interventionComparison: compareInterventions(input, appliedHazards, climate, vulnerability, interventions),
    explanation: explain(input, data),
  };
}
