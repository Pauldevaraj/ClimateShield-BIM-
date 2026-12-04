// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProjectForm, type FormDraft } from "@/components/project-form";
import { DEMO_PROJECT } from "@/lib/demo-project";

afterEach(cleanup);

const draft: FormDraft = {
  projectName: DEMO_PROJECT.projectName,
  location: DEMO_PROJECT.location,
  buildingType: DEMO_PROJECT.buildingType,
  designLifespan: String(DEMO_PROJECT.designLifespan),
  horizon: DEMO_PROJECT.horizon,
  characteristics: { ...DEMO_PROJECT.characteristics },
};

const horizonGroup = () => screen.getByRole("radiogroup");

describe("ProjectForm horizon (architecture §10.2)", () => {
  it("describes the horizon by its help text alone when it is valid", () => {
    render(<ProjectForm draft={draft} errors={{}} onChange={() => {}} onReset={() => {}} />);
    expect(horizonGroup().getAttribute("aria-describedby")).toBe("field-horizon-help");
    expect(horizonGroup().getAttribute("aria-invalid")).toBeNull();
  });

  it("links a horizon error (for example from the server's 422) to the radio group", () => {
    render(
      <ProjectForm draft={draft} errors={{ horizon: "Choose a time horizon." }} onChange={() => {}} onReset={() => {}} />,
    );
    const ids = horizonGroup().getAttribute("aria-describedby")!.split(" ");
    expect(ids).toContain("field-horizon-error");
    expect(document.getElementById("field-horizon-error")!.textContent).toContain("Choose a time horizon.");
    expect(horizonGroup().getAttribute("aria-invalid")).toBe("true");
  });
});
