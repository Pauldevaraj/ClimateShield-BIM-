import { describe, expect, it } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import {
  applyInterventions,
  buildRecommendations,
  compareInterventions,
  interventionEffect,
} from "@/lib/recommendations";
import { assessProject } from "@/lib/risk-engine";
import { BUILDING_TYPES, HAZARD_IDS, type BuildingType, type ProjectInput } from "@/lib/types";

const demoAssessment = assessProject(DEMO_PROJECT, climateDataset, vulnerabilityRules);

describe("buildRecommendations", () => {
  it("orders recommendations from highest to lowest risk", () => {
    const recs = buildRecommendations(demoAssessment, interventionRules, vulnerabilityRules);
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
    const flood = buildRecommendations(demoAssessment, interventionRules, vulnerabilityRules)[0];
    expect(flood.rule.characteristic).toBe("floorElevation");
    expect(flood.currentOption).toBe("at");
    expect(flood.proposedOption).toBe("slightly-above");
    expect(flood.canImprove).toBe(true);
    expect(flood.blockedReason).toBeNull();
  });

  it("marks characteristics already at the best category as not improvable", () => {
    const a = assessProject(
      { ...DEMO_PROJECT, characteristics: { ...DEMO_PROJECT.characteristics, floorElevation: "well-above" } },
      climateDataset,
      vulnerabilityRules,
    );
    const flood = buildRecommendations(a, interventionRules, vulnerabilityRules).find((r) => r.hazard === "flooding")!;
    expect(flood.canImprove).toBe(false);
    expect(flood.proposedOption).toBe("well-above");
    expect(flood.blockedReason).toBe("best-category");
  });

  it("omits hazards that could not be scored", () => {
    const ds = structuredClone(climateDataset);
    ds.locations[0].severity["2050"].humidity = null;
    const a = assessProject(DEMO_PROJECT, ds, vulnerabilityRules);
    const recs = buildRecommendations(a, interventionRules, vulnerabilityRules);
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

// ---------------------------------------------------------------------------
// Healthcare criticality cap: an intervention is offered only when it
// actually lowers vulnerability.
// ---------------------------------------------------------------------------

/** Every characteristic at its worst (vulnerability 5) category. */
const WORST: ProjectInput["characteristics"] = {
  floorElevation: "below",
  drainageAdequacy: "inadequate",
  roofWindResistance: "poor",
  thermalEnvelope: "poor",
  moistureResistance: "poor",
};

function project(buildingType: BuildingType, characteristics = WORST): ProjectInput {
  return { ...DEMO_PROJECT, buildingType, characteristics };
}

function floodRule() {
  return interventionRules.rules.find((r) => r.hazard === "flooding")!;
}

describe("interventionEffect", () => {
  it("healthcare at the worst category: the category improves but vulnerability stays at 5", () => {
    const e = interventionEffect(floodRule(), WORST, "healthcare-facility", vulnerabilityRules);
    expect(e).toEqual({
      from: "below",
      to: "at",
      vulnerabilityBefore: 5,
      vulnerabilityAfter: 5,
      lowersVulnerability: false,
      blockedReason: "criticality-cap",
    });
  });

  it("healthcare one category better than the worst: vulnerability drops 5 → 4", () => {
    const e = interventionEffect(floodRule(), DEMO_PROJECT.characteristics, "healthcare-facility", vulnerabilityRules);
    expect(e).toMatchObject({ from: "at", to: "slightly-above", vulnerabilityBefore: 5, vulnerabilityAfter: 4 });
    expect(e.lowersVulnerability).toBe(true);
    expect(e.blockedReason).toBeNull();
  });

  it.each(["government-office", "school"] as const)(
    "%s at the worst category: vulnerability drops 5 → 4",
    (buildingType) => {
      const e = interventionEffect(floodRule(), WORST, buildingType, vulnerabilityRules);
      expect(e).toMatchObject({ vulnerabilityBefore: 5, vulnerabilityAfter: 4, lowersVulnerability: true });
    },
  );
});

describe("buildRecommendations — criticality cap", () => {
  it("does not offer any intervention for a healthcare facility at the worst category of every input", () => {
    const a = assessProject(project("healthcare-facility"), climateDataset, vulnerabilityRules);
    const recs = buildRecommendations(a, interventionRules, vulnerabilityRules);
    expect(recs).toHaveLength(HAZARD_IDS.length);
    for (const r of recs) {
      expect(r.canImprove).toBe(false);
      expect(r.blockedReason).toBe("criticality-cap");
      expect(r.vulnerabilityBefore).toBe(5);
      expect(r.vulnerabilityAfter).toBe(5);
      // Still listed (not hidden), and the proposed category is still shown.
      expect(r.proposedOption).not.toBe(r.currentOption);
    }
  });

  it("still offers every intervention for a government office at the worst category", () => {
    const a = assessProject(project("government-office"), climateDataset, vulnerabilityRules);
    const recs = buildRecommendations(a, interventionRules, vulnerabilityRules);
    expect(recs.every((r) => r.canImprove && r.blockedReason === null)).toBe(true);
  });

  it("offering an intervention always means it lowers vulnerability (every building type, category and hazard)", () => {
    for (const buildingType of BUILDING_TYPES) {
      for (const rule of interventionRules.rules) {
        const def = vulnerabilityRules.characteristics.find((c) => c.id === rule.characteristic)!;
        for (const option of def.options) {
          const input = project(buildingType, { ...DEMO_PROJECT.characteristics, [rule.characteristic]: option.id });
          const a = assessProject(input, climateDataset, vulnerabilityRules);
          const rec = buildRecommendations(a, interventionRules, vulnerabilityRules).find(
            (r) => r.hazard === rule.hazard,
          );
          if (!rec) continue; // hazard not scored
          const s = compareInterventions(input, [rule.hazard], climateDataset, vulnerabilityRules, interventionRules);
          const c = s.comparisons.find((x) => x.hazard === rule.hazard)!;
          if (c.before.status !== "available" || c.after.status !== "available") throw new Error("expected scores");

          // Hazard and exposure never move.
          expect(c.after.severity).toBe(c.before.severity);
          expect(c.after.exposure).toBe(c.before.exposure);

          if (rec.canImprove) {
            expect(c.after.vulnerability).toBeLessThan(c.before.vulnerability);
            expect(c.after.rawRisk).toBeLessThan(c.before.rawRisk);
          } else {
            expect(c.after).toEqual(c.before);
            expect(s.changes).toEqual([]);
          }
        }
      }
    }
  });
});

describe("compareInterventions — criticality cap", () => {
  it("changes nothing when every selected intervention is capped", () => {
    const input = project("healthcare-facility");
    const s = compareInterventions(input, [...HAZARD_IDS], climateDataset, vulnerabilityRules, interventionRules);
    expect(s.after.hazards).toEqual(s.before.hazards);
    expect(s.after.overall).toEqual(s.before.overall);
    expect(s.after.input.characteristics).toEqual(input.characteristics);
    expect(s.changes).toEqual([]);
  });

  it("ignores an intervention left selected after the input changed so it no longer helps", () => {
    // Flooding was applied on the demo project, then floor elevation was changed to "below".
    const input = project("healthcare-facility", { ...DEMO_PROJECT.characteristics, floorElevation: "below" });
    const s = compareInterventions(input, ["flooding"], climateDataset, vulnerabilityRules, interventionRules);
    expect(s.after.hazards).toEqual(s.before.hazards);
    expect(s.changes).toEqual([]);
  });

  it("applies the helpful interventions and skips the capped ones in the same selection", () => {
    // Flooding is capped ("below"); extreme heat is helpful ("below-typical": 4 + 1 = 5 → 3 + 1 = 4).
    const input = project("healthcare-facility", { ...DEMO_PROJECT.characteristics, floorElevation: "below" });
    const s = compareInterventions(
      input,
      ["flooding", "extreme-heat"],
      climateDataset,
      vulnerabilityRules,
      interventionRules,
    );
    expect(s.changes).toEqual([
      { hazard: "extreme-heat", characteristic: "thermalEnvelope", from: "below-typical", to: "typical" },
    ]);
    const heat = s.comparisons.find((c) => c.hazard === "extreme-heat")!;
    expect(heat.before).toMatchObject({ vulnerability: 5 });
    expect(heat.after).toMatchObject({ vulnerability: 4 });
  });
});
