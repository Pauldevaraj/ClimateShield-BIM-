// @vitest-environment jsdom
// Ticket 08: the "How this score is calculated" panel, live and for a saved project.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RiskDashboard } from "@/components/risk-dashboard";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot, explainInput, type SnapshotExplanation } from "@/lib/snapshot";
import type { ProjectInput } from "@/lib/types";

const DATA = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };

afterEach(cleanup);

function show(input: ProjectInput, explanation?: SnapshotExplanation) {
  const { assessment } = calculateSnapshot(input, [], DATA);
  render(<RiskDashboard assessment={assessment} explanation={explanation ?? explainInput(input, DATA)} />);
}

const toggleFor = (hazard: string) => screen.getByRole("button", { name: `Show calculation for ${hazard}` });

describe("score explanation panel", () => {
  it("points each toggle at a panel that exists, hidden until opened", () => {
    show(DEMO_PROJECT);
    const toggle = toggleFor("Flooding");
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeNull();
    expect(panel.hidden).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("Hide calculation for Flooding");
  });

  it("shows the inputs, the +1 adjustment, raw score, band and source for the demo project", () => {
    show(DEMO_PROJECT);
    fireEvent.click(toggleFor("Flooding"));
    const panel = screen.getByText("How this score is calculated").parentElement!;
    const text = panel.textContent!;
    expect(text).toContain("Assumed flooding intensity for Shah Alam at the 2050 horizon (synthetic).");
    expect(text).toContain(
      "Floor elevation relative to assumed flood level “At assumed flood level” = 4, plus 1 for healthcare facility criticality.",
    );
    expect(text).not.toContain("capped at 5"); // 4 + 1 = 5: nothing was capped
    expect(text).toContain("4 × 4 × 5 = 80 raw");
    expect(text).toContain("80 ÷ 125 × 100 = 64");
    expect(text).toContain("Very High (band 61–100)");
    expect(text).toContain(`Source: synthetic dataset ${climateDataset.meta.version}.`);
  });

  it("says when the cap at 5 applied, and shows +0 for a building type without an adjustment", () => {
    show({ ...DEMO_PROJECT, characteristics: { ...DEMO_PROJECT.characteristics, floorElevation: "below" } });
    fireEvent.click(toggleFor("Flooding"));
    expect(screen.getByText(/plus 1 for healthcare facility criticality \(capped at 5\)/)).toBeTruthy();
    cleanup();

    show({ ...DEMO_PROJECT, buildingType: "school" });
    fireEvent.click(toggleFor("Flooding"));
    expect(screen.getByText(/plus 0 \(no criticality adjustment for school\)/)).toBeTruthy();
  });

  it("for a saved project, shows the stored explanation rather than today's reference data", () => {
    const stored = calculateSnapshot(DEMO_PROJECT, [], DATA).explanation;
    show(DEMO_PROJECT, {
      ...stored,
      datasetVersion: "0.1.0-saved",
      locationProvenance: "Stored provenance note.",
      riskBands: stored.riskBands!.map((b) => (b.band === "very-high" ? { ...b, min: 60 } : b)),
      hazards: stored.hazards.map((h) => ({ ...h, optionLabel: `${h.optionLabel} (as saved)` })),
    });
    fireEvent.click(toggleFor("Flooding"));
    const text = screen.getByText("How this score is calculated").parentElement!.textContent!;
    expect(text).toContain("“At assumed flood level (as saved)” = 4");
    expect(text).toContain("Very High (band 60–100)");
    expect(text).toContain("Source: synthetic dataset 0.1.0-saved. Stored provenance note.");
    expect(screen.getByText(/Bands: .*Very High 60–100/)).toBeTruthy();
  });

  it("shows a result saved before labels were stored, with its stored numbers", () => {
    const { hazards, datasetVersion, datasetStatus, criticalityAdjustment, locationProvenance } = calculateSnapshot(
      DEMO_PROJECT,
      [],
      DATA,
    ).explanation;
    show(DEMO_PROJECT, {
      datasetVersion,
      datasetStatus,
      criticalityAdjustment,
      locationProvenance,
      hazards: hazards.map(({ hazard, characteristic, option, baseVulnerability }) => ({
        hazard,
        characteristic,
        option,
        baseVulnerability,
      })),
    });
    fireEvent.click(toggleFor("Flooding"));
    const text = screen.getByText("How this score is calculated").parentElement!.textContent!;
    expect(text).toContain("Floor elevation relative to assumed flood level “At assumed flood level” = 4");
    expect(text).toContain("Very High (band 61–100)");
  });
});
