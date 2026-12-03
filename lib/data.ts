/**
 * Loads the local JSON datasets and checks their shape at module load,
 * so a malformed edit to a data file fails loudly instead of producing
 * silently wrong scores.
 */
import climateJson from "@/data/climate-scenarios.json";
import vulnerabilityJson from "@/data/vulnerability-rules.json";
import interventionJson from "@/data/intervention-rules.json";
import { isOrdinal } from "@/lib/risk-engine";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  RISK_BAND_IDS,
  type ClimateDataset,
  type InterventionRules,
  type RiskBand,
  type RiskBandDefinition,
  type VulnerabilityRules,
} from "@/lib/types";

export class DataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataValidationError";
  }
}

function fail(path: string, expected: string): never {
  throw new DataValidationError(`Invalid data at ${path}: expected ${expected}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkHazardValues(value: unknown, path: string): void {
  if (!isRecord(value)) fail(path, "an object of hazard values");
  for (const hazard of HAZARD_IDS) {
    const v = value[hazard];
    if (v !== null && !isOrdinal(v)) {
      fail(`${path}.${hazard}`, "an integer 1–5 or null");
    }
  }
}

function checkString(value: unknown, path: string): void {
  if (typeof value !== "string" || value.trim() === "") fail(path, "a non-empty string");
}

function checkStringList(value: unknown, path: string): void {
  if (!Array.isArray(value)) fail(path, "an array of strings");
  value.forEach((v: unknown, i: number) => checkString(v, `${path}[${i}]`));
}

/**
 * Checks that `list` has exactly one entry for each id in `ids` and nothing
 * else, and runs `check` on each entry.
 */
function checkIdList(
  list: unknown,
  ids: readonly string[],
  path: string,
  check: (entry: Record<string, unknown>, entryPath: string) => void,
): void {
  if (!Array.isArray(list)) fail(path, "an array");
  const seen = new Set<string>();
  list.forEach((entry: unknown, i: number) => {
    const entryPath = `${path}[${i}]`;
    if (!isRecord(entry)) fail(entryPath, "an object");
    if (!ids.includes(entry.id as string)) fail(`${entryPath}.id`, `one of ${ids.join(", ")}`);
    if (seen.has(entry.id as string)) fail(`${entryPath}.id`, `"${String(entry.id)}" only once`);
    seen.add(entry.id as string);
    check(entry, entryPath);
  });
  for (const id of ids) {
    if (!seen.has(id)) fail(path, `an entry for "${id}"`);
  }
}

function checkCoordinates(value: unknown, path: string): void {
  if (!isRecord(value)) fail(path, "{ latitude, longitude, precision }");
  for (const [axis, limit] of [
    ["latitude", 90],
    ["longitude", 180],
  ] as const) {
    const v = value[axis];
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > limit) {
      fail(`${path}.${axis}`, `a number from -${limit} to ${limit}`);
    }
  }
  // Coordinates are only ever approximate town-centre points, never a project site.
  if (value.precision !== "approximate-town-centre") {
    fail(`${path}.precision`, '"approximate-town-centre"');
  }
}

/** The bands must be provisional, in RISK_BAND_IDS order, and cover 0–100 with no gap or overlap. */
function checkRiskBands(value: unknown): void {
  if (!isRecord(value)) fail("riskBands", "an object");
  if (value.provisional !== true) fail("riskBands.provisional", "true (bands are still provisional)");
  if (!Array.isArray(value.bands) || value.bands.length !== RISK_BAND_IDS.length) {
    fail("riskBands.bands", `${RISK_BAND_IDS.length} bands`);
  }
  let expectedMin = 0;
  value.bands.forEach((b: unknown, i: number) => {
    const path = `riskBands.bands[${i}]`;
    if (!isRecord(b)) fail(path, "an object");
    if (b.band !== RISK_BAND_IDS[i]) fail(`${path}.band`, `"${RISK_BAND_IDS[i]}"`);
    checkString(b.label, `${path}.label`);
    if (b.min !== expectedMin) fail(`${path}.min`, `${expectedMin} (no gap or overlap)`);
    if (!Number.isInteger(b.max) || (b.max as number) < (b.min as number) || (b.max as number) > 100) {
      fail(`${path}.max`, `an integer from ${expectedMin} to 100`);
    }
    expectedMin = (b.max as number) + 1;
  });
  if (expectedMin !== 101) fail("riskBands.bands", "bands that end at 100");
}

export function parseClimateDataset(raw: unknown): ClimateDataset {
  if (!isRecord(raw)) fail("root", "an object");
  if (!isRecord(raw.meta) || raw.meta.status !== "synthetic-demonstration") {
    fail("meta.status", '"synthetic-demonstration"');
  }
  checkString(raw.meta.title, "meta.title");
  checkString(raw.meta.version, "meta.version");
  checkString(raw.meta.disclaimer, "meta.disclaimer");
  checkStringList(raw.meta.assumptions, "meta.assumptions");
  if (!Array.isArray(raw.meta.potentialValidationSources)) {
    fail("meta.potentialValidationSources", "an array");
  }
  raw.meta.potentialValidationSources.forEach((source: unknown, i: number) => {
    const path = `meta.potentialValidationSources[${i}]`;
    if (!isRecord(source)) fail(path, "{ name, role }");
    checkString(source.name, `${path}.name`);
    checkString(source.role, `${path}.role`);
  });

  checkIdList(raw.hazards, HAZARD_IDS, "hazards", (h, path) => {
    checkString(h.label, `${path}.label`);
    checkString(h.description, `${path}.description`);
  });
  checkIdList(raw.horizons, HORIZONS, "horizons", (h, path) => checkString(h.label, `${path}.label`));

  checkIdList(raw.locations, LOCATION_IDS, "locations", (loc, path) => {
    checkString(loc.name, `${path}.name`);
    checkString(loc.state, `${path}.state`);
    checkCoordinates(loc.coordinates, `${path}.coordinates`);
    checkHazardValues(loc.exposure, `${path}.exposure`);
    if (!isRecord(loc.severity)) fail(`${path}.severity`, "an object keyed by horizon");
    for (const h of HORIZONS) {
      checkHazardValues(loc.severity[h], `${path}.severity.${h}`);
    }
    if (typeof loc.provenance !== "string") fail(`${path}.provenance`, "a string");
    checkStringList(loc.assumptions, `${path}.assumptions`);
  });

  checkRiskBands(raw.riskBands);
  return raw as unknown as ClimateDataset;
}

export function parseVulnerabilityRules(raw: unknown): VulnerabilityRules {
  if (!isRecord(raw)) fail("root", "an object");
  if (!isRecord(raw.hazardCharacteristic)) fail("hazardCharacteristic", "an object");

  // One characteristic per hazard, and no characteristic reused (no double counting).
  const used = new Set<string>();
  for (const hazard of HAZARD_IDS) {
    const c = raw.hazardCharacteristic[hazard];
    if (!CHARACTERISTIC_IDS.includes(c as never)) {
      fail(`hazardCharacteristic.${hazard}`, "a known characteristic id");
    }
    if (used.has(c as string)) {
      fail(`hazardCharacteristic.${hazard}`, "a characteristic not used by another hazard");
    }
    used.add(c as string);
  }

  checkIdList(raw.characteristics, CHARACTERISTIC_IDS, "characteristics", (def, path) => {
    checkString(def.label, `${path}.label`);
    checkString(def.help, `${path}.help`);
    if (!Array.isArray(def.options) || def.options.length === 0) {
      fail(`characteristics.${String(def.id)}`, "a definition with options");
    }
    const optionIds = new Set<string>();
    def.options.forEach((o: unknown, i: number) => {
      if (
        !isRecord(o) ||
        typeof o.id !== "string" ||
        o.id === "" ||
        typeof o.label !== "string" ||
        !isOrdinal(o.vulnerability)
      ) {
        fail(`characteristics.${String(def.id)}.options[${i}]`, "{ id, label, vulnerability 1–5 }");
      }
      if (optionIds.has(o.id)) fail(`characteristics.${String(def.id)}.options[${i}].id`, "a unique option id");
      optionIds.add(o.id);
    });
  });

  checkIdList(raw.buildingTypes, BUILDING_TYPES, "buildingTypes", (bt, path) => {
    if (bt.criticalityAdjustment !== 0 && bt.criticalityAdjustment !== 1) {
      fail(`buildingTypes.${String(bt.id)}`, "an entry with criticalityAdjustment 0 or 1");
    }
    checkString(bt.label, `${path}.label`);
    checkString(bt.rationale, `${path}.rationale`);
  });

  checkString(raw.version, "version");
  checkStringList(raw.assumptions, "assumptions");
  return raw as unknown as VulnerabilityRules;
}

export function parseInterventionRules(
  raw: unknown,
  vulnerability: VulnerabilityRules,
): InterventionRules {
  if (!isRecord(raw) || !Array.isArray(raw.rules)) fail("rules", "an array");
  checkString(raw.version, "version");
  const ruleIds = new Set<string>();
  raw.rules.forEach((rule: unknown, i: number) => {
    const path = `rules[${i}]`;
    if (!isRecord(rule)) fail(path, "an object");
    checkString(rule.id, `${path}.id`);
    if (ruleIds.has(rule.id as string)) fail(`${path}.id`, "a unique rule id");
    ruleIds.add(rule.id as string);
    if (!HAZARD_IDS.includes(rule.hazard as never)) fail(`${path}.hazard`, "a known hazard id");
    for (const field of ["title", "description", "rationale", "assumption"]) {
      checkString(rule[field], `${path}.${field}`);
    }
  });
  if (raw.rules.length !== HAZARD_IDS.length) fail("rules", "exactly one rule per hazard");
  for (const hazard of HAZARD_IDS) {
    const rule = raw.rules.find((r: unknown) => isRecord(r) && r.hazard === hazard);
    if (!isRecord(rule)) fail(`rules.${hazard}`, "a rule for every hazard");
    if (rule.characteristic !== vulnerability.hazardCharacteristic[hazard]) {
      fail(`rules.${hazard}.characteristic`, "the characteristic mapped to this hazard");
    }
    const def = vulnerability.characteristics.find((c) => c.id === rule.characteristic)!;
    const optionIds = new Set(def.options.map((o) => o.id));
    if (!isRecord(rule.upgrade)) fail(`rules.${hazard}.upgrade`, "an object");
    for (const id of optionIds) {
      const to = rule.upgrade[id];
      if (typeof to !== "string" || !optionIds.has(to)) {
        fail(`rules.${hazard}.upgrade.${id}`, "a valid option id");
      }
    }
    for (const id of Object.keys(rule.upgrade)) {
      if (!optionIds.has(id)) fail(`rules.${hazard}.upgrade.${id}`, "only option ids of the characteristic");
    }
  }
  return raw as unknown as InterventionRules;
}

export const climateDataset = parseClimateDataset(climateJson);
export const vulnerabilityRules = parseVulnerabilityRules(vulnerabilityJson);
export const interventionRules = parseInterventionRules(interventionJson, vulnerabilityRules);

// ---------------------------------------------------------------------------
// Label helpers for the UI
// ---------------------------------------------------------------------------

export function hazardLabel(id: string): string {
  return climateDataset.hazards.find((h) => h.id === id)?.label ?? id;
}

/** The provisional score range and label of a band, from the dataset. */
export function riskBand(band: RiskBand): RiskBandDefinition {
  return climateDataset.riskBands.bands.find((b) => b.band === band)!;
}

export function bandLabel(band: RiskBand): string {
  return riskBand(band).label;
}

export function characteristicDefinition(id: string) {
  return vulnerabilityRules.characteristics.find((c) => c.id === id);
}

export function optionLabel(characteristicId: string, optionId: string): string {
  return (
    characteristicDefinition(characteristicId)?.options.find((o) => o.id === optionId)?.label ??
    "Unavailable"
  );
}
