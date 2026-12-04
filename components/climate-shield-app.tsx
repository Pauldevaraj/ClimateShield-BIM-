"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Pencil, ShieldCheck } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { AssumptionsPanel } from "@/components/assumptions-panel";
import { ProjectForm, type FormDraft } from "@/components/project-form";
import { ReferenceDataProvider, useReferenceData } from "@/components/reference-data-provider";
import { Recommendations } from "@/components/recommendations";
import { RiskDashboard } from "@/components/risk-dashboard";
import { ScenarioChart } from "@/components/scenario-chart";
import { OfflineBanner, SaveBar, useOnline, type SaveStatus } from "@/components/save-bar";
import { useAccount } from "@/lib/account";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { buildRecommendations, compareInterventions } from "@/lib/recommendations";
import { assessAcrossHorizons, assessProject } from "@/lib/risk-engine";
import { explainInput } from "@/lib/snapshot";
import {
  createProject,
  projectPath,
  rememberEditToken,
  updateProject,
  type CreatedProject,
  type SaveRequest,
  type SavedProject,
} from "@/lib/project-api";
import { validateProjectInput } from "@/lib/schema";
import { CHARACTERISTIC_IDS, type HazardId, type ProjectInput, type ValidationErrors } from "@/lib/types";

export const DISCLAIMER =
  "Demonstration only — synthetic data and unvalidated screening methodology. Not for engineering design or statutory approval.";

function toDraft(input: ProjectInput): FormDraft {
  return {
    projectName: input.projectName,
    location: input.location,
    buildingType: input.buildingType,
    designLifespan: String(input.designLifespan),
    horizon: input.horizon,
    characteristics: { ...input.characteristics },
  };
}

/** The page: the screen below, with the live reference data (ticket 19). */
export function ClimateShieldApp({ initial }: { initial?: EditableProject }) {
  return (
    <ReferenceDataProvider>
      <ClimateShieldScreen initial={initial} />
    </ReferenceDataProvider>
  );
}

/**
 * A saved project opened in the editor. "edit": by its owner, or by the
 * browser that holds its edit token (saving updates it). "copy": saving
 * creates a new project.
 */
export interface EditableProject {
  project: SavedProject;
  mode: "edit" | "copy";
  /** The browser key of an anonymous project; null for one owned by the signed-in user. */
  editToken: string | null;
}

/** What was last saved, to tell whether there are unsaved changes. */
interface SavedState {
  id: string;
  /** null: the project belongs to the signed-in account. */
  editToken: string | null;
  savedAt: string;
  datasetVersion: string;
  request: string;
}

const FORM_FIELDS = new Set<string>([
  "projectName",
  "location",
  "buildingType",
  "designLifespan",
  "horizon",
  ...CHARACTERISTIC_IDS,
]);

/** The server's 422 fields that name a form input (same keys and words as the form, ticket 05). */
export function formErrors(fields: Record<string, string>): ValidationErrors {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => FORM_FIELDS.has(key))) as ValidationErrors;
}

const requestKey = (r: SaveRequest) => JSON.stringify({ input: r.input, appliedHazards: [...r.appliedHazards].sort() });

function savedStateOf({ project, editToken }: { project: SavedProject; editToken: string | null }): SavedState {
  return {
    id: project.id,
    editToken,
    savedAt: project.savedAt,
    datasetVersion: project.datasetVersion,
    request: requestKey({ input: project.input, appliedHazards: project.appliedHazards }),
  };
}

const PENDING_KEY = "climateshield:pending-inputs";

interface PendingInputs {
  draft: FormDraft;
  appliedHazards: HazardId[];
}

/** Keeps the current inputs for this tab while the user signs in. */
function keepPendingInputs(inputs: PendingInputs): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(inputs));
  } catch {
    // Storage blocked: the user comes back to the demo project.
  }
}

/** The inputs kept before signing in, once; they are then cleared. */
function takePendingInputs(): PendingInputs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PendingInputs>) : null;
    return parsed && typeof parsed.draft === "object" && parsed.draft !== null && Array.isArray(parsed.appliedHazards)
      ? (parsed as PendingInputs)
      : null;
  } catch {
    return null;
  }
}

/** Header and the always-visible synthetic-data notice, shared by every page. */
export function AppChrome({ children, banner }: { children: ReactNode; banner?: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-navy text-white">
        <div className="mx-auto flex min-h-16 max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <ShieldCheck className="size-7 text-teal-300" aria-hidden="true" />
            <div>
              <p className="text-lg font-bold leading-tight">ClimateShield BIM</p>
              <p className="text-xs text-slate-300">Early climate-risk screening for federal building projects</p>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-slate-500 px-3 py-1 text-xs text-slate-200 sm:inline">
              Proof of concept · Synthetic data
            </span>
            <AccountMenu />
          </div>
        </div>
      </header>

      <div role="note" className="border-b border-amber-300 bg-amber-50 text-amber-950">
        <p className="mx-auto flex max-w-[1360px] items-start gap-2 px-4 py-2.5 text-sm font-semibold sm:items-center sm:px-8">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
          {DISCLAIMER}
        </p>
      </div>
      {banner}
      {children}
      <footer className="mx-auto max-w-[1360px] px-4 pb-8 pt-2 text-xs text-muted-foreground sm:px-8">
        <Link href="/privacy" className="underline">
          Privacy notice
        </Link>
      </footer>
    </div>
  );
}

/**
 * Owns all interactive state (the raw form draft and the applied interventions).
 * Everything else is derived on each render from the pure domain functions and
 * the reference data, so results can never go stale.
 */
function ClimateShieldScreen({ initial }: { initial?: EditableProject }) {
  const {
    data: { version: dataVersion, climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules },
    status: dataStatus,
  } = useReferenceData();
  const [draft, setDraft] = useState<FormDraft>(() => toDraft(initial?.project.input ?? DEMO_PROJECT));
  const [appliedHazards, setAppliedHazards] = useState<HazardId[]>(() => initial?.project.appliedHazards ?? []);
  const account = useAccount();
  // Inputs kept while the user went to sign in (ticket 13). Read after the first render, which must match
  // the prerendered page; sessionStorage is the outside system this effect syncs from.
  useEffect(() => {
    if (initial) return;
    const pending = takePendingInputs();
    if (!pending) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from sessionStorage after hydration
    setDraft(pending.draft);
    setAppliedHazards(pending.appliedHazards);
  }, [initial]);
  const [saved, setSaved] = useState<SavedState | null>(() =>
    initial?.mode === "edit" ? savedStateOf({ project: initial.project, editToken: initial.editToken }) : null,
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: "idle" });
  /**
   * An update was refused (403) or the project is gone (404): this browser can't change the saved
   * project, so every later Save creates a new one, even after more edits. Cleared by a successful save.
   */
  const [mustSaveAsNew, setMustSaveAsNew] = useState(false);
  /**
   * What Reset returns to. A saved project opened from its link resets to its last saved inputs; a new
   * screening resets to the demo project (ticket 07), even after it has been saved.
   */
  const [resetTo, setResetTo] = useState<{ input: ProjectInput; appliedHazards: HazardId[] } | null>(() =>
    initial ? { input: initial.project.input, appliedHazards: initial.project.appliedHazards } : null,
  );
  /** Per-field errors from a 422 on save (ticket 11), shown on the same inputs until the user edits. */
  const [serverErrors, setServerErrors] = useState<ValidationErrors>({});
  const online = useOnline();
  const [inputsOpenOnMobile, setInputsOpenOnMobile] = useState(false);

  const validation = useMemo(() => validateProjectInput(draft, vulnerabilityRules), [draft, vulnerabilityRules]);
  const input = validation.ok ? validation.value : null;

  const derived = useMemo(() => {
    if (!input) return null;
    const assessment = assessProject(input, climateDataset, vulnerabilityRules);
    return {
      assessment,
      byHorizon: assessAcrossHorizons(input, climateDataset, vulnerabilityRules),
      recommendations: buildRecommendations(assessment, interventionRules, vulnerabilityRules),
      scenario: compareInterventions(input, appliedHazards, climateDataset, vulnerabilityRules, interventionRules),
      explanation: explainInput(input, { climate: climateDataset, vulnerability: vulnerabilityRules }),
    };
  }, [input, appliedHazards, climateDataset, vulnerabilityRules, interventionRules]);

  const errors: ValidationErrors = { ...serverErrors, ...(validation.ok ? {} : validation.errors) };
  const hasErrors = Object.keys(errors).length > 0;
  /** An edit makes the last save's message out of date (but a save in flight keeps its status). */
  const clearSaveStatus = () => setSaveStatus((s) => (s.state === "saving" ? s : { state: "idle" }));
  const editDraft = (next: FormDraft) => {
    setServerErrors({});
    clearSaveStatus();
    setDraft(next);
  };
  const firstErrorField = [...FORM_FIELDS].find((key) => key in serverErrors) ?? null;
  // A 422 can also name what isn't a form input (for example appliedHazards): those messages are shown in the save bar.
  const otherErrors =
    saveStatus.state === "failed" && saveStatus.failure.kind === "validation"
      ? [...new Set(Object.entries(saveStatus.failure.fields).filter(([k]) => !FORM_FIELDS.has(k)).map(([, m]) => m))]
      : [];

  const current: SaveRequest | null = input ? { input, appliedHazards } : null;
  const currentKey = current ? requestKey(current) : null;
  /** The inputs on screen now, read when a save answers to tell whether the user edited meanwhile. */
  const latestKey = useRef(currentKey);
  useEffect(() => {
    latestKey.current = currentKey;
  }, [currentKey]);
  const dirty = currentKey !== null && saved !== null && currentKey !== saved.request;
  // Results on screen use the live dataset once it has loaded; a project saved with another version is stale.
  const liveVersion = dataStatus === "live" ? dataVersion : null;
  const stale =
    saved !== null && liveVersion !== null && saved.datasetVersion !== liveVersion
      ? { savedVersion: saved.datasetVersion, liveVersion }
      : null;

  /**
   * Saves on the server, which recalculates with the live dataset. Nothing is sent while editing.
   * `asNew`: creates a new project even though one was saved (after a 403 or 404 on update).
   */
  const save = async (asNew = false) => {
    if (!current) return;
    const sent = requestKey(current);
    setSaveStatus({ state: "saving" });
    const target = asNew ? null : saved;
    const result = target ? await updateProject(target.id, target.editToken, current) : await createProject(current);
    // The user may have edited while the request was out: then its answer is about inputs no longer on screen.
    const editedMeanwhile = latestKey.current !== sent;
    if (!result.ok) {
      const { failure } = result;
      if (target && (failure.kind === "forbidden" || failure.kind === "not-found")) setMustSaveAsNew(true);
      if (failure.kind === "validation" && editedMeanwhile) {
        // The edits may have fixed it; the next save checks the inputs again.
        setSaveStatus({ state: "idle" });
        return;
      }
      if (failure.kind === "validation") setServerErrors(formErrors(failure.fields));
      setSaveStatus({ state: "failed", failure });
      return;
    }
    const project = result.value;
    const editToken = target ? target.editToken : ((project as CreatedProject).editToken ?? null);
    if (!target) {
      if (editToken) rememberEditToken(project.id, editToken);
      window.history.replaceState(null, "", projectPath(project.id));
    }
    setMustSaveAsNew(false);
    if (resetTo) setResetTo({ input: project.input, appliedHazards: project.appliedHazards });
    // Stored as sent. If the user edited meanwhile, "unsaved changes" shows instead of "Project saved".
    setSaved(savedStateOf({ project, editToken }));
    setSaveStatus(editedMeanwhile ? { state: "idle" } : { state: "saved" });
  };

  const reset = () => {
    setServerErrors({});
    clearSaveStatus();
    setDraft(toDraft(resetTo?.input ?? DEMO_PROJECT));
    setAppliedHazards(resetTo ? [...resetTo.appliedHazards] : []);
  };

  const toggleIntervention = (hazard: HazardId) => {
    clearSaveStatus();
    setAppliedHazards((prev) => (prev.includes(hazard) ? prev.filter((h) => h !== hazard) : [...prev, hazard]));
  };

  const location = climateDataset.locations.find((l) => l.id === draft.location);
  const buildingType = vulnerabilityRules.buildingTypes.find((b) => b.id === draft.buildingType);

  return (
    <AppChrome banner={online ? null : <OfflineBanner />}>
      <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* Mobile-only summary of the inputs; the full form is collapsible below lg. */}
          <section
            aria-label="Project inputs summary"
            className="rounded-lg border bg-card p-4 shadow-sm lg:hidden"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">Project inputs</h2>
              <button
                type="button"
                onClick={() => setInputsOpenOnMobile((o) => !o)}
                aria-expanded={inputsOpenOnMobile}
                aria-controls="project-form"
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-input bg-white px-3 text-sm font-semibold text-navy"
              >
                <Pencil className="size-4" aria-hidden="true" />
                {inputsOpenOnMobile ? "Hide inputs" : "Edit inputs"}
              </button>
            </div>
            <p className="mt-2 text-sm font-semibold">{draft.projectName || "Untitled project"}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {[location?.name, buildingType?.label, draft.designLifespan && `${draft.designLifespan} yrs`, draft.horizon]
                .filter(Boolean)
                .map((chip) => (
                  <span key={String(chip)} className="rounded bg-muted px-2 py-1 text-slate-700">
                    {chip}
                  </span>
                ))}
            </div>
            {hasErrors && (
              <p className="mt-2 text-sm font-semibold text-destructive">Some inputs need attention.</p>
            )}
          </section>

          <div
            id="project-form"
            className={`${inputsOpenOnMobile || hasErrors ? "block" : "hidden"} w-full lg:block lg:max-w-[400px] lg:shrink-0`}
          >
            <ProjectForm
              draft={draft}
              errors={errors}
              onChange={editDraft}
              onReset={reset}
              resetLabel={resetTo ? "Reset to saved inputs" : undefined}
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <SaveBar
              projectName={draft.projectName}
              saved={
                saved && {
                  savedAt: saved.savedAt,
                  datasetVersion: saved.datasetVersion,
                  url: typeof window === "undefined" ? projectPath(saved.id) : `${window.location.origin}${projectPath(saved.id)}`,
                }
              }
              dirty={dirty}
              stale={stale}
              canSave={current !== null}
              online={online}
              status={saveStatus}
              onSave={() => save()}
              onSaveAsNew={() => save(true)}
              mustSaveAsNew={mustSaveAsNew}
              firstErrorField={firstErrorField}
              otherErrors={otherErrors}
              signInToSave={
                account.state === "signed-out"
                  ? { href: "/sign-in?next=%2F", onLeave: () => keepPendingInputs({ draft, appliedHazards }) }
                  : null
              }
            />

            <nav
              aria-label="Results sections"
              className="sticky top-0 z-10 -mx-4 grid grid-cols-3 gap-1.5 bg-background/95 px-4 py-2 backdrop-blur lg:hidden"
            >
              {[
                ["#scores", "Scores"],
                ["#scenarios", "Scenarios"],
                ["#actions", "Actions"],
              ].map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  className="flex min-h-11 items-center justify-center rounded-md border bg-white text-sm font-semibold text-navy"
                >
                  {label}
                </a>
              ))}
            </nav>

            {derived ? (
              <>
                <div id="scores" className="scroll-mt-16">
                  <RiskDashboard assessment={derived.assessment} explanation={derived.explanation} />
                </div>
                <div id="scenarios" className="scroll-mt-16">
                  <ScenarioChart byHorizon={derived.byHorizon} selectedHorizon={derived.assessment.input.horizon} />
                </div>
                <div id="actions" className="scroll-mt-16">
                  <Recommendations
                    recommendations={derived.recommendations}
                    assessment={derived.assessment}
                    scenario={derived.scenario}
                    applied={appliedHazards}
                    onToggle={toggleIntervention}
                  />
                </div>
              </>
            ) : (
              <section
                role="status"
                aria-labelledby="pending-title"
                className="flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 bg-white px-6 py-14 text-center"
              >
                <h2 id="pending-title" className="text-lg font-bold">
                  Complete the form to see results
                </h2>
                <p className="max-w-md text-sm text-muted-foreground">
                  Scores are hidden while any input is missing or invalid. Previous results are not kept on
                  screen, and missing inputs are never treated as zero risk.
                </p>
              </section>
            )}

            <AssumptionsPanel />
          </div>
        </div>
      </main>
    </AppChrome>
  );
}
