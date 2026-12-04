"use client";

import { Map as MapIcon, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { LocationMap } from "@/components/location-map";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useReferenceData } from "@/components/reference-data-provider";
import { PROJECT_NAME_MAX_LENGTH } from "@/lib/schema";
import { DESIGN_LIFESPANS, type CharacteristicId, type ValidationErrors } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Raw, possibly-invalid form state. Validated by the shared schema (lib/schema.ts) before use. */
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
  /** The reset button's text: a saved project resets to its saved inputs, a new screening to the demo project. */
  resetLabel?: string;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs font-semibold text-destructive">
      {message}
    </p>
  );
}

const legendClass = "mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground";
const controlClass = "h-11 border-input aria-[invalid=true]:border-2 aria-[invalid=true]:bg-red-50/40";

export function ProjectForm({
  draft,
  errors,
  onChange,
  onReset,
  resetLabel = "Reset to demonstration project",
}: ProjectFormProps) {
  const {
    data: { climate: climateDataset, vulnerability: vulnerabilityRules },
  } = useReferenceData();
  const [mapOpen, setMapOpen] = useState(false);
  const mapToggle = useRef<HTMLButtonElement>(null);
  const set = <K extends keyof FormDraft>(key: K, value: FormDraft[K]) => onChange({ ...draft, [key]: value });
  const errorEntries = Object.entries(errors).filter(([, m]) => Boolean(m)) as [string, string][];

  const selectField = (
    key: "location" | "buildingType" | "designLifespan",
    label: string,
    options: { value: string; label: string }[],
    help?: string,
  ) => {
    const id = `field-${key}`;
    const errorId = `${id}-error`;
    const helpId = `${id}-help`;
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        <NativeSelect
          id={id}
          className={controlClass}
          value={draft[key]}
          onChange={(e) => set(key, e.target.value)}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={[help ? helpId : "", errors[key] ? errorId : ""].join(" ").trim() || undefined}
        >
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
        {help && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {help}
          </p>
        )}
        <FieldError id={errorId} message={errors[key]} />
      </div>
    );
  };

  const healthcare = vulnerabilityRules.buildingTypes.find((b) => b.criticalityAdjustment > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Project inputs</CardTitle>
        <CardDescription>Results update as you edit. Prefilled with a fictional demonstration project.</CardDescription>
      </CardHeader>
      <CardContent>
        {errorEntries.length > 0 && (
          <div role="alert" className="mb-5 rounded-md border-2 border-destructive bg-red-50 px-4 py-3">
            <p className="text-sm font-bold text-red-900">
              {errorEntries.length} {errorEntries.length === 1 ? "field needs" : "fields need"} attention
            </p>
            <ul className="mt-1.5 list-disc pl-5 text-sm">
              {errorEntries.map(([field, message]) => (
                <li key={field}>
                  <a href={`#field-${field}`} className="font-semibold text-red-900 underline">
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <form className="grid gap-6" onSubmit={(e) => e.preventDefault()} noValidate>
          <fieldset className="grid gap-4">
            <legend className={legendClass}>Project</legend>
            <div className="grid gap-1.5">
              <Label htmlFor="field-projectName">Project name</Label>
              <Input
                id="field-projectName"
                className={controlClass}
                value={draft.projectName}
                maxLength={PROJECT_NAME_MAX_LENGTH}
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
              "The list does the same as the map, and works with a keyboard and offline.",
            )}
            <div className="-mt-2 grid gap-2">
              <button
                ref={mapToggle}
                type="button"
                aria-expanded={mapOpen}
                aria-controls="location-map"
                onClick={() => setMapOpen((o) => !o)}
                className="inline-flex min-h-11 items-center gap-2 self-start rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold text-navy"
              >
                <MapIcon className="size-4" aria-hidden="true" />
                {mapOpen ? "Hide the map" : "Pick on a map"}
              </button>
              {mapOpen && (
                <div id="location-map">
                  <LocationMap
                    locations={climateDataset.locations}
                    value={draft.location}
                    onChange={(location) => set("location", location)}
                    onDone={() => {
                      setMapOpen(false);
                      mapToggle.current?.focus();
                    }}
                  />
                </div>
              )}
            </div>
            {selectField(
              "buildingType",
              "Building type",
              vulnerabilityRules.buildingTypes.map((b) => ({ value: b.id, label: b.label })),
              healthcare ? `${healthcare.label} adds +${healthcare.criticalityAdjustment} vulnerability (must stay operational).` : undefined,
            )}
            {selectField(
              "designLifespan",
              "Design lifespan",
              DESIGN_LIFESPANS.map((y) => ({ value: String(y), label: `${y} years (to ${2026 + y})` })),
            )}

            <div className="grid gap-1.5">
              <span className="text-sm font-medium" id="field-horizon">
                Assessment horizon
              </span>
              <div
                role="radiogroup"
                aria-labelledby="field-horizon"
                aria-invalid={errors.horizon ? true : undefined}
                aria-describedby={errors.horizon ? "field-horizon-help field-horizon-error" : "field-horizon-help"}
                className={cn(
                  "grid grid-cols-4 overflow-hidden rounded-md border border-input",
                  errors.horizon && "border-2 border-destructive",
                )}
              >
                {climateDataset.horizons.map((h, i) => {
                  const checked = draft.horizon === h.id;
                  return (
                    <label
                      key={h.id}
                      className={cn(
                        "relative flex h-11 cursor-pointer items-center justify-center text-sm font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset",
                        i > 0 && "border-l border-input",
                        checked ? "bg-navy text-white" : "bg-white text-foreground hover:bg-muted",
                      )}
                    >
                      <input
                        type="radio"
                        name="horizon"
                        value={h.id}
                        checked={checked}
                        onChange={() => set("horizon", h.id)}
                        className="sr-only"
                      />
                      {h.id}
                    </label>
                  );
                })}
              </div>
              <p id="field-horizon-help" className="text-xs text-muted-foreground">
                2026 is an illustrative baseline. Future horizons are scenarios, not forecasts.
              </p>
              <FieldError id="field-horizon-error" message={errors.horizon} />
            </div>
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className={legendClass}>BIM-related building characteristics</legend>
            {vulnerabilityRules.characteristics.map((c) => {
              const id = `field-${c.id}`;
              const errorId = `${id}-error`;
              return (
                <div key={c.id} className="grid gap-1.5">
                  <Label htmlFor={id}>{c.label}</Label>
                  <NativeSelect
                    id={id}
                    className={controlClass}
                    value={draft.characteristics[c.id]}
                    onChange={(e) => set("characteristics", { ...draft.characteristics, [c.id]: e.target.value })}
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
                  <p id={`${id}-help`} className="text-xs text-muted-foreground">
                    {c.help}
                  </p>
                  <FieldError id={errorId} message={errors[c.id]} />
                </div>
              );
            })}
          </fieldset>

          <Button type="button" variant="outline" className="h-11" onClick={onReset}>
            <RotateCcw aria-hidden="true" />
            {resetLabel}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
