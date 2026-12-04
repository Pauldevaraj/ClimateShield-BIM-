// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SavedProjectPage } from "@/components/saved-project";
import { DEMO_PROJECT } from "@/lib/demo-project";
import type { SavedProject } from "@/lib/project-api";
import { BUNDLED_REFERENCE_DATA, type ReferenceData } from "@/lib/reference-data";
import { calculateSnapshot } from "@/lib/snapshot";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }) }));

const ID = "6f1c2c1e-0000-4000-8000-000000000001";
const OLD = BUNDLED_REFERENCE_DATA.version;

const withVersion = (version: string): ReferenceData => ({
  ...BUNDLED_REFERENCE_DATA,
  version,
  climate: { ...BUNDLED_REFERENCE_DATA.climate, meta: { ...BUNDLED_REFERENCE_DATA.climate.meta, version } },
});

const project: SavedProject = {
  id: ID,
  assessmentId: "6f1c2c1e-0000-4000-8000-000000000002",
  input: DEMO_PROJECT,
  appliedHazards: [],
  createdAt: "2026-12-01T00:00:00Z",
  savedAt: "2026-12-01T00:00:00Z",
  datasetVersion: OLD,
  // The live version when the project was fetched; by Recalculate a newer one may be live.
  liveDatasetVersion: `${OLD}-b`,
  result: calculateSnapshot(DEMO_PROJECT, [], BUNDLED_REFERENCE_DATA),
  disclaimer: "Synthetic.",
  ownedByYou: false,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function serve(liveReferenceData: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === `/api/v1/projects/${ID}`) return json({ data: project });
      if (url.startsWith("/api/v1/reference-data?version=")) return json({ data: BUNDLED_REFERENCE_DATA });
      if (url === "/api/v1/reference-data") return liveReferenceData();
      if (url.startsWith("/api/auth/get-session")) return new Response(null, { status: 404 });
      return new Response(null, { status: 500 });
    }),
  );
}

const notice = () => screen.getByRole("region", { name: "Assessed with an older dataset" });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Saved project: assessed with an older dataset", () => {
  it("labels the comparison with the dataset version it actually fetched, and announces the result", async () => {
    serve(() => json({ data: withVersion(`${OLD}-c`) }));
    render(<SavedProjectPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: `Recalculate with dataset ${OLD}-b` }));

    const table = await within(notice()).findByRole("table");
    within(table).getByRole("columnheader", { name: `Dataset ${OLD}-c` });
    expect(within(notice()).getByRole("status").textContent).toMatch(new RegExp(`Recalculated with dataset ${OLD}-c`));
  });

  it("announces when the live dataset can't be loaded", async () => {
    serve(() => new Response(null, { status: 503 }));
    render(<SavedProjectPage id={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: /Recalculate with dataset/ }));
    await within(notice()).findByText(/couldn't be loaded/, { selector: "p:not([role=status])" });
    expect(within(notice()).getByRole("status").textContent).toMatch(/couldn't be loaded/);
  });
});

describe("Saved project: score explanation (ticket 08)", () => {
  it("shows the stored explanation, even when the saved dataset version can't be loaded", async () => {
    const stored = project.result.explanation;
    const saved: SavedProject = {
      ...project,
      result: {
        ...project.result,
        explanation: {
          ...stored,
          datasetVersion: "0.1.0-saved",
          locationProvenance: "Stored provenance note.",
          locationName: "Shah Alam (as saved)",
          hazards: stored.hazards.map((h) => ({ ...h, optionLabel: `${h.optionLabel} (as saved)` })),
        },
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === `/api/v1/projects/${ID}`) return json({ data: saved });
        if (url.startsWith("/api/v1/reference-data")) return new Response(null, { status: 503 });
        if (url.startsWith("/api/auth/get-session")) return new Response(null, { status: 404 });
        return new Response(null, { status: 500 });
      }),
    );
    render(<SavedProjectPage id={ID} />);
    const toggle = await screen.findByRole("button", { name: "Show calculation for Flooding" });
    expect(toggle.parentElement!.textContent).toContain("At assumed flood level (as saved)");
    fireEvent.click(toggle);
    const panel = screen.getByText("How this score is calculated").parentElement!.textContent!;
    expect(panel).toContain("Assumed flooding intensity for Shah Alam (as saved)");
    expect(panel).toContain("“At assumed flood level (as saved)” = 4");
    expect(panel).toContain("Source: synthetic dataset 0.1.0-saved. Stored provenance note.");
  });
});
