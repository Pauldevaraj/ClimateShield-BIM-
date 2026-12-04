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

const saveButton = () => screen.getByRole("button", { name: /save|try again/i });

describe("SaveBar", () => {
  it("disables Save when nothing changed and the dataset is current", () => {
    renderBar();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers Save for a project saved with an older dataset, with no other changes", () => {
    const { onSave } = renderBar({ stale: { savedVersion: "0.1.0", liveVersion: "0.2.0" } });
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
    screen.getByText("Assessed with an older dataset");
    screen.getByText(/live dataset 0\.2\.0/);
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledOnce();
  });

  it.each(["forbidden", "not-found"] as const)("after a %s failure, saves as a new project instead of retrying", (kind) => {
    const { onSave, onSaveAsNew } = renderBar({ dirty: true, status: { state: "failed", failure: { kind } } });
    const button = screen.getByRole("button", { name: "Save as a new project" });
    fireEvent.click(button);
    expect(onSaveAsNew).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/save it as a new project/i);
  });

  it("keeps Try again for a failure that a retry can fix", () => {
    renderBar({ dirty: true, status: { state: "failed", failure: { kind: "server", reference: "ab12cd34" } } });
    expect((screen.getByRole("button", { name: "Try again" }) as HTMLButtonElement).disabled).toBe(false);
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
    });
    expect(screen.queryByRole("link", { name: "Go to the first error" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Unknown hazard.");
  });

  it("announces saving and saved through one live region that is always mounted", () => {
    const status = (s: SaveStatus) => (
      <SaveBar projectName="Clinic" saved={saved} dirty canSave online status={s} onSave={() => {}} />
    );
    const { rerender } = render(status({ state: "idle" }));
    const region = screen.getByRole("status");
    expect(region.textContent).toBe("");
    rerender(status({ state: "saving" }));
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toContain("Saving your project…");
    rerender(status({ state: "saved" }));
    expect(region.textContent).toContain("Project saved");
  });
});
