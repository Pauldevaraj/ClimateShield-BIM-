"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CopyPlus, Loader2, Pencil, RefreshCw } from "lucide-react";
import { AppChrome, ClimateShieldApp, type EditableProject } from "@/components/climate-shield-app";
import { ExportPdfButton } from "@/components/export-pdf-button";
import { AssumptionsPanel } from "@/components/assumptions-panel";
import { Recommendations } from "@/components/recommendations";
import { REFERENCE_DATA_TIMEOUT_MS, ReferenceDataProvider, useReferenceData } from "@/components/reference-data-provider";
import { RiskDashboard } from "@/components/risk-dashboard";
import { CopyLinkButton, formatSavedAt, OfflineBanner, useOnline } from "@/components/save-bar";
import { ScenarioChart } from "@/components/scenario-chart";
import { editTokenFor, fetchProject, projectPath, type SavedProject, type SaveFailure } from "@/lib/project-api";
import { buildRecommendations } from "@/lib/recommendations";
import { parseReferenceData } from "@/lib/reference-data";
import { calculateSnapshot } from "@/lib/snapshot";
import type { HazardResult } from "@/lib/types";

type Load =
  | { state: "loading" }
  | { state: "failed"; failure: SaveFailure }
  | { state: "view"; project: SavedProject; editToken: string | null; canEdit: boolean }
  | { state: "edit"; initial: EditableProject };

/** Owner (signed in) or the browser holding an anonymous project's key can edit; anyone else views. */
function viewState(project: SavedProject): Load {
  const editToken = project.ownedByYou ? null : editTokenFor(project.id);
  return { state: "view", project, editToken, canEdit: project.ownedByYou || editToken !== null };
}

/** /p/{id}: a saved project opened from its link (mockup 11). */
export function SavedProjectPage({ id }: { id: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchProject(id).then((result) => {
      if (cancelled) return;
      setLoad(
        result.ok
          ? viewState(result.value)
          : { state: "failed", failure: result.failure },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  if (load.state === "edit") return <ClimateShieldApp initial={load.initial} />;

  if (load.state === "view") {
    return (
      <ReferenceDataProvider version={load.project.datasetVersion}>
        <SavedProjectView
          project={load.project}
          canEdit={load.canEdit}
          onEdit={() =>
            setLoad({ state: "edit", initial: { project: load.project, mode: "edit", editToken: load.editToken } })
          }
          onCopy={() => {
            window.history.replaceState(null, "", "/");
            setLoad({ state: "edit", initial: { project: load.project, mode: "copy", editToken: null } });
          }}
        />
      </ReferenceDataProvider>
    );
  }

  return (
    <AppChrome>
      <main className="mx-auto max-w-[1360px] px-4 py-10 sm:px-8">
        {load.state === "loading" ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Opening the saved project…
          </p>
        ) : (
          <section role="alert" className="max-w-xl rounded-lg border bg-card p-6 shadow-sm">
            <h1 className="text-lg font-bold">
              {load.failure.kind === "not-found" ? "This project doesn't exist" : "The project couldn't be opened"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {load.failure.kind === "not-found"
                ? "The link may be mistyped, or the project was deleted."
                : load.failure.kind === "offline"
                  ? "Opening a saved project needs a connection. You can still run a new screening offline."
                  : "Something went wrong on our side. Try again in a moment."}
              {load.failure.kind === "server" && load.failure.reference && (
                <span className="mt-1 block text-xs">Reference: {load.failure.reference}</span>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {load.failure.kind !== "not-found" && (
                <button
                  type="button"
                  onClick={() => {
                    setLoad({ state: "loading" });
                    setAttempt((a) => a + 1);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white"
                >
                  <RefreshCw className="size-4" aria-hidden="true" /> Try again
                </button>
              )}
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-md border border-input bg-white px-4 text-sm font-semibold text-navy"
              >
                Start a new screening
              </Link>
            </div>
          </section>
        )}
      </main>
    </AppChrome>
  );
}

const noSubscribe = () => () => {};

interface ViewProps {
  project: SavedProject;
  canEdit: boolean;
  onEdit: () => void;
  onCopy: () => void;
}

/** The stored result, shown exactly as saved, with the dataset version it was calculated with. */
function SavedProjectView({ project, canEdit, onEdit, onCopy }: ViewProps) {
  const online = useOnline();
  const {
    data: { vulnerability, interventions },
  } = useReferenceData();
  const { result } = project;
  // Stored with the result since tickets 08–12; rebuilt from the saved version's rules for older saves.
  const recommendations = useMemo(
    () => result.recommendations ?? buildRecommendations(result.assessment, interventions, vulnerability),
    [result.recommendations, result.assessment, interventions, vulnerability],
  );
  const olderDataset =
    project.liveDatasetVersion !== null && project.liveDatasetVersion !== project.datasetVersion
      ? project.liveDatasetVersion
      : null;
  // The full link needs the browser's origin; the prerendered HTML uses the path alone.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const url = `${origin}${projectPath(project.id)}`;

  return (
    <AppChrome banner={online ? null : <OfflineBanner />}>
      <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-8">
        <div className="flex flex-col gap-5">
          <section aria-label="Saved project" className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className="truncate font-bold">{project.input.projectName}</h1>
                <p className="text-sm text-muted-foreground">
                  Saved {formatSavedAt(project.savedAt)} ·{" "}
                  {canEdit ? `dataset ${project.datasetVersion} (synthetic)` : "opened from a shared link · view only"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <CopyLinkButton url={url} />
                <ExportPdfButton assessmentId={project.assessmentId} />
                {canEdit ? (
                  <button
                    type="button"
                    onClick={onEdit}
                    className="inline-flex min-h-11 items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white"
                  >
                    <Pencil className="size-4" aria-hidden="true" /> Edit
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCopy}
                    className="inline-flex min-h-11 items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white"
                  >
                    <CopyPlus className="size-4" aria-hidden="true" /> Make a copy to edit
                  </button>
                )}
              </div>
            </div>
          </section>

          {olderDataset && <OlderDatasetNotice project={project} liveVersion={olderDataset} />}

          <p className="text-sm text-muted-foreground">
            Results as saved, calculated on the server with synthetic dataset {project.datasetVersion}.
          </p>
          <div id="scores" className="scroll-mt-16">
            <RiskDashboard assessment={result.assessment} explanation={result.explanation} />
          </div>
          <div id="scenarios" className="scroll-mt-16">
            <ScenarioChart byHorizon={result.scenarioSweep} selectedHorizon={project.input.horizon} />
          </div>
          <div id="actions" className="scroll-mt-16">
            <Recommendations
              recommendations={recommendations}
              assessment={result.assessment}
              scenario={result.interventionComparison}
              applied={project.appliedHazards}
              onToggle={() => {}}
              readOnly
            />
          </div>
          <AssumptionsPanel />
        </div>
      </main>
    </AppChrome>
  );
}

const scoreText = (h: HazardResult | undefined) => (h && h.status === "available" ? String(h.score) : "unavailable");

/** "Assessed with an older dataset": offers the new scores next to the saved ones, without changing the project. */
function OlderDatasetNotice({ project, liveVersion }: { project: SavedProject; liveVersion: string }) {
  const { hazardLabel } = useReferenceData();
  const [state, setState] = useState<
    | { state: "idle" }
    | { state: "loading" }
    | { state: "failed" }
    | { state: "done"; version: string; hazards: HazardResult[]; overall: string }
  >({ state: "idle" });

  const recalculate = async () => {
    setState({ state: "loading" });
    // AbortController and a timer, as the reference-data loader does (AbortSignal.timeout is missing in older browsers).
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REFERENCE_DATA_TIMEOUT_MS);
    try {
      const res = await fetch("/api/v1/reference-data", {
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = parseReferenceData(((await res.json()) as { data: unknown }).data);
      const fresh = calculateSnapshot(project.input, project.appliedHazards, data).assessment;
      setState({
        state: "done",
        // The version actually fetched: it may be newer than the one named when the page opened.
        version: data.version,
        hazards: fresh.hazards,
        overall: fresh.overall.status === "available" ? String(fresh.overall.score) : "unavailable",
      });
    } catch {
      setState({ state: "failed" });
    } finally {
      clearTimeout(timer);
    }
  };

  const saved = project.result.assessment;
  const announcement =
    state.state === "loading"
      ? "Recalculating with the live dataset…"
      : state.state === "failed"
        ? "The live dataset couldn't be loaded. Try again when you're online."
        : state.state === "done"
          ? `Recalculated with dataset ${state.version}: overall priority ${state.overall}, saved ${
              saved.overall.status === "available" ? saved.overall.score : "unavailable"
            }. The comparison table is shown below.`
          : "";
  return (
    <section
      aria-labelledby="older-dataset-title"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      {/* Always mounted, so each change of state is announced. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <h2 id="older-dataset-title" className="flex items-center gap-2 font-bold">
        <AlertTriangle className="size-4" aria-hidden="true" /> Assessed with an older dataset
      </h2>
      <p className="mt-1">
        These results were saved with synthetic dataset {project.datasetVersion}. The live dataset is now {liveVersion}, so
        a new assessment could give different scores. The saved results below are shown exactly as they were saved.
      </p>
      {state.state !== "done" && (
        <div className="mt-3">
          <button
            type="button"
            onClick={recalculate}
            disabled={state.state === "loading"}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-amber-400 bg-white px-4 font-semibold text-amber-950 disabled:opacity-60"
          >
            <RefreshCw className={state.state === "loading" ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
            Recalculate with dataset {liveVersion}
          </button>
          <p className="mt-1 text-xs">
            {state.state === "failed"
              ? "The live dataset couldn't be loaded. Try again when you're online."
              : "Recalculating shows the new scores next to the saved ones. It doesn't change the saved project."}
          </p>
        </div>
      )}
      {state.state === "done" && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[320px] border-collapse bg-white text-left">
            <caption className="sr-only">Saved scores compared with dataset {state.version}</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="px-2 py-2">Hazard</th>
                <th scope="col" className="px-2 py-2">Saved ({project.datasetVersion})</th>
                <th scope="col" className="px-2 py-2">Dataset {state.version}</th>
              </tr>
            </thead>
            <tbody>
              {saved.hazards.map((h) => (
                <tr key={h.hazard} className="border-b">
                  <th scope="row" className="px-2 py-2 font-semibold">{hazardLabel(h.hazard)}</th>
                  <td className="px-2 py-2">{scoreText(h)}</td>
                  <td className="px-2 py-2">{scoreText(state.hazards.find((x) => x.hazard === h.hazard))}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-2 py-2 font-bold">Overall priority</th>
                <td className="px-2 py-2 font-bold">
                  {saved.overall.status === "available" ? saved.overall.score : "unavailable"}
                </td>
                <td className="px-2 py-2 font-bold">{state.overall}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-1 text-xs">The saved project is unchanged.</p>
        </div>
      )}
    </section>
  );
}
