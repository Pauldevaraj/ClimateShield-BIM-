// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

/** The save bar's own live region (other status regions may be on the page too). */
const saveAnnouncement = () => within(screen.getByRole("region", { name: "Save project" })).getByRole("status");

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
    await screen.findByText("Project saved");
    expect(saveAnnouncement().textContent).toContain("Project saved");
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
    expect(saveAnnouncement().textContent).toBe("");
    screen.getByText(/unsaved changes/);
  });

  it("clears the last save's message when an intervention is toggled", async () => {
    serve(liveData(BUNDLED), () => json({ data: { ...savedProject(BUNDLED), editToken: "t" } }, 201));
    render(<ClimateShieldApp />);
    await liveLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Project saved");

    fireEvent.click(screen.getAllByLabelText("Apply illustrative change")[0]);
    expect(screen.queryByText("Project saved")).toBeNull();
    expect(saveAnnouncement().textContent).toBe("");
  });

  it("doesn't claim 'Project saved' when the user edited while the save was out", async () => {
    let answer: (r: Response) => void = () => {};
    serve(liveData(BUNDLED), () => new Promise<Response>((resolve) => (answer = resolve)) as unknown as Response);
    render(<ClimateShieldApp />);
    await liveLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saving your project…", { selector: "strong" });
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Edited while saving" } });
    await act(async () => answer(json({ data: { ...savedProject(BUNDLED), editToken: "t" } }, 201)));

    expect(screen.queryByText("Project saved")).toBeNull();
    expect(saveAnnouncement().textContent).toBe("");
    screen.getByText(/unsaved changes/);
    // The save did happen: its link is at hand.
    expect((screen.getByLabelText("Project link") as HTMLInputElement).value).toContain(`/p/${PROJECT_ID}`);
  });

  it("after a 403, keeps saving as a new project through later edits, then updates the new one", async () => {
    const calls: string[] = [];
    const NEW_ID = "6f1c2c1e-0000-4000-8000-000000000009";
    serve(liveData(BUNDLED), (init) => {
      calls.push(init.method ?? "GET");
      if (init.method === "PUT" && calls.filter((m) => m === "PUT").length === 1) return new Response(null, { status: 403 });
      if (init.method === "POST") return json({ data: { ...savedProject(BUNDLED), id: NEW_ID, editToken: "new-token" } }, 201);
      return json({ data: { ...savedProject(BUNDLED), id: NEW_ID } });
    });
    const replace = vi.spyOn(window.history, "replaceState");
    render(<ClimateShieldApp initial={{ project: savedProject(BUNDLED), mode: "edit", editToken: "old" }} />);
    await liveLoaded();

    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("button", { name: "Save as a new project" });

    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Changed again" } });
    const button = screen.getByRole("button", { name: "Save as a new project" });
    fireEvent.click(button);
    await screen.findByText("Project saved");

    expect(calls).toEqual(["PUT", "POST"]);
    expect(replace).toHaveBeenCalledWith(null, "", `/p/${NEW_ID}`);
    expect(localStorage.getItem(`climateshield:edit-token:${NEW_ID}`)).toBe("new-token");

    // The new project is this browser's: the next save updates it.
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Third" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Project saved");
    expect(calls).toEqual(["PUT", "POST", "PUT"]);
  });

  it("lists a 422's non-form messages beside the link to the first form error", async () => {
    serve(liveData(BUNDLED), () =>
      json({ error: { code: "invalid", message: "x", fields: { projectName: "Enter a name.", appliedHazards: "Unknown hazard." } } }, 422),
    );
    render(<ClimateShieldApp />);
    await liveLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const box = await waitFor(() => within(screen.getByRole("region", { name: "Save project" })).getByRole("alert"));
    expect(box.textContent).toContain("Unknown hazard.");
    expect(within(box).getByRole("link", { name: "Go to the first error" }).getAttribute("href")).toBe("#field-projectName");
  });

  it("resets a saved project to its saved inputs, and a new screening to the demo project", async () => {
    serve(liveData(BUNDLED));
    const project = { ...savedProject(BUNDLED), input: { ...DEMO_PROJECT, projectName: "Saved clinic", horizon: "2075" as const } };
    render(<ClimateShieldApp initial={{ project, mode: "edit", editToken: "t" }} />);
    await liveLoaded();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Scratch" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset to saved inputs" }));
    expect((screen.getByLabelText("Project name") as HTMLInputElement).value).toBe("Saved clinic");
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    render(<ClimateShieldApp />);
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Scratch" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset to demonstration project" }));
    expect((screen.getByLabelText("Project name") as HTMLInputElement).value).toBe(DEMO_PROJECT.projectName);
  });
});
