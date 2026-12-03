// Reference data in the browser (ticket 19): validation of the API response
// and the label helpers that replaced the lib/data.ts ones.
import { describe, expect, it } from "vitest";
import { climateDataset, DataValidationError, vulnerabilityRules } from "@/lib/data";
import { BUNDLED_REFERENCE_DATA, createLabels, parseReferenceData } from "@/lib/reference-data";

const fromApi = () => JSON.parse(JSON.stringify({ ...BUNDLED_REFERENCE_DATA, checksum: "f".repeat(64) }));

describe("parseReferenceData", () => {
  it("accepts the bundled dataset as the API sends it", () => {
    const parsed = parseReferenceData(fromApi());
    expect(parsed.climate).toEqual(climateDataset);
    expect(parsed.version).toBe(climateDataset.meta.version);
  });

  it("keeps a null value null through JSON", () => {
    const raw = fromApi();
    raw.climate.locations[2].exposure.humidity = null;
    expect(parseReferenceData(JSON.parse(JSON.stringify(raw))).climate.locations[2].exposure.humidity).toBeNull();
  });

  it.each([
    ["no body", () => null],
    ["a D4 violation", () => {
      const r = fromApi();
      r.vulnerability.hazardCharacteristic.flooding = "drainageAdequacy";
      return r;
    }],
    ["a non-synthetic status", () => {
      const r = fromApi();
      r.climate.meta.status = "validated";
      return r;
    }],
    ["a version that does not match the data", () => ({ ...fromApi(), version: "9.9.9" })],
    ["a malformed checksum", () => ({ ...fromApi(), checksum: "abc" })],
  ])("rejects %s", (_, make) => {
    expect(() => parseReferenceData(make())).toThrow(DataValidationError);
  });
});

describe("createLabels", () => {
  const labels = createLabels(BUNDLED_REFERENCE_DATA);

  it("gives the same labels the page showed before", () => {
    expect(labels.hazardLabel("flooding")).toBe("Flooding");
    expect(labels.hazardLabel("unknown")).toBe("unknown");
    expect(labels.characteristicDefinition("thermalEnvelope")?.label).toBe("Thermal envelope");
    expect(labels.optionLabel("floorElevation", "at")).toBe("At assumed flood level");
    expect(labels.optionLabel("floorElevation", "nope")).toBe("Unavailable");
    expect(labels.bandLabel("very-high")).toBe("Very High");
    expect(labels.riskBand("moderate")).toEqual({ band: "moderate", label: "Moderate", min: 21, max: 40 });
  });

  it("follows the data it is given", () => {
    const data = structuredClone(BUNDLED_REFERENCE_DATA);
    data.climate.hazards[1].label = "River flooding";
    data.vulnerability = structuredClone(vulnerabilityRules);
    expect(createLabels(data).hazardLabel("flooding")).toBe("River flooding");
  });
});
