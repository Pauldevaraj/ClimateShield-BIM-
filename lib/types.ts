/**
 * Core domain types for ClimateShield BIM.
 *
 * Everything the risk engine needs is expressed here so that the engine,
 * data loaders, recommendations and UI share one vocabulary.
 */

// ---------------------------------------------------------------------------
// Enumerations (kept as const tuples so they can drive validation and UI)
// ---------------------------------------------------------------------------

export const LOCATION_IDS = [
  "shah-alam",
  "putrajaya",
  "kota-bharu",
  "johor-bahru",
  "george-town",
] as const;
export type LocationId = (typeof LOCATION_IDS)[number];

export const BUILDING_TYPES = [
  "government-office",
  "school",
  "healthcare-facility",
] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

/** Fixed order — also used as the deterministic tie-breaker for priorities. */
export const HAZARD_IDS = [
  "extreme-rainfall",
  "flooding",
  "extreme-heat",
  "humidity",
  "strong-winds",
] as const;
export type HazardId = (typeof HAZARD_IDS)[number];

export const HORIZONS = ["2026", "2030", "2050", "2075"] as const;
export type Horizon = (typeof HORIZONS)[number];

export const DESIGN_LIFESPANS = [25, 50, 75] as const;
export type DesignLifespan = (typeof DESIGN_LIFESPANS)[number];

export const CHARACTERISTIC_IDS = [
  "floorElevation",
  "drainageAdequacy",
  "roofWindResistance",
  "thermalEnvelope",
  "moistureResistance",
] as const;
export type CharacteristicId = (typeof CHARACTERISTIC_IDS)[number];

/** Risk bands, lowest first. Their score ranges live in the dataset (`riskBands`). */
export const RISK_BAND_IDS = ["low", "moderate", "high", "very-high"] as const;

/** An ordinal index used for severity, exposure and vulnerability. */
export type Ordinal = 1 | 2 | 3 | 4 | 5;

// ---------------------------------------------------------------------------
// Project input (what the user enters)
// ---------------------------------------------------------------------------

/** Simplified BIM-related attributes. Values are option ids from vulnerability-rules.json. */
export type BuildingCharacteristics = Record<CharacteristicId, string>;

export interface ProjectInput {
  projectName: string;
  location: LocationId;
  buildingType: BuildingType;
  designLifespan: DesignLifespan;
  horizon: Horizon;
  characteristics: BuildingCharacteristics;
}

export type ValidationErrors = Partial<
  Record<keyof ProjectInput | CharacteristicId, string>
>;

export type ValidationResult =
  | { ok: true; value: ProjectInput }
  | { ok: false; errors: ValidationErrors };

// ---------------------------------------------------------------------------
// Synthetic climate dataset (data/climate-scenarios.json)
// ---------------------------------------------------------------------------

/** `null` means the value is unavailable — never interpreted as zero risk. */
export type HazardValues = Record<HazardId, Ordinal | null>;

/**
 * An approximate town-centre point, for placing a location on a map (#19).
 * Never a project site and never used in a score.
 */
export interface ApproximateCoordinates {
  latitude: number;
  longitude: number;
  precision: "approximate-town-centre";
}

export interface LocationScenario {
  id: LocationId;
  name: string;
  state: string;
  coordinates: ApproximateCoordinates;
  /** Assumed site exposure — constant across horizons. */
  exposure: HazardValues;
  /** Assumed hazard severity per horizon. */
  severity: Record<Horizon, HazardValues>;
  provenance: string;
  assumptions: string[];
}

export interface ValidationSource {
  name: string;
  role: string;
}

export interface ClimateDataset {
  meta: {
    title: string;
    status: "synthetic-demonstration";
    version: string;
    disclaimer: string;
    potentialValidationSources: ValidationSource[];
    assumptions: string[];
  };
  hazards: { id: HazardId; label: string; description: string }[];
  horizons: { id: Horizon; label: string }[];
  locations: LocationScenario[];
  riskBands: RiskBands;
}

/** Score range of one band on the 0–100 scale, inclusive at both ends. */
export interface RiskBandDefinition {
  band: RiskBand;
  label: string;
  min: number;
  max: number;
}

/**
 * The bands that turn a 0–100 score into a label. Provisional until
 * stakeholders tune them (architecture §15), so `provisional` must be true.
 */
export interface RiskBands {
  provisional: true;
  /** Lowest first; together they cover 0–100 with no gap or overlap. */
  bands: RiskBandDefinition[];
}

// ---------------------------------------------------------------------------
// Vulnerability rules (data/vulnerability-rules.json)
// ---------------------------------------------------------------------------

export interface CharacteristicOption {
  id: string;
  label: string;
  vulnerability: Ordinal;
}

export interface CharacteristicDefinition {
  id: CharacteristicId;
  label: string;
  help: string;
  /** Ordered from most vulnerable to least vulnerable. */
  options: CharacteristicOption[];
}

export interface VulnerabilityRules {
  version: string;
  /**
   * Each hazard draws its vulnerability from exactly ONE characteristic,
   * so no building characteristic is counted twice.
   */
  hazardCharacteristic: Record<HazardId, CharacteristicId>;
  characteristics: CharacteristicDefinition[];
  buildingTypes: {
    id: BuildingType;
    label: string;
    /** Added to vulnerability for every hazard, then clamped to 1–5. */
    criticalityAdjustment: 0 | 1;
    rationale: string;
  }[];
  assumptions: string[];
}

// ---------------------------------------------------------------------------
// Intervention rules (data/intervention-rules.json)
// ---------------------------------------------------------------------------

export interface InterventionRule {
  id: string;
  hazard: HazardId;
  characteristic: CharacteristicId;
  title: string;
  description: string;
  rationale: string;
  /** Explicit lookup: current option id -> assumed option id after review. */
  upgrade: Record<string, string>;
  assumption: string;
}

export interface InterventionRules {
  version: string;
  rules: InterventionRule[];
}

// ---------------------------------------------------------------------------
// Engine outputs
// ---------------------------------------------------------------------------

export type RiskBand = (typeof RISK_BAND_IDS)[number];

export interface AvailableHazardResult {
  status: "available";
  hazard: HazardId;
  severity: Ordinal;
  exposure: Ordinal;
  vulnerability: Ordinal;
  /** severity × exposure × vulnerability (1–125). */
  rawRisk: number;
  /** round(rawRisk / 125 × 100) (1–100). */
  score: number;
  band: RiskBand;
  characteristic: CharacteristicId;
  characteristicOption: string;
}

export interface UnavailableHazardResult {
  status: "unavailable";
  hazard: HazardId;
  /** Which inputs were missing, e.g. ["severity"]. */
  missing: ("severity" | "exposure" | "vulnerability")[];
}

export type HazardResult = AvailableHazardResult | UnavailableHazardResult;

export type OverallPriority =
  | {
      status: "available";
      hazard: HazardId;
      score: number;
      band: RiskBand;
      /** True when one or more hazards could not be scored. */
      partial: boolean;
    }
  | { status: "unavailable" };

export interface Assessment {
  input: ProjectInput;
  hazards: HazardResult[];
  overall: OverallPriority;
}

export interface Recommendation {
  rank: number;
  hazard: HazardId;
  score: number;
  band: RiskBand;
  rule: InterventionRule;
  currentOption: string;
  proposedOption: string;
  /**
   * True only when applying the intervention actually lowers vulnerability.
   * A changed category alone is not enough (see `blockedReason`).
   */
  canImprove: boolean;
  /** Vulnerability for this hazard now, and after the assumed one-category change. */
  vulnerabilityBefore: Ordinal | null;
  vulnerabilityAfter: Ordinal | null;
  /** Why the intervention is not offered; null when it lowers vulnerability. */
  blockedReason: InterventionBlockReason | null;
}

/**
 * - "best-category": the characteristic is already at its best documented category.
 * - "criticality-cap": the category improves, but the building-type criticality
 *   adjustment keeps vulnerability at the cap of 5, so nothing changes.
 * - "unavailable": vulnerability could not be derived for the current or next category.
 */
export type InterventionBlockReason = "best-category" | "criticality-cap" | "unavailable";

export interface HazardComparison {
  hazard: HazardId;
  before: HazardResult;
  after: HazardResult;
}
