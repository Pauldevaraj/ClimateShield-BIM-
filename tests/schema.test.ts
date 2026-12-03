// The shared project-input schema as the form uses it (ticket 05).
import { describe, expect, it } from "vitest";
import { vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { projectInputSchema, VALIDATION_MESSAGES, validateProjectInput, validateProjectName } from "@/lib/schema";
import { INVALID_CASES, VALID_CASES } from "./fixtures/validation-cases";

describe("validateProjectInput (client use)", () => {
  it.each(VALID_CASES)("accepts $name", ({ raw, value }) => {
    expect(validateProjectInput(raw, vulnerabilityRules)).toEqual({ ok: true, value });
  });

  it.each(INVALID_CASES)("rejects $name with the form's messages", ({ raw, errors }) => {
    expect(validateProjectInput(raw, vulnerabilityRules)).toEqual({ ok: false, errors });
  });

  it.each([null, undefined, 42, "text", [], true])("never throws on non-object input %p", (raw) => {
    const result = validateProjectInput(raw, vulnerabilityRules);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toHaveLength(10);
  });

  it("only ever produces messages defined by the shared schema", () => {
    const known = new Set<string>([
      VALIDATION_MESSAGES.projectNameMissing,
      VALIDATION_MESSAGES.projectNameTooLong,
      VALIDATION_MESSAGES.location,
      VALIDATION_MESSAGES.buildingType,
      VALIDATION_MESSAGES.designLifespan,
      VALIDATION_MESSAGES.horizon,
      ...vulnerabilityRules.characteristics.map((c) => VALIDATION_MESSAGES.characteristic(c.label)),
    ]);
    for (const { raw } of INVALID_CASES) {
      const result = validateProjectInput(raw, vulnerabilityRules);
      if (result.ok) throw new Error("expected invalid");
      for (const message of Object.values(result.errors)) expect(known).toContain(message);
    }
  });

  it("checks options against the rules it is given (the live dataset on the server)", () => {
    const rules = structuredClone(vulnerabilityRules);
    const def = rules.characteristics.find((c) => c.id === "floorElevation")!;
    def.options = def.options.filter((o) => o.id !== DEMO_PROJECT.characteristics.floorElevation);
    expect(validateProjectInput(DEMO_PROJECT, vulnerabilityRules).ok).toBe(true);
    expect(validateProjectInput(DEMO_PROJECT, rules)).toEqual({
      ok: false,
      errors: { floorElevation: "Select a value for floor elevation relative to assumed flood level." },
    });
  });

  it("builds the schema once per rules object", () => {
    expect(projectInputSchema(vulnerabilityRules)).toBe(projectInputSchema(vulnerabilityRules));
    expect(projectInputSchema(structuredClone(vulnerabilityRules))).not.toBe(projectInputSchema(vulnerabilityRules));
  });
});

// Rename (PATCH /api/v1/projects/{id}) checks the name on its own; it must
// give exactly the answer the whole-input check gives for the same name.
describe("validateProjectName (rename)", () => {
  const names = [...VALID_CASES, ...INVALID_CASES]
    .map(({ raw }) => (raw as Record<string, unknown> | null)?.projectName)
    .concat(["  Annex B  ", "a".repeat(100), "a".repeat(101), "", "   ", 7, null, undefined]);

  it.each(names.map((name) => [name]))("agrees with validateProjectInput for %p", (name) => {
    const whole = validateProjectInput({ ...DEMO_PROJECT, projectName: name }, vulnerabilityRules);
    const alone = validateProjectName(name);
    if (whole.ok) expect(alone).toEqual({ ok: true, value: whole.value.projectName });
    else expect(alone).toEqual({ ok: false, message: whole.errors.projectName });
  });
});
