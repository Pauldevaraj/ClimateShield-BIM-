// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SaveBar, type SaveStatus } from "@/components/save-bar";

afterEach(cleanup);

const saved = { savedAt: "2026-12-03T11:42:00Z", datasetVersion: "0.1.0", url: "https://example.test/p/1" };

function renderBar(props: Partial<Parameters<typeof SaveBar>[0]> = {}) {
  const onSave = vi.fn();
  const onSaveAsNew = vi.fn();
  render(
    <SaveBar
      projectName="Clinic"
      saved={saved}
      dirty={false}
      canSave
      online
      status={{ state: "idle" }}
      onSave={onSave}
      onSaveAsNew={onSaveAsNew}
      {...props}
    />,
  );
  return { onSave, onSaveAsNew };
}

const isDisabled = (el: HTMLElement) => (el as HTMLButtonElement).disabled;
const saveButton = () => screen.getByRole("button", { name: /save|try again/i });

describe("SaveBar", () => {
  it("disables Save when nothing changed and the dataset is current", () => {
    renderBar();
    expect(isDisabled(saveButton())).toBe(true);
  });

  it("offers Save for a project saved with an older dataset, with no other changes", () => {
    const { onSave } = renderBar({ stale: { savedVersion: "0.1.0", liveVersion: "0.2.0" } });
    expect(isDisabled(saveButton())).toBe(false);
    screen.getByText("Assessed with an older dataset");
    screen.getByText(/live dataset 0\.2\.0/);
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledOnce();
  });

  it.each(["forbidden", "not-found"] as const)("after a %s failure, saves as a new project instead of retrying", (kind) => {
    const { onSave, onSaveAsNew } = renderBar({
      dirty: true,
      mustSaveAsNew: true,
      status: { state: "failed", failure: { kind } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save as a new project" }));
    expect(onSaveAsNew).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/save it as a new project/i);
  });

  it("keeps saving as a new project once the failure message is gone (after an edit), with or without changes", () => {
    const { onSaveAsNew } = renderBar({ dirty: false, mustSaveAsNew: true, status: { state: "idle" } });
    const button = screen.getByRole("button", { name: "Save as a new project" });
    expect(isDisabled(button)).toBe(false);
    screen.getByText(/saving creates a new project/i);
    fireEvent.click(button);
    expect(onSaveAsNew).toHaveBeenCalledOnce();
  });

  it("keeps Try again for a failure that a retry can fix", () => {
    renderBar({ dirty: true, status: { state: "failed", failure: { kind: "server", reference: "ab12cd34" } } });
    expect(isDisabled(screen.getByRole("button", { name: "Try again" }))).toBe(false);
  });

  it("links to the first form error of a 422", () => {
    renderBar({
      dirty: true,
      status: { state: "failed", failure: { kind: "validation", fields: { horizon: "Choose a horizon." } } },
      firstErrorField: "horizon",
    });
    expect(screen.getByRole("link", { name: "Go to the first error" }).getAttribute("href")).toBe("#field-horizon");
  });

  it("shows a 422 that names no form input instead of a dead link", () => {
    renderBar({
      dirty: true,
      status: { state: "failed", failure: { kind: "validation", fields: { appliedHazards: "Unknown hazard." } } },
      firstErrorField: null,
      otherErrors: ["Unknown hazard."],
    });
    expect(screen.queryByRole("link", { name: "Go to the first error" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Unknown hazard.");
  });

  it("shows both the link and the other messages when a 422 names form and non-form keys", () => {
    renderBar({
      dirty: true,
      status: {
        state: "failed",
        failure: { kind: "validation", fields: { horizon: "Choose a horizon.", appliedHazards: "Unknown hazard." } },
      },
      firstErrorField: "horizon",
      otherErrors: ["Unknown hazard."],
    });
    screen.getByRole("link", { name: "Go to the first error" });
    expect(screen.getByRole("alert").textContent).toContain("Unknown hazard.");
  });

  it("keeps the project link and Copy link at hand after the saved message is gone", () => {
    renderBar({ dirty: true, status: { state: "idle" } });
    expect((screen.getByLabelText("Project link") as HTMLInputElement).value).toBe(saved.url);
    screen.getByRole("button", { name: "Copy link" });
    expect(screen.queryByText("Project saved")).toBeNull();
  });

  it("announces saving and saved through one live region that is always mounted", () => {
    const bar = (s: SaveStatus) => (
      <SaveBar projectName="Clinic" saved={saved} dirty canSave online status={s} onSave={() => {}} />
    );
    const { rerender } = render(bar({ state: "idle" }));
    const region = screen.getByRole("status");
    expect(region.textContent).toBe("");
    rerender(bar({ state: "saving" }));
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("Saving your project…");
    rerender(bar({ state: "saved" }));
    expect(region.textContent).toContain("Project saved");
    rerender(bar({ state: "idle" }));
    expect(region.textContent).toBe("");
  });
});
