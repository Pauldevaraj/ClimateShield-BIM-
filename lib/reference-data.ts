/**
 * Reference data: the dataset the browser needs for the form, labels, the
 * live engine and the assumptions panel (ticket 19, architecture §10.3).
 *
 * Safe to import on the client. `GET /api/v1/reference-data` serves the live
 * dataset version in this shape; the copy bundled at build time
 * (`BUNDLED_REFERENCE_DATA`, from data/*.json) is the offline fallback.
 */
import {
  climateDataset,
  DataValidationError,
  interventionRules,
  parseClimateDataset,
  parseInterventionRules,
  parseVulnerabilityRules,
  vulnerabilityRules,
} from "@/lib/data";
import type {
  CharacteristicDefinition,
  ClimateDataset,
  InterventionRules,
  RiskBand,
  RiskBandDefinition,
  VulnerabilityRules,
} from "@/lib/types";

export interface ReferenceData {
  /** Dataset version (`climate-scenarios.json` meta.version). */
  version: string;
  /** SHA-256 of the stored version; null for the bundled copy. */
  checksum: string | null;
  climate: ClimateDataset;
  vulnerability: VulnerabilityRules;
  interventions: InterventionRules;
}

/** The dataset bundled with the app at build time: the offline fallback. */
export const BUNDLED_REFERENCE_DATA: ReferenceData = {
  version: climateDataset.meta.version,
  checksum: null,
  climate: climateDataset,
  vulnerability: vulnerabilityRules,
  interventions: interventionRules,
};

/**
 * Validates reference data from the API with the same parsers as the import
 * (§6.3), so the browser never runs the engine on malformed data.
 * Throws DataValidationError.
 */
export function parseReferenceData(raw: unknown): ReferenceData {
  if (typeof raw !== "object" || raw === null) throw new DataValidationError("Invalid reference data: expected an object");
  const r = raw as Record<string, unknown>;
  const climate = parseClimateDataset(r.climate);
  const vulnerability = parseVulnerabilityRules(r.vulnerability);
  const interventions = parseInterventionRules(r.interventions, vulnerability);
  if (r.version !== climate.meta.version) {
    throw new DataValidationError("Invalid reference data: version does not match climate meta.version");
  }
  if (r.checksum !== null && (typeof r.checksum !== "string" || !/^[0-9a-f]{64}$/.test(r.checksum))) {
    throw new DataValidationError("Invalid reference data: checksum");
  }
  return { version: climate.meta.version, checksum: r.checksum, climate, vulnerability, interventions };
}

/** Label and lookup helpers for one dataset. */
export interface ReferenceLabels {
  hazardLabel(id: string): string;
  characteristicDefinition(id: string): CharacteristicDefinition | undefined;
  optionLabel(characteristicId: string, optionId: string): string;
  /** The provisional score range and label of a band. */
  riskBand(band: RiskBand): RiskBandDefinition;
  bandLabel(band: RiskBand): string;
}

export function createLabels({ climate, vulnerability }: Pick<ReferenceData, "climate" | "vulnerability">): ReferenceLabels {
  const characteristicDefinition = (id: string) => vulnerability.characteristics.find((c) => c.id === id);
  const riskBand = (band: RiskBand) => climate.riskBands.bands.find((b) => b.band === band)!;
  return {
    hazardLabel: (id) => climate.hazards.find((h) => h.id === id)?.label ?? id,
    characteristicDefinition,
    optionLabel: (characteristicId, optionId) =>
      characteristicDefinition(characteristicId)?.options.find((o) => o.id === optionId)?.label ?? "Unavailable",
    riskBand,
    bandLabel: (band) => riskBand(band).label,
  };
}
