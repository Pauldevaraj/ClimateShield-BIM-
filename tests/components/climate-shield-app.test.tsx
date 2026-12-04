// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClimateShieldApp } from "@/components/climate-shield-app";
import { DEMO_PROJECT } from "@/lib/demo-project";
import type { SavedProject } from "@/lib/project-api";
import { BUNDLED_REFERENCE_DATA, type ReferenceData } from "@/lib/reference-data";
import { calculateSnapshot } from "@/lib/snapshot";

// The header's account menu needs the app router, which a component test has no use for.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }) }));

const BUNDLED = BUNDLED_REFERENCE_DATA.version;
const NEWER = `${BUNDLED}-newer`;

/** The live dataset, as the API would serve it, under another version number. */
const liveData = (version: string): ReferenceData => ({
  ...BUNDLED_REFERENCE_DATA,
  version,
  climate: { ...BUNDLED_REFERENCE_DATA.climate, meta: { ...BUNDLED_REFERENCE_DATA.climate.meta, version } },
});

const PROJECT_ID = "6f1c2c1e-0000-4000-8000-000000000001";

function savedProject(datasetVersion: string): SavedProject {
  return {
    id: PROJECT_ID,
    assessmentId: "6f1c2c1e-0000-4000-8000-000000000002",
    input: DEMO_PROJECT,
    appliedHazards: [],
    createdAt: "2026-12-01T00:00:00Z",
    savedAt: "2026-12-01T00:00:00Z",
    datasetVersion,
    liveDatasetVersion: NEWER,
    result: calculateSnapshot(DEMO_PROJECT, [], BUNDLED_REFERENCE_DATA),
    disclaimer: "Synthetic.",
    ownedByYou: false,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;

function serve(live: ReferenceData, onSave?: (init: RequestInit) => Response) {
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.startsWith("/api/v1/reference-data")) return json({ data: live });
    if (url.startsWith("/api/auth/get-session")) return new Response(null, { status: 404 }); // accounts off
    if (url.startsWith("/api/v1/projects") && onSave) return onSave(init);
    return new Response(null, { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
}

/** Waits until the live reference data has replaced the bundled copy. */
const liveLoaded = () =>
  waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).startsWith("/api/v1/reference-data"))).toBe(true));

beforeEach(() => {
  // Recharts measures its container; jsdom has no layout.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("ClimateShieldApp", () => {
  it("makes no network request while the form is edited", async () => {
    serve(liveData(BUNDLED));
    render(<ClimateShieldApp />);
    await liveLoaded();
    await act(async () => {}); // let the page-load requests settle
    const before = fetchMock.mock.calls.length;

    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Rural clinic" } });
    for (const radio of screen.getAllByRole("radio")) fireEvent.click(radio);
    for (const select of screen.getAllByRole("combobox")) {
      const options = Array.from((select as HTMLSelectElement).options).filter((o) => o.value !== "");
      fireEvent.change(select, { target: { value: options[options.length - 1].value } });
    }
    await act(async () => {});

    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("lets the owner save a project assessed with an older dataset, with no other change", async () => {
    let saveBody: unknown = null;
    serve(liveData(NEWER), (init) => {
      saveBody = JSON.parse(String(init.body));
      return json({ data: { ...savedProject(NEWER), savedAt: "2026-12-04T00:00:00Z" } });
    });
    render(<ClimateShieldApp initial={{ project: savedProject(BUNDLED), mode: "edit", editToken: "token" }} />);

    const button = await screen.findByRole("button", { name: "Save changes" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    screen.getByText("Assessed with an older dataset");

    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("status", { name: "" }).textContent).toContain("Project saved"));
    const put = fetchMock.mock.calls.find(([u, i]) => String(u).includes(PROJECT_ID) && i?.method === "PUT");
    expect(put).toBeDefined();
    expect(saveBody).toMatchObject({ input: DEMO_PROJECT, appliedHazards: [] });
    // Saved on the live dataset now: nothing left to save, and no older-dataset notice.
    expect(screen.queryByText("Assessed with an older dataset")).toBeNull();
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("clears the last save's message once the inputs change", async () => {
    serve(liveData(BUNDLED), () => json({ data: { ...savedProject(BUNDLED), editToken: "t" } }, 201));
    render(<ClimateShieldApp />);
    await liveLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Project saved");

    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Renamed clinic" } });
    expect(screen.queryByText("Project saved")).toBeNull();
    screen.getByText(/unsaved changes/);
  });
});
