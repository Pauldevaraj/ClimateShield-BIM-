import { describe, expect, it } from "vitest";
import {
  climateDataset,
  parseClimateDataset,
  parseVulnerabilityRules,
  vulnerabilityRules,
} from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import {
  assessAcrossHorizons,
  assessHazard,
  assessProject,
  calculateScore,
  deriveVulnerability,
  overallPriority,
  scoreToBand,
  validateProjectInput,
} from "@/lib/risk-engine";
import type { ClimateDataset, HazardResult, ProjectInput } from "@/lib/types";

const BANDS = climateDataset.riskBands.bands;

function cloneDataset(): ClimateDataset {
  return structuredClone(climateDataset);
}

describe("calculateScore", () => {
  it("applies severity × exposure × vulnerability scaled to 0–100", () => {
    expect(calculateScore(1, 1, 1)).toEqual({ rawRisk: 1, score: 1 });
    expect(calculateScore(5, 5, 5)).toEqual({ rawRisk: 125, score: 100 });
    expect(calculateScore(4, 4, 5)).toEqual({ rawRisk: 80, score: 64 });
    expect(calculateScore(3, 3, 3)).toEqual({ rawRisk: 27, score: 22 });
  });

  it.each([
    [0, 3, 3],
    [6, 3, 3],
    [3, 2.5, 3],
    [3, 3, Number.NaN],
  ])("rejects non-ordinal inputs (%s, %s, %s)", (s, e, v) => {
    expect(() => calculateScore(s, e, v)).toThrow(RangeError);
  });
});

describe("scoreToBand", () => {
  it.each([
    [0, "low"],
    [20, "low"],
    [21, "moderate"],
    [40, "moderate"],
    [41, "high"],
    [60, "high"],
    [61, "very-high"],
    [100, "very-high"],
  ])("score %i is %s", (score, band) => {
    expect(scoreToBand(score, BANDS)).toBe(band);
  });

  it("rejects scores outside 0–100", () => {
    expect(() => scoreToBand(-1, BANDS)).toThrow(RangeError);
    expect(() => scoreToBand(101, BANDS)).toThrow(RangeError);
  });

  it("keeps the dataset bands equal to the old hard-coded RISK_BANDS", () => {
    // Copy of the RISK_BANDS constant removed from lib/risk-engine.ts in ticket 04.
    const OLD_RISK_BANDS = [
      { band: "low", label: "Low", min: 0, max: 20 },
      { band: "moderate", label: "Moderate", min: 21, max: 40 },
      { band: "high", label: "High", min: 41, max: 60 },
      { band: "very-high", label: "Very High", min: 61, max: 100 },
    ];
    expect(BANDS).toEqual(OLD_RISK_BANDS);
    for (let score = 0; score <= 100; score++) {
      const old = OLD_RISK_BANDS.find((b) => score >= b.min && score <= b.max)!.band;
      expect(scoreToBand(score, BANDS)).toBe(old);
    }
  });

  it("uses the bands from the dataset, not fixed thresholds", () => {
    const tuned = structuredClone(BANDS);
    tuned[0].max = 30;
    tuned[1].min = 31;
    expect(scoreToBand(25, tuned)).toBe("low");
  });
});

describe("deriveVulnerability", () => {
  it("uses only the characteristic mapped to the hazard", () => {
    const v = deriveVulnerability("flooding", DEMO_PROJECT.characteristics, "government-office", vulnerabilityRules);
    expect(v).toEqual({ vulnerability: 4, characteristic: "floorElevation", option: "at" });
  });

  it("adds the healthcare criticality adjustment and clamps at 5", () => {
    const chars = { ...DEMO_PROJECT.characteristics, floorElevation: "below" };
    expect(deriveVulnerability("flooding", chars, "healthcare-facility", vulnerabilityRules)?.vulnerability).toBe(5);
    expect(deriveVulnerability("flooding", DEMO_PROJECT.characteristics, "healthcare-facility", vulnerabilityRules)?.vulnerability).toBe(5);
  });

  it("returns null for missing or unknown characteristic values", () => {
    const { floorElevation: _omit, ...rest } = DEMO_PROJECT.characteristics;
    void _omit;
    expect(deriveVulnerability("flooding", rest, "school", vulnerabilityRules)).toBeNull();
    expect(
      deriveVulnerability("flooding", { ...DEMO_PROJECT.characteristics, floorElevation: "bogus" }, "school", vulnerabilityRules),
    ).toBeNull();
  });

  it("never maps two hazards to the same characteristic", () => {
    const used = Object.values(vulnerabilityRules.hazardCharacteristic);
    expect(new Set(used).size).toBe(used.length);
  });
});

describe("assessProject", () => {
  it("scores all five hazards for the demonstration project", () => {
    const a = assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules);
    expect(a.hazards).toHaveLength(5);
    const scores = Object.fromEntries(
      a.hazards.map((h) => [h.hazard, h.status === "available" ? h.score : null]),
    );
    expect(scores).toEqual({
      "extreme-rainfall": 51,
      flooding: 64,
      "extreme-heat": 48,
      humidity: 38,
      "strong-winds": 13,
    });
    expect(a.overall).toEqual({
      status: "available",
      hazard: "flooding",
      score: 64,
      band: "very-high",
      partial: false,
    });
  });

  it("is deterministic", () => {
    expect(assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules)).toEqual(
      assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules),
    );
  });

  it("responds to a change in the relevant characteristic only", () => {
    const before = assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules);
    const after = assessProject(
      { ...DEMO_PROJECT, characteristics: { ...DEMO_PROJECT.characteristics, floorElevation: "well-above" } },
      climateDataset,
      vulnerabilityRules,
    );
    before.hazards.forEach((h, i) => {
      if (h.hazard === "flooding") expect(after.hazards[i]).not.toEqual(h);
      else expect(after.hazards[i]).toEqual(h);
    });
  });

  it("responds to a change in horizon via severity only", () => {
    const byHorizon = assessAcrossHorizons(DEMO_PROJECT, climateDataset, vulnerabilityRules);
    const f2026 = byHorizon["2026"].hazards[1];
    const f2075 = byHorizon["2075"].hazards[1];
    if (f2026.status !== "available" || f2075.status !== "available") throw new Error("expected scores");
    expect(f2026.exposure).toBe(f2075.exposure);
    expect(f2026.vulnerability).toBe(f2075.vulnerability);
    expect(f2075.severity).toBeGreaterThan(f2026.severity);
  });
});

describe("missing data", () => {
  it("reports a missing severity as unavailable, never as zero", () => {
    const ds = cloneDataset();
    ds.locations[0].severity["2050"].flooding = null;
    const r = assessHazard("flooding", DEMO_PROJECT, ds, vulnerabilityRules);
    expect(r).toEqual({ status: "unavailable", hazard: "flooding", missing: ["severity"] });
    expect(r).not.toHaveProperty("score");
  });

  it("lists every missing input", () => {
    const ds = cloneDataset();
    ds.locations[0].severity["2050"].flooding = null;
    ds.locations[0].exposure.flooding = null;
    const input: ProjectInput = {
      ...DEMO_PROJECT,
      characteristics: { ...DEMO_PROJECT.characteristics, floorElevation: "" },
    };
    const r = assessHazard("flooding", input, ds, vulnerabilityRules);
    expect(r).toEqual({
      status: "unavailable",
      hazard: "flooding",
      missing: ["severity", "exposure", "vulnerability"],
    });
  });

  it("rejects datasets with invalid values but accepts null", () => {
    const ds = cloneDataset();
    ds.locations[0].exposure.flooding = null;
    expect(() => parseClimateDataset(ds)).not.toThrow();
    (ds.locations[0].exposure as Record<string, unknown>).flooding = 0;
    expect(() => parseClimateDataset(ds)).toThrow(/exposure\.flooding/);
  });

  it("rejects vulnerability rules that double count a characteristic", () => {
    const rules = structuredClone(vulnerabilityRules);
    rules.hazardCharacteristic["extreme-rainfall"] = "floorElevation";
    expect(() => parseVulnerabilityRules(rules)).toThrow(/not used by another hazard/);
  });
});

describe("overallPriority", () => {
  const avail = (hazard: HazardResult["hazard"], score: number): HazardResult => ({
    status: "available",
    hazard,
    severity: 1,
    exposure: 1,
    vulnerability: 1,
    rawRisk: 1,
    score,
    band: scoreToBand(score, BANDS),
    characteristic: "floorElevation",
    characteristicOption: "at",
  });

  it("uses the highest score rather than an average", () => {
    const o = overallPriority([avail("extreme-rainfall", 10), avail("flooding", 80), avail("humidity", 10)]);
    expect(o).toMatchObject({ hazard: "flooding", score: 80, band: "very-high" });
  });

  it("breaks ties by the fixed hazard order", () => {
    const o = overallPriority([avail("extreme-rainfall", 50), avail("flooding", 50)]);
    expect(o).toMatchObject({ hazard: "extreme-rainfall" });
  });

  it("flags partial results and handles all-missing input", () => {
    const missing: HazardResult = { status: "unavailable", hazard: "humidity", missing: ["severity"] };
    expect(overallPriority([avail("flooding", 30), missing])).toMatchObject({ partial: true });
    expect(overallPriority([missing])).toEqual({ status: "unavailable" });
    expect(overallPriority([])).toEqual({ status: "unavailable" });
  });
});

describe("validateProjectInput", () => {
  it("accepts the demonstration project", () => {
    expect(validateProjectInput(DEMO_PROJECT, vulnerabilityRules)).toEqual({ ok: true, value: DEMO_PROJECT });
  });

  it("coerces a design lifespan submitted as a string", () => {
    const r = validateProjectInput({ ...DEMO_PROJECT, designLifespan: "75" }, vulnerabilityRules);
    expect(r.ok && r.value.designLifespan).toBe(75);
  });

  it("reports each invalid field without throwing", () => {
    const r = validateProjectInput(
      {
        projectName: "  ",
        location: "kuala-lumpur",
        buildingType: "warehouse",
        designLifespan: 10,
        horizon: "2100",
        characteristics: { floorElevation: "unknown" },
      },
      vulnerabilityRules,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(
      [
        "projectName",
        "location",
        "buildingType",
        "designLifespan",
        "horizon",
        "floorElevation",
        "drainageAdequacy",
        "roofWindResistance",
        "thermalEnvelope",
        "moistureResistance",
      ].sort(),
    );
  });

  it.each([null, undefined, 42, "text", []])("handles non-object input %p", (raw) => {
    expect(validateProjectInput(raw, vulnerabilityRules).ok).toBe(false);
  });
});
