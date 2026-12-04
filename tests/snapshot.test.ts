// The stored result snapshot (tickets 08–12). The server stores exactly this on
// save, and tests/parity.test.ts proves it matches the browser.
import { describe, expect, it } from "vitest";
import { formErrors } from "@/components/climate-shield-app";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { buildRecommendations } from "@/lib/recommendations";
import { designLifeEndYear } from "@/lib/risk-engine";
import { calculateSnapshot, completeExplanation, type SnapshotExplanation } from "@/lib/snapshot";
import { BUILDING_TYPES, HAZARD_IDS, HORIZONS, LOCATION_IDS, type ProjectInput } from "@/lib/types";

const DATA = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };

function* inputs(): Generator<ProjectInput> {
  for (const location of LOCATION_IDS)
    for (const buildingType of BUILDING_TYPES)
      for (const horizon of HORIZONS) yield { ...DEMO_PROJECT, location, buildingType, horizon };
}

/** Every number named "score" anywhere in a value. */
function scores(value: unknown): number[] {
  if (Array.isArray(value)) return value.flatMap(scores);
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => (k === "score" && typeof v === "number" ? [v] : scores(v)));
  }
  return [];
}

describe("ticket 08: score explanation", () => {
  it("the three inputs multiply to the stored raw score, for every hazard and input", () => {
    for (const input of inputs()) {
      const { assessment, scenarioSweep } = calculateSnapshot(input, [], DATA);
      for (const a of [assessment, ...Object.values(scenarioSweep)]) {
        for (const h of a.hazards) {
          if (h.status !== "available") continue;
          expect(h.severity * h.exposure * h.vulnerability).toBe(h.rawRisk);
          expect(h.score).toBe(Math.round((h.rawRisk / 125) * 100));
        }
      }
    }
  });

  it("stores the characteristic, base vulnerability, adjustment and provenance behind each vulnerability", () => {
    const { explanation, assessment } = calculateSnapshot(DEMO_PROJECT, [], DATA);
    expect(explanation.datasetVersion).toBe(climateDataset.meta.version);
    expect(explanation.datasetStatus).toBe("synthetic-demonstration");
    expect(explanation.criticalityAdjustment).toBe(1); // healthcare facility
    expect(explanation.locationProvenance).toMatch(/synthetic/i);
    for (const h of assessment.hazards) {
      const e = explanation.hazards.find((x) => x.hazard === h.hazard)!;
      if (h.status === "available") {
        expect(e.characteristic).toBe(h.characteristic);
        expect(Math.min(5, e.baseVulnerability! + explanation.criticalityAdjustment)).toBe(h.vulnerability);
      }
    }
  });

  it("stores the labels and band ranges of that dataset version, so a saved explanation needs no other data", () => {
    const { explanation } = calculateSnapshot(DEMO_PROJECT, [], DATA);
    expect(explanation.locationName).toBe("Shah Alam");
    expect(explanation.buildingTypeLabel).toBe("Healthcare facility");
    expect(explanation.riskBands).toEqual(climateDataset.riskBands.bands);
    const flooding = explanation.hazards.find((h) => h.hazard === "flooding")!;
    expect(flooding.characteristicLabel).toBe("Floor elevation relative to assumed flood level");
    expect(flooding.optionLabel).toBe("At assumed flood level");
  });

  it("fills in what a result saved before the labels were stored lacks, keeping every stored value", () => {
    const full = calculateSnapshot(DEMO_PROJECT, [], DATA).explanation;
    const older: SnapshotExplanation = {
      datasetVersion: "0.1.0",
      datasetStatus: full.datasetStatus,
      criticalityAdjustment: full.criticalityAdjustment,
      locationProvenance: "Stored note.",
      hazards: full.hazards.map(({ hazard, characteristic, option, baseVulnerability }) => ({
        hazard,
        characteristic,
        option,
        baseVulnerability,
      })),
    };
    const complete = completeExplanation(older, DEMO_PROJECT, DATA);
    expect(complete.datasetVersion).toBe("0.1.0");
    expect(complete.locationProvenance).toBe("Stored note.");
    expect(complete.locationName).toBe("Shah Alam");
    expect(complete.riskBands).toEqual(climateDataset.riskBands.bands);
    expect(complete.hazards).toEqual(full.hazards);
    // A stored value always wins over the data it is completed from.
    const saved = { ...full, hazards: full.hazards.map((h) => ({ ...h, optionLabel: "Saved label" })) };
    expect(completeExplanation(saved, DEMO_PROJECT, DATA).hazards.every((h) => h.optionLabel === "Saved label")).toBe(true);
  });

  it("takes no number from other data: a hazard missing from a stored explanation gets no option or base value", () => {
    const full = calculateSnapshot(DEMO_PROJECT, [], DATA).explanation;
    const partial = { ...full, hazards: full.hazards.filter((h) => h.hazard !== "flooding") };
    const flooding = completeExplanation(partial, DEMO_PROJECT, DATA).hazards.find((h) => h.hazard === "flooding")!;
    expect(flooding).toMatchObject({ option: null, baseVulnerability: null, optionLabel: null });
  });

  it("looks labels up by the stored characteristic and option, not by today's input", () => {
    const full = calculateSnapshot(DEMO_PROJECT, [], DATA).explanation;
    const older: SnapshotExplanation = {
      ...full,
      hazards: full.hazards.map(({ hazard, characteristic, baseVulnerability }) =>
        hazard === "flooding"
          ? { hazard, characteristic, option: "below", baseVulnerability: 5 }
          : { hazard, characteristic, option: null, baseVulnerability },
      ),
    };
    const flooding = completeExplanation(older, DEMO_PROJECT, DATA).hazards.find((h) => h.hazard === "flooding")!;
    expect(flooding.optionLabel).toBe("Below assumed flood level");
    expect(flooding.baseVulnerability).toBe(5);
  });
});

describe("ticket 09: scenario sweep", () => {
  it("stores every horizon and the design-life end year", () => {
    const snapshot = calculateSnapshot({ ...DEMO_PROJECT, designLifespan: 75 }, [], DATA);
    expect(Object.keys(snapshot.scenarioSweep)).toEqual([...HORIZONS]);
    expect(snapshot.designLifeEndYear).toBe(designLifeEndYear(75));
  });
});

describe("ticket 10: interventions", () => {
  it("stores the same recommendations the browser builds", () => {
    const snapshot = calculateSnapshot(DEMO_PROJECT, [], DATA);
    expect(snapshot.recommendations).toEqual(buildRecommendations(snapshot.assessment, interventionRules, vulnerabilityRules));
  });

  it("only building characteristics change between before and after: severity and exposure stay identical", () => {
    for (const input of inputs()) {
      const { interventionComparison: c } = calculateSnapshot(input, HAZARD_IDS, DATA);
      expect(c.after.input.location).toBe(c.before.input.location);
      expect(c.after.input.horizon).toBe(c.before.input.horizon);
      for (const { before, after } of c.comparisons) {
        if (before.status !== "available" || after.status !== "available") continue;
        expect(after.severity).toBe(before.severity);
        expect(after.exposure).toBe(before.exposure);
        expect(after.vulnerability).toBeLessThanOrEqual(before.vulnerability);
      }
    }
  });
});

describe("ticket 11: server errors on the form", () => {
  it("keeps the fields that name a form input and drops the rest", () => {
    expect(
      formErrors({ projectName: "Enter a project name.", floorElevation: "Choose an option.", appliedHazards: "x" }),
    ).toEqual({ projectName: "Enter a project name.", floorElevation: "Choose an option." });
  });
});

describe("ticket 12: missing data in the snapshot", () => {
  const climate = structuredClone(climateDataset);
  for (const loc of climate.locations) for (const h of HORIZONS) loc.severity[h].humidity = null;
  const snapshot = calculateSnapshot(DEMO_PROJECT, ["humidity", "flooding"], { ...DATA, climate });

  it("stores humidity as unavailable, with no score", () => {
    const humidity = snapshot.assessment.hazards.find((h) => h.hazard === "humidity")!;
    expect(humidity).toEqual({ status: "unavailable", hazard: "humidity", missing: ["severity"] });
  });

  it("flags the overall priority as partial, taken from the highest available score", () => {
    const available = snapshot.assessment.hazards.flatMap((h) => (h.status === "available" ? [h.score] : []));
    expect(snapshot.assessment.overall).toMatchObject({ status: "available", partial: true, score: Math.max(...available) });
  });

  it("contains no score of 0 anywhere, and survives JSON storage unchanged", () => {
    expect(scores(snapshot).length).toBeGreaterThan(0);
    expect(scores(snapshot)).not.toContain(0);
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });
});
