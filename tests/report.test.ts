// PDF report (ticket 16): the report says exactly what the stored snapshot says,
// with the labels and version of the dataset the assessment was calculated with.
import { describe, expect, it } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { buildReportModel, reportFileName, shortId, type ReportSource } from "@/lib/report";
import { calculateScore } from "@/lib/risk-engine";
import { calculateSnapshot } from "@/lib/snapshot";
import { HORIZONS } from "@/lib/types";
import { pdfSafe, renderReport } from "@/lib/server/report-pdf";

const data = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };
const ID = "7c2e1111-2222-4333-8444-5555555555a1";

function source(over: Partial<ReportSource> = {}): ReportSource {
  return {
    projectName: DEMO_PROJECT.projectName,
    assessmentId: ID,
    savedAt: new Date("2026-12-03T11:42:00Z"),
    datasetVersion: climateDataset.meta.version,
    input: DEMO_PROJECT,
    appliedHazards: [],
    result: calculateSnapshot(DEMO_PROJECT, [], data),
    data,
    ...over,
  };
}

describe("PDF report content", () => {
  it("shows the stored scores, overall priority and scenario values unchanged", () => {
    const src = source();
    const model = buildReportModel(src);
    const stored = src.result;
    for (const [i, h] of stored.assessment.hazards.entries()) {
      expect(model.hazards[i].score).toBe(h.status === "available" ? h.score : null);
      if (h.status === "available") {
        expect(model.hazards[i].formula).toBe(`S ${h.severity} × E ${h.exposure} × V ${h.vulnerability} = ${h.rawRisk} / 125`);
        expect(model.hazards[i].bandId).toBe(h.band);
      }
    }
    const overall = stored.assessment.overall;
    expect(overall.status).toBe("available");
    if (overall.status === "available" && model.overall.available) {
      expect(model.overall.score).toBe(overall.score);
      expect(model.overall.bandId).toBe(overall.band);
    }
    for (const [i, row] of model.scenarios.entries()) {
      HORIZONS.forEach((y, j) => {
        const h = stored.scenarioSweep[y].hazards[i];
        expect(row.scores[j]).toBe(h.status === "available" ? h.score : null);
      });
    }
  });

  it("prints the disclaimer and the assessment's dataset version, and the time in Malaysia", () => {
    const model = buildReportModel(source());
    expect(model.disclaimer).toBe(climateDataset.meta.disclaimer);
    expect(model.footer).toContain(`dataset ${climateDataset.meta.version} (synthetic)`);
    expect(model.footer).toContain(`assessment ${shortId(ID)}`);
    expect(model.assessedAt).toBe("3 Dec 2026, 7:42 pm");
  });

  it("a past assessment uses its own dataset version's labels and version, not the live one", () => {
    const old = structuredClone(data);
    old.climate.meta.version = "0.1.0";
    old.climate.hazards = old.climate.hazards.map((h) => (h.id === "flooding" ? { ...h, label: "River flooding (old label)" } : h));
    const model = buildReportModel(source({ datasetVersion: "0.1.0", data: old }));
    expect(model.footer).toContain("dataset 0.1.0");
    expect(model.hazards.map((h) => h.hazard)).toContain("River flooding (old label)");
  });

  it("shows a hazard with missing data as unavailable, never 0", () => {
    const climate = structuredClone(climateDataset);
    for (const loc of climate.locations) loc.severity["2050"].humidity = null;
    const result = calculateSnapshot(DEMO_PROJECT, [], { ...data, climate });
    const model = buildReportModel(source({ result, data: { ...data, climate } }));
    const humidity = model.hazards.find((h) => h.formula.startsWith("Unavailable"))!;
    expect(humidity.score).toBeNull();
    expect(humidity.band).toBe("Unavailable");
    expect(model.overall.available && model.overall.partial).toBe(true);
  });

  it("offers only interventions that lower vulnerability, with the engine's score if applied", () => {
    const src = source({ appliedHazards: ["flooding"], result: calculateSnapshot(DEMO_PROJECT, ["flooding"], data) });
    const model = buildReportModel(src);
    const offered = src.result.recommendations.filter((r) => r.canImprove);
    expect(model.interventions).toHaveLength(offered.length);
    for (const [i, r] of offered.entries()) {
      const h = src.result.assessment.hazards.find((x) => x.hazard === r.hazard)!;
      if (h.status !== "available" || r.vulnerabilityAfter === null) continue;
      expect(model.interventions[i].effect).toContain(`${h.score} to ${calculateScore(h.severity, h.exposure, r.vulnerabilityAfter).score}`);
      expect(model.interventions[i].applied).toBe(r.hazard === "flooding");
    }
    expect(model.interventionNote).toContain("Applied in the saved project");
  });

  it("explains interventions that are not offered instead of dropping them", () => {
    const src = source();
    const model = buildReportModel(src);
    const blocked = src.result.recommendations.filter((r) => !r.canImprove);
    expect(model.notOffered.map((n) => n.title)).toEqual(blocked.map((r) => r.rule.title));
    for (const n of model.notOffered) expect(n.reason.length).toBeGreaterThan(10);
  });

  it("names the file after the project and day, without unsafe characters", () => {
    expect(reportFileName('Annex "B" / Phase 2', new Date("2026-12-03T20:00:00Z"))).toBe("climateshield-annex-b-phase-2-2026-12-04.pdf");
    expect(reportFileName("🏥", new Date("2026-12-03T00:00:00Z"))).toBe("climateshield-project-2026-12-03.pdf");
  });
});

describe("PDF rendering", () => {
  it("replaces characters the built-in font can't print, keeping Latin text and punctuation", () => {
    expect(pdfSafe("Klinik Kesihatan – Fasa 2 · ×÷ “é”")).toBe("Klinik Kesihatan – Fasa 2 · ×÷ “é”");
    expect(pdfSafe("吉隆坡诊所 🏥")).toBe("????? ?");
  });

  it("renders a non-Latin project name and a scenario gap without failing", async () => {
    const climate = structuredClone(climateDataset);
    for (const loc of climate.locations) loc.severity["2050"].humidity = null;
    const result = calculateSnapshot(DEMO_PROJECT, [], { ...data, climate });
    const model = buildReportModel(source({ projectName: "吉隆坡诊所 🏥", result, data: { ...data, climate } }));
    expect(model.scenarios.some((r) => r.scores.includes(null))).toBe(true);
    const pdf = await renderReport(model);
    expect(pdf.toString("latin1").startsWith("%PDF-")).toBe(true);
  }, 20_000);

  it("renders an A4 PDF of two pages", async () => {
    const pdf = await renderReport(buildReportModel(source()));
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(text).toMatch(/\/MediaBox \[0 0 595\.\d+ 841\.\d+\]/);
  }, 20_000);
});
