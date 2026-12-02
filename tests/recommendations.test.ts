import { describe, expect, it } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import {
  applyInterventions,
  buildRecommendations,
  compareInterventions,
} from "@/lib/recommendations";
import { assessProject } from "@/lib/risk-engine";
import { HAZARD_IDS } from "@/lib/types";

const demoAssessment = assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules);

describe("buildRecommendations", () => {
  it("orders recommendations from highest to lowest risk", () => {
    const recs = buildRecommendations(demoAssessment, interventionRules);
    expect(recs.map((r) => r.hazard)).toEqual([
      "flooding",
      "extreme-rainfall",
      "extreme-heat",
      "humidity",
      "strong-winds",
    ]);
    expect(recs.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("links each recommendation to its hazard's characteristic and upgrade", () => {
    const flood = buildRecommendations(demoAssessment, interventionRules)[0];
    expect(flood.rule.characteristic).toBe("floorElevation");
    expect(flood.currentOption).toBe("at");
    expect(flood.proposedOption).toBe("slightly-above");
    expect(flood.canImprove).toBe(true);
  });

  it("marks characteristics already at the best category as not improvable", () => {
    const a = assessProject(
      { ...DEMO_PROJECT, characteristics: { ...DEMO_PROJECT.characteristics, floorElevation: "well-above" } },
      climateDataset,
      vulnerabilityRules,
    );
    const flood = buildRecommendations(a, interventionRules).find((r) => r.hazard === "flooding")!;
    expect(flood.canImprove).toBe(false);
    expect(flood.proposedOption).toBe("well-above");
  });

  it("omits hazards that could not be scored", () => {
    const ds = structuredClone(climateDataset);
    ds.locations[0].severity["2050"].humidity = null;
    const a = assessProject(DEMO_PROJECT, ds, vulnerabilityRules);
    const recs = buildRecommendations(a, interventionRules);
    expect(recs.map((r) => r.hazard)).not.toContain("humidity");
    expect(recs).toHaveLength(4);
  });
});

describe("applyInterventions", () => {
  it("changes only the targeted characteristic using the lookup table", () => {
    const next = applyInterventions(DEMO_PROJECT.characteristics, ["flooding"], interventionRules);
    expect(next).toEqual({ ...DEMO_PROJECT.characteristics, floorElevation: "slightly-above" });
  });

  it("applies each intervention once even if selected twice", () => {
    const next = applyInterventions(DEMO_PROJECT.characteristics, ["flooding", "flooding"], interventionRules);
    expect(next.floorElevation).toBe("slightly-above");
  });

  it("does not mutate the input", () => {
    const original = { ...DEMO_PROJECT.characteristics };
    applyInterventions(DEMO_PROJECT.characteristics, [...HAZARD_IDS], interventionRules);
    expect(DEMO_PROJECT.characteristics).toEqual(original);
  });
});

describe("compareInterventions", () => {
  it("lowers residual risk only for the applied hazard", () => {
    const s = compareInterventions(DEMO_PROJECT, ["flooding"], climateDataset, vulnerabilityRules, interventionRules);
    for (const c of s.comparisons) {
      if (c.hazard === "flooding") {
        expect(c.before).toMatchObject({ score: 64, vulnerability: 5 });
        expect(c.after).toMatchObject({ score: 51, vulnerability: 4, band: "high" });
      } else {
        expect(c.after).toEqual(c.before);
      }
    }
    expect(s.changes).toEqual([
      { hazard: "flooding", characteristic: "floorElevation", from: "at", to: "slightly-above" },
    ]);
  });

  it("holds hazard severity and exposure constant", () => {
    const s = compareInterventions(DEMO_PROJECT, [...HAZARD_IDS], climateDataset, vulnerabilityRules, interventionRules);
    expect(s.after.input.horizon).toBe(s.before.input.horizon);
    expect(s.after.input.location).toBe(s.before.input.location);
    for (const c of s.comparisons) {
      if (c.before.status !== "available" || c.after.status !== "available") throw new Error("expected scores");
      expect(c.after.severity).toBe(c.before.severity);
      expect(c.after.exposure).toBe(c.before.exposure);
      expect(c.after.score).toBeLessThanOrEqual(c.before.score);
    }
  });

  it("updates overall priority from the residual scores", () => {
    const s = compareInterventions(DEMO_PROJECT, ["flooding"], climateDataset, vulnerabilityRules, interventionRules);
    // Flooding drops to 51; rainfall is also 51 and wins the tie by fixed hazard order.
    expect(s.after.overall).toMatchObject({ hazard: "extreme-rainfall", score: 51, band: "high" });
  });

  it("returns identical before/after when nothing is applied", () => {
    const s = compareInterventions(DEMO_PROJECT, [], climateDataset, vulnerabilityRules, interventionRules);
    expect(s.after.hazards).toEqual(s.before.hazards);
    expect(s.changes).toEqual([]);
  });
});
