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
  type ClimateDataset,
  type InterventionRules,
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

export function parseClimateDataset(raw: unknown): ClimateDataset {
  if (!isRecord(raw)) fail("root", "an object");
  if (!isRecord(raw.meta) || raw.meta.status !== "synthetic-demonstration") {
    fail("meta.status", '"synthetic-demonstration"');
  }
  if (!Array.isArray(raw.locations)) fail("locations", "an array");

  const seen = new Set<string>();
  raw.locations.forEach((loc: unknown, i: number) => {
    const path = `locations[${i}]`;
    if (!isRecord(loc)) fail(path, "an object");
    if (!LOCATION_IDS.includes(loc.id as never)) fail(`${path}.id`, "a known location id");
    seen.add(loc.id as string);
    checkHazardValues(loc.exposure, `${path}.exposure`);
    if (!isRecord(loc.severity)) fail(`${path}.severity`, "an object keyed by horizon");
    for (const h of HORIZONS) {
      checkHazardValues(loc.severity[h], `${path}.severity.${h}`);
    }
    if (typeof loc.provenance !== "string") fail(`${path}.provenance`, "a string");
  });
  for (const id of LOCATION_IDS) {
    if (!seen.has(id)) fail("locations", `an entry for "${id}"`);
  }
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

  if (!Array.isArray(raw.characteristics)) fail("characteristics", "an array");
  for (const id of CHARACTERISTIC_IDS) {
    const def = raw.characteristics.find((c: unknown) => isRecord(c) && c.id === id);
    if (!isRecord(def) || !Array.isArray(def.options) || def.options.length === 0) {
      fail(`characteristics.${id}`, "a definition with options");
    }
    def.options.forEach((o: unknown, i: number) => {
      if (!isRecord(o) || typeof o.id !== "string" || !isOrdinal(o.vulnerability)) {
        fail(`characteristics.${id}.options[${i}]`, "{ id, label, vulnerability 1–5 }");
      }
    });
  }

  if (!Array.isArray(raw.buildingTypes)) fail("buildingTypes", "an array");
  for (const id of BUILDING_TYPES) {
    const bt = raw.buildingTypes.find((b: unknown) => isRecord(b) && b.id === id);
    if (!isRecord(bt) || (bt.criticalityAdjustment !== 0 && bt.criticalityAdjustment !== 1)) {
      fail(`buildingTypes.${id}`, "an entry with criticalityAdjustment 0 or 1");
    }
  }
  return raw as unknown as VulnerabilityRules;
}

export function parseInterventionRules(
  raw: unknown,
  vulnerability: VulnerabilityRules,
): InterventionRules {
  if (!isRecord(raw) || !Array.isArray(raw.rules)) fail("rules", "an array");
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

export function characteristicDefinition(id: string) {
  return vulnerabilityRules.characteristics.find((c) => c.id === id);
}

export function optionLabel(characteristicId: string, optionId: string): string {
  return (
    characteristicDefinition(characteristicId)?.options.find((o) => o.id === optionId)?.label ??
    "Unavailable"
  );
}
