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
  RiskBandDefinition,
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
  /** The characteristic's label in that dataset version. Absent from results saved before 4 December 2026. */
  characteristicLabel?: string;
  /** The option's label in that dataset version; null if unavailable. Absent from results saved before 4 December 2026. */
  optionLabel?: string | null;
}

/** Where the values came from, as stored with the result (ticket 08). */
export interface SnapshotExplanation {
  datasetVersion: string;
  datasetStatus: string;
  /** Added to every hazard's vulnerability, then capped at 5 (D5). */
  criticalityAdjustment: number;
  /** The location's synthetic provenance note. */
  locationProvenance: string;
  /**
   * Labels and band ranges as they were in that dataset version, so a saved
   * explanation never mixes in another version's values. Absent from results
   * saved before 4 December 2026: `completeExplanation` fills them in.
   */
  locationName?: string;
  buildingTypeLabel?: string;
  riskBands?: RiskBandDefinition[];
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

/**
 * How each hazard's score was derived from the given data (ticket 08). The
 * server stores it with every save; the browser shows it for live results.
 */
export function explainInput(
  input: ProjectInput,
  { climate, vulnerability }: Pick<SnapshotData, "climate" | "vulnerability">,
): Required<Omit<SnapshotExplanation, "hazards">> & { hazards: Required<HazardExplanation>[] } {
  const buildingType = vulnerability.buildingTypes.find((b) => b.id === input.buildingType);
  const location = climate.locations.find((l) => l.id === input.location);
  return {
    datasetVersion: climate.meta.version,
    datasetStatus: climate.meta.status,
    criticalityAdjustment: buildingType?.criticalityAdjustment ?? 0,
    locationProvenance: location?.provenance ?? "",
    locationName: location?.name ?? input.location,
    buildingTypeLabel: buildingType?.label ?? input.buildingType,
    riskBands: climate.riskBands.bands.map((b) => ({ ...b })),
    hazards: (Object.keys(vulnerability.hazardCharacteristic) as HazardId[]).map((hazard) => {
      const characteristic = vulnerability.hazardCharacteristic[hazard];
      const option = input.characteristics[characteristic] ?? null;
      const def = vulnerability.characteristics.find((c) => c.id === characteristic);
      const chosen = def?.options.find((o) => o.id === option);
      return {
        hazard,
        characteristic,
        option,
        baseVulnerability: chosen?.vulnerability ?? null,
        characteristicLabel: def?.label ?? characteristic,
        optionLabel: chosen?.label ?? null,
      };
    }),
  };
}

/**
 * A stored explanation with what an older save lacks filled in from the given
 * data. Stored values always win. Only labels and the provisional band ranges
 * are filled in; labels are looked up by the stored characteristic and option,
 * and a hazard missing from the stored explanation gets no option or base
 * vulnerability, so no number shown is taken from other data.
 */
export function completeExplanation(
  stored: SnapshotExplanation,
  input: ProjectInput,
  data: Pick<SnapshotData, "climate" | "vulnerability">,
): ReturnType<typeof explainInput> {
  const fallback = explainInput(input, data);
  const { characteristics } = data.vulnerability;
  return {
    datasetVersion: stored.datasetVersion,
    datasetStatus: stored.datasetStatus,
    criticalityAdjustment: stored.criticalityAdjustment,
    locationProvenance: stored.locationProvenance,
    locationName: stored.locationName ?? fallback.locationName,
    buildingTypeLabel: stored.buildingTypeLabel ?? fallback.buildingTypeLabel,
    riskBands: stored.riskBands ?? fallback.riskBands,
    hazards: fallback.hazards.map((f) => {
      const h = stored.hazards.find((x) => x.hazard === f.hazard);
      if (!h) return { ...f, option: null, baseVulnerability: null, optionLabel: null };
      const def = characteristics.find((c) => c.id === h.characteristic);
      return {
        hazard: h.hazard,
        characteristic: h.characteristic,
        option: h.option,
        baseVulnerability: h.baseVulnerability,
        characteristicLabel: h.characteristicLabel ?? def?.label ?? h.characteristic,
        optionLabel:
          h.optionLabel !== undefined ? h.optionLabel : (def?.options.find((o) => o.id === h.option)?.label ?? null),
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
    explanation: explainInput(input, data),
  };
}
