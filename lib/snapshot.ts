/**
 * The result snapshot stored when a project is saved (ticket 07).
 *
 * Pure and shared: the server calls `calculateSnapshot` when saving, and the
 * browser calls the same function for its live results, so a saved project
 * reopens with exactly what the user saw (tests/parity.test.ts).
 */
import { compareInterventions } from "@/lib/recommendations";
import { assessAcrossHorizons, assessProject } from "@/lib/risk-engine";
import type {
  Assessment,
  ClimateDataset,
  HazardId,
  InterventionRules,
  ProjectInput,
  VulnerabilityRules,
} from "@/lib/types";

/** Everything the screens show for a saved project, so it never needs recalculating. */
export interface ResultSnapshot {
  assessment: Assessment;
  scenarioSweep: ReturnType<typeof assessAcrossHorizons>;
  interventionComparison: ReturnType<typeof compareInterventions>;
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

export function calculateSnapshot(
  input: ProjectInput,
  appliedHazards: readonly HazardId[],
  { climate, vulnerability, interventions }: SnapshotData,
): ResultSnapshot {
  return {
    assessment: assessProject(input, climate, vulnerability),
    scenarioSweep: assessAcrossHorizons(input, climate, vulnerability),
    interventionComparison: compareInterventions(input, appliedHazards, climate, vulnerability, interventions),
  };
}
