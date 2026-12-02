/**
 * Pure, deterministic risk calculation.
 *
 *   rawRisk = hazardSeverity × exposure × vulnerability   (each an integer 1–5)
 *   score   = round(rawRisk / 125 × 100)                  (displayed 0–100)
 *
 * Scores are illustrative ordinal indices — not probabilities and not
 * validated engineering thresholds. Missing inputs yield an "unavailable"
 * result, never a zero score.
 */
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  DESIGN_LIFESPANS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  type Assessment,
  type BuildingCharacteristics,
  type BuildingType,
  type ClimateDataset,
  type HazardId,
  type HazardResult,
  type Horizon,
  type Ordinal,
  type OverallPriority,
  type ProjectInput,
  type RiskBand,
  type ValidationErrors,
  type ValidationResult,
  type VulnerabilityRules,
} from "@/lib/types";

export const MAX_RAW_RISK = 125;

/** Provisional bands on the 0–100 scale (inclusive upper bounds). */
export const RISK_BANDS: { band: RiskBand; label: string; min: number; max: number }[] = [
  { band: "low", label: "Low", min: 0, max: 20 },
  { band: "moderate", label: "Moderate", min: 21, max: 40 },
  { band: "high", label: "High", min: 41, max: 60 },
  { band: "very-high", label: "Very High", min: 61, max: 100 },
];

export function isOrdinal(value: unknown): value is Ordinal {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
}

/** Computes raw risk and score. Throws RangeError for non-integer or out-of-range inputs. */
export function calculateScore(
  severity: number,
  exposure: number,
  vulnerability: number,
): { rawRisk: number; score: number } {
  for (const [name, v] of [
    ["severity", severity],
    ["exposure", exposure],
    ["vulnerability", vulnerability],
  ] as const) {
    if (!isOrdinal(v)) {
      throw new RangeError(`${name} must be an integer from 1 to 5 (received ${String(v)})`);
    }
  }
  const rawRisk = severity * exposure * vulnerability;
  const score = Math.round((rawRisk / MAX_RAW_RISK) * 100);
  return { rawRisk, score };
}

export function scoreToBand(score: number): RiskBand {
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new RangeError(`score must be between 0 and 100 (received ${String(score)})`);
  }
  if (score <= 20) return "low";
  if (score <= 40) return "moderate";
  if (score <= 60) return "high";
  return "very-high";
}

export function bandLabel(band: RiskBand): string {
  return RISK_BANDS.find((b) => b.band === band)!.label;
}

/**
 * Derives vulnerability for one hazard from its single mapped characteristic,
 * plus the building-type criticality adjustment, clamped to 1–5.
 * Returns null when the characteristic value is missing or unknown.
 */
export function deriveVulnerability(
  hazard: HazardId,
  characteristics: Partial<BuildingCharacteristics>,
  buildingType: BuildingType,
  rules: VulnerabilityRules,
): { vulnerability: Ordinal; characteristic: (typeof CHARACTERISTIC_IDS)[number]; option: string } | null {
  const characteristic = rules.hazardCharacteristic[hazard];
  const optionId = characteristics[characteristic];
  if (!optionId) return null;

  const def = rules.characteristics.find((c) => c.id === characteristic);
  const option = def?.options.find((o) => o.id === optionId);
  const bt = rules.buildingTypes.find((b) => b.id === buildingType);
  if (!option || !bt) return null;

  const adjusted = Math.min(5, Math.max(1, option.vulnerability + bt.criticalityAdjustment));
  return { vulnerability: adjusted as Ordinal, characteristic, option: optionId };
}

export function assessHazard(
  hazard: HazardId,
  input: Pick<ProjectInput, "location" | "horizon" | "buildingType" | "characteristics">,
  dataset: ClimateDataset,
  rules: VulnerabilityRules,
): HazardResult {
  const location = dataset.locations.find((l) => l.id === input.location);
  const severity = location?.severity[input.horizon]?.[hazard] ?? null;
  const exposure = location?.exposure[hazard] ?? null;
  const vuln = deriveVulnerability(hazard, input.characteristics, input.buildingType, rules);

  const missing: ("severity" | "exposure" | "vulnerability")[] = [];
  if (!isOrdinal(severity)) missing.push("severity");
  if (!isOrdinal(exposure)) missing.push("exposure");
  if (!vuln) missing.push("vulnerability");
  if (missing.length > 0 || !isOrdinal(severity) || !isOrdinal(exposure) || !vuln) {
    return { status: "unavailable", hazard, missing };
  }

  const { rawRisk, score } = calculateScore(severity, exposure, vuln.vulnerability);
  return {
    status: "available",
    hazard,
    severity,
    exposure,
    vulnerability: vuln.vulnerability,
    rawRisk,
    score,
    band: scoreToBand(score),
    characteristic: vuln.characteristic,
    characteristicOption: vuln.option,
  };
}

/**
 * Overall screening priority = the single highest hazard score.
 * Scores are never averaged. Ties resolve by the fixed HAZARD_IDS order.
 */
export function overallPriority(results: HazardResult[]): OverallPriority {
  const available = results.filter((r) => r.status === "available");
  if (available.length === 0) return { status: "unavailable" };

  let top = available[0];
  for (const r of available) {
    if (r.score > top.score) top = r;
  }
  return {
    status: "available",
    hazard: top.hazard,
    score: top.score,
    band: top.band,
    partial: available.length < results.length,
  };
}

export function assessProject(
  input: ProjectInput,
  dataset: ClimateDataset,
  rules: VulnerabilityRules,
): Assessment {
  const hazards = HAZARD_IDS.map((h) => assessHazard(h, input, dataset, rules));
  return { input, hazards, overall: overallPriority(hazards) };
}

/** Scores every horizon for the same project — feeds the scenario chart. */
export function assessAcrossHorizons(
  input: ProjectInput,
  dataset: ClimateDataset,
  rules: VulnerabilityRules,
): Record<Horizon, Assessment> {
  return Object.fromEntries(
    HORIZONS.map((horizon) => [horizon, assessProject({ ...input, horizon }, dataset, rules)]),
  ) as Record<Horizon, Assessment>;
}

/** Final year covered by the design life, measured from the 2026 baseline. */
export function designLifeEndYear(lifespan: number, baselineYear = 2026): number {
  return baselineYear + lifespan;
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

function isOneOf<T extends string | number>(list: readonly T[], value: unknown): value is T {
  return list.includes(value as T);
}

/** Validates untrusted form input. Never throws. */
export function validateProjectInput(
  raw: unknown,
  rules: VulnerabilityRules,
): ValidationResult {
  const errors: ValidationErrors = {};
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;

  const projectName = typeof r.projectName === "string" ? r.projectName.trim() : "";
  if (projectName.length === 0) errors.projectName = "Enter a project name.";
  else if (projectName.length > 100) errors.projectName = "Use 100 characters or fewer.";

  if (!isOneOf(LOCATION_IDS, r.location)) errors.location = "Select a project location.";
  if (!isOneOf(BUILDING_TYPES, r.buildingType)) errors.buildingType = "Select a building type.";

  const lifespan = typeof r.designLifespan === "string" ? Number(r.designLifespan) : r.designLifespan;
  if (!isOneOf(DESIGN_LIFESPANS, lifespan)) errors.designLifespan = "Select a design lifespan.";

  if (!isOneOf(HORIZONS, r.horizon)) errors.horizon = "Select an assessment horizon.";

  const chars = (typeof r.characteristics === "object" && r.characteristics !== null
    ? r.characteristics
    : {}) as Record<string, unknown>;
  for (const id of CHARACTERISTIC_IDS) {
    const def = rules.characteristics.find((c) => c.id === id);
    const value = chars[id];
    if (!def || typeof value !== "string" || !def.options.some((o) => o.id === value)) {
      errors[id] = `Select a value for ${def?.label.toLowerCase() ?? id}.`;
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      projectName,
      location: r.location as ProjectInput["location"],
      buildingType: r.buildingType as ProjectInput["buildingType"],
      designLifespan: lifespan as ProjectInput["designLifespan"],
      horizon: r.horizon as ProjectInput["horizon"],
      characteristics: Object.fromEntries(
        CHARACTERISTIC_IDS.map((id) => [id, chars[id] as string]),
      ) as BuildingCharacteristics,
    },
  };
}
