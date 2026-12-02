"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { climateDataset, vulnerabilityRules } from "@/lib/data";
import { DESIGN_LIFESPANS, type CharacteristicId, type ValidationErrors } from "@/lib/types";

/** Raw, possibly-invalid form state. Validated by the risk engine before use. */
export interface FormDraft {
  projectName: string;
  location: string;
  buildingType: string;
  designLifespan: string;
  horizon: string;
  characteristics: Record<CharacteristicId, string>;
}

interface ProjectFormProps {
  draft: FormDraft;
  errors: ValidationErrors;
  onChange: (draft: FormDraft) => void;
  onReset: () => void;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function ProjectForm({ draft, errors, onChange, onReset }: ProjectFormProps) {
  const set = <K extends keyof FormDraft>(key: K, value: FormDraft[K]) =>
    onChange({ ...draft, [key]: value });

  const selectField = (
    key: "location" | "buildingType" | "designLifespan" | "horizon",
    label: string,
    options: { value: string; label: string }[],
  ) => {
    const id = `field-${key}`;
    const errorId = `${id}-error`;
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        <NativeSelect
          id={id}
          value={draft[key]}
          onChange={(e) => set(key, e.target.value)}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={errors[key] ? errorId : undefined}
        >
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
        <FieldError id={errorId} message={errors[key]} />
      </div>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Project inputs</CardTitle>
        <CardDescription>
          Results update as you edit. Start from the prefilled demonstration project or enter your own
          simplified inputs.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-6" onSubmit={(e) => e.preventDefault()} noValidate>
          <fieldset className="grid gap-4">
            <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-teal">
              1. Project
            </legend>
            <div className="grid gap-1.5">
              <Label htmlFor="field-projectName">Project name</Label>
              <Input
                id="field-projectName"
                value={draft.projectName}
                maxLength={100}
                onChange={(e) => set("projectName", e.target.value)}
                aria-invalid={errors.projectName ? true : undefined}
                aria-describedby={errors.projectName ? "field-projectName-error" : undefined}
              />
              <FieldError id="field-projectName-error" message={errors.projectName} />
            </div>
            {selectField(
              "location",
              "Location",
              climateDataset.locations.map((l) => ({ value: l.id, label: `${l.name}, ${l.state}` })),
            )}
            {selectField(
              "buildingType",
              "Building type",
              vulnerabilityRules.buildingTypes.map((b) => ({ value: b.id, label: b.label })),
            )}
            {selectField(
              "designLifespan",
              "Design lifespan",
              DESIGN_LIFESPANS.map((y) => ({ value: String(y), label: `${y} years` })),
            )}
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-teal">
              2. BIM-related building characteristics
            </legend>
            {vulnerabilityRules.characteristics.map((c) => {
              const id = `field-${c.id}`;
              const errorId = `${id}-error`;
              return (
                <div key={c.id} className="grid gap-1.5">
                  <Label htmlFor={id}>{c.label}</Label>
                  <p id={`${id}-help`} className="text-xs text-muted-foreground">
                    {c.help}
                  </p>
                  <NativeSelect
                    id={id}
                    value={draft.characteristics[c.id]}
                    onChange={(e) =>
                      set("characteristics", { ...draft.characteristics, [c.id]: e.target.value })
                    }
                    aria-invalid={errors[c.id] ? true : undefined}
                    aria-describedby={[`${id}-help`, errors[c.id] ? errorId : ""].join(" ").trim()}
                  >
                    <option value="">Select…</option>
                    {c.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </NativeSelect>
                  <FieldError id={errorId} message={errors[c.id]} />
                </div>
              );
            })}
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-teal">
              3. Climate assessment horizon
            </legend>
            {selectField(
              "horizon",
              "Assessment horizon",
              climateDataset.horizons.map((h) => ({ value: h.id, label: h.label })),
            )}
          </fieldset>

          <Button type="button" variant="outline" onClick={onReset}>
            <RotateCcw aria-hidden="true" />
            Reset to demonstration project
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
