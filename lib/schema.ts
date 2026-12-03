/**
 * Shared project-input schema (ticket 05, architecture §8.3).
 *
 * The one validation boundary between untrusted input and the domain, used by
 * the form in the browser and by every API endpoint that accepts project
 * input (`lib/server/project-input.ts`), so the server never accepts what the
 * form rejects, or the reverse. Safe to import on the client.
 *
 * Characteristic options are checked against the rules passed in: in the
 * browser the bundled dataset until the reference-data API (#21) supplies the
 * live one; on the server always the live dataset version (#6).
 */
import * as z from "zod/mini";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  DESIGN_LIFESPANS,
  HORIZONS,
  LOCATION_IDS,
  type BuildingCharacteristics,
  type CharacteristicId,
  type ProjectInput,
  type ValidationErrors,
  type ValidationResult,
  type VulnerabilityRules,
} from "@/lib/types";

/** Longest project name, after trimming. Also enforced by the database (ticket 03). */
export const PROJECT_NAME_MAX_LENGTH = 100;

/** Every message the form can show. The Validation errors screen uses only these. */
export const VALIDATION_MESSAGES = {
  projectNameMissing: "Enter a project name.",
  projectNameTooLong: `Use ${PROJECT_NAME_MAX_LENGTH} characters or fewer.`,
  location: "Select a project location.",
  buildingType: "Select a building type.",
  designLifespan: "Select a design lifespan.",
  horizon: "Select an assessment horizon.",
  characteristic: (label: string) => `Select a value for ${label.toLowerCase()}.`,
} as const;

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

// zod/mini: the same validation as "zod" with a much smaller browser bundle.
const preprocess = <T>(fn: (value: unknown) => unknown, schema: z.ZodMiniType<T>) =>
  z.pipe(z.transform(fn), schema);

/** Builds the schema for one set of vulnerability rules (their option ids per characteristic). */
function buildSchema(rules: VulnerabilityRules): z.ZodMiniType<ProjectInput> {
  const characteristicShape = Object.fromEntries(
    CHARACTERISTIC_IDS.map((id) => {
      const def = rules.characteristics.find((c) => c.id === id);
      const message = VALIDATION_MESSAGES.characteristic(def?.label ?? id);
      const optionIds = def?.options.map((o) => o.id) ?? [];
      // An unknown option is the same mistake as no option: the user must pick one from the list.
      return [id, z.string({ error: message }).check(z.refine((v) => optionIds.includes(v), { error: message }))];
    }),
  ) as unknown as Record<CharacteristicId, z.ZodMiniType<string>>;

  return preprocess(
    asObject,
    z.object({
      // Trimmed before checking; anything but a string counts as empty.
      projectName: preprocess(
        (v) => (typeof v === "string" ? v.trim() : ""),
        z
          .string()
          .check(
            z.minLength(1, { error: VALIDATION_MESSAGES.projectNameMissing }),
            z.maxLength(PROJECT_NAME_MAX_LENGTH, { error: VALIDATION_MESSAGES.projectNameTooLong }),
          ),
      ),
      location: z.enum(LOCATION_IDS, { error: VALIDATION_MESSAGES.location }),
      buildingType: z.enum(BUILDING_TYPES, { error: VALIDATION_MESSAGES.buildingType }),
      // Form selects submit strings; "50" and 50 are the same lifespan.
      designLifespan: preprocess(
        (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
        z.literal(DESIGN_LIFESPANS, { error: VALIDATION_MESSAGES.designLifespan }),
      ),
      horizon: z.enum(HORIZONS, { error: VALIDATION_MESSAGES.horizon }),
      characteristics: preprocess(asObject, z.object(characteristicShape)),
    }),
  ) as z.ZodMiniType<ProjectInput>;
}

// The form validates on every keystroke; build each rules object's schema once.
const schemas = new WeakMap<VulnerabilityRules, z.ZodMiniType<ProjectInput>>();

/** The Zod schema for project input, checked against `rules`. */
export function projectInputSchema(rules: VulnerabilityRules): z.ZodMiniType<ProjectInput> {
  let schema = schemas.get(rules);
  if (!schema) {
    schema = buildSchema(rules);
    schemas.set(rules, schema);
  }
  return schema;
}

/**
 * Per-field messages from Zod issues, keyed like the form fields: top-level
 * fields by name, characteristics by characteristic id. First message wins.
 */
function toValidationErrors(issues: readonly z.core.$ZodIssue[]): ValidationErrors {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const [first, second] = issue.path;
    const key = String(first === "characteristics" && second !== undefined ? second : (first ?? "input"));
    errors[key] ??= issue.message;
  }
  return errors as ValidationErrors;
}

/**
 * Validates untrusted project input. Never throws. Returns the typed input,
 * with the name trimmed and the lifespan as a number, or a message per field.
 */
export function validateProjectInput(raw: unknown, rules: VulnerabilityRules): ValidationResult {
  const result = projectInputSchema(rules).safeParse(raw);
  if (result.success) {
    const { characteristics, ...rest } = result.data;
    // Only the known characteristics, in a fixed order.
    const ordered = Object.fromEntries(
      CHARACTERISTIC_IDS.map((id) => [id, characteristics[id]]),
    ) as BuildingCharacteristics;
    return { ok: true, value: { ...rest, characteristics: ordered } };
  }
  return { ok: false, errors: toValidationErrors(result.error.issues) };
}
