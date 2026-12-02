// Project-input cases shared by the client tests (tests/schema.test.ts) and
// the server tests (tests/api/project-input.test.ts), so both uses of the
// shared schema are proven to give the same answer.
import { DEMO_PROJECT } from "@/lib/demo-project";
import { VALIDATION_MESSAGES as M } from "@/lib/schema";
import type { ProjectInput } from "@/lib/types";

const demo = (): Record<string, unknown> => structuredClone(DEMO_PROJECT) as unknown as Record<string, unknown>;
const withField = (field: string, value: unknown) => ({ ...demo(), [field]: value });
const withCharacteristic = (id: string, value: unknown) => ({
  ...demo(),
  characteristics: { ...DEMO_PROJECT.characteristics, [id]: value },
});
const without = (field: string) => {
  const d = demo();
  delete d[field];
  return d;
};

const ALL_CHARACTERISTIC_ERRORS = {
  floorElevation: M.characteristic("Floor elevation relative to assumed flood level"),
  drainageAdequacy: M.characteristic("Drainage adequacy"),
  roofWindResistance: M.characteristic("Roof and wind resistance"),
  thermalEnvelope: M.characteristic("Thermal envelope"),
  moistureResistance: M.characteristic("Moisture resistance"),
};

export interface ValidCase {
  name: string;
  raw: unknown;
  value: ProjectInput;
}

export interface InvalidCase {
  name: string;
  raw: unknown;
  errors: Record<string, string>;
}

export const VALID_CASES: ValidCase[] = [
  { name: "the demonstration project", raw: demo(), value: DEMO_PROJECT },
  {
    name: "a name with surrounding spaces (trimmed)",
    raw: withField("projectName", "  Clinic  "),
    value: { ...DEMO_PROJECT, projectName: "Clinic" },
  },
  {
    name: "a 100-character name",
    raw: withField("projectName", "x".repeat(100)),
    value: { ...DEMO_PROJECT, projectName: "x".repeat(100) },
  },
  {
    name: "a design lifespan sent as a string (coerced)",
    raw: withField("designLifespan", "75"),
    value: { ...DEMO_PROJECT, designLifespan: 75 },
  },
  {
    name: "unknown extra fields (dropped)",
    raw: { ...demo(), admin: true, characteristics: { ...DEMO_PROJECT.characteristics, colour: "red" } },
    value: DEMO_PROJECT,
  },
];

export const INVALID_CASES: InvalidCase[] = [
  { name: "a blank name", raw: withField("projectName", "   "), errors: { projectName: M.projectNameMissing } },
  { name: "a missing name", raw: without("projectName"), errors: { projectName: M.projectNameMissing } },
  { name: "a name that is not text", raw: withField("projectName", 42), errors: { projectName: M.projectNameMissing } },
  {
    name: "a 101-character name",
    raw: withField("projectName", "x".repeat(101)),
    errors: { projectName: M.projectNameTooLong },
  },
  { name: "an unknown location", raw: withField("location", "kuala-lumpur"), errors: { location: M.location } },
  { name: "no location", raw: withField("location", ""), errors: { location: M.location } },
  { name: "an unknown building type", raw: withField("buildingType", "warehouse"), errors: { buildingType: M.buildingType } },
  { name: "a 30-year lifespan", raw: withField("designLifespan", 30), errors: { designLifespan: M.designLifespan } },
  { name: "an empty lifespan", raw: withField("designLifespan", ""), errors: { designLifespan: M.designLifespan } },
  { name: "a non-numeric lifespan", raw: withField("designLifespan", "fifty"), errors: { designLifespan: M.designLifespan } },
  { name: "an unknown horizon", raw: withField("horizon", "2100"), errors: { horizon: M.horizon } },
  {
    name: "an unknown characteristic option",
    raw: withCharacteristic("thermalEnvelope", "excellent"),
    errors: { thermalEnvelope: "Select a value for thermal envelope." },
  },
  {
    name: "an empty characteristic (the form's Select…)",
    raw: withCharacteristic("floorElevation", ""),
    errors: { floorElevation: ALL_CHARACTERISTIC_ERRORS.floorElevation },
  },
  {
    name: "characteristics that are not an object",
    raw: withField("characteristics", "all good"),
    errors: ALL_CHARACTERISTIC_ERRORS,
  },
  {
    name: "the Validation errors screen (mockup 5)",
    raw: { ...withCharacteristic("thermalEnvelope", ""), projectName: "" },
    errors: { projectName: "Enter a project name.", thermalEnvelope: "Select a value for thermal envelope." },
  },
  {
    name: "an empty object",
    raw: {},
    errors: {
      projectName: M.projectNameMissing,
      location: M.location,
      buildingType: M.buildingType,
      designLifespan: M.designLifespan,
      horizon: M.horizon,
      ...ALL_CHARACTERISTIC_ERRORS,
    },
  },
];
