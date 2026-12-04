"use client";

import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { RiskBadge } from "@/components/risk-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useReferenceData } from "@/components/reference-data-provider";
import { designLifeEndYear } from "@/lib/risk-engine";
import { completeExplanation, type SnapshotExplanation } from "@/lib/snapshot";
import type { Assessment, AvailableHazardResult, HazardResult, RiskBand } from "@/lib/types";
import { cn } from "@/lib/utils";

const METER_FILL: Record<RiskBand, string> = {
  low: "bg-risk-low",
  moderate: "bg-risk-moderate",
  high: "bg-risk-high",
  "very-high": "bg-risk-very-high",
};

const SCORE_TEXT: Record<RiskBand, string> = {
  low: "text-risk-low",
  moderate: "text-risk-moderate",
  high: "text-risk-high",
  "very-high": "text-risk-very-high",
};

type Explanation = ReturnType<typeof completeExplanation>;

/** The building-type adjustment (D5) in words; "capped at 5" only when the cap changed the value. */
function adjustmentText(base: number, explanation: Explanation): string {
  const adjustment = explanation.criticalityAdjustment;
  const type = explanation.buildingTypeLabel.toLowerCase();
  if (adjustment === 0) return `, plus 0 (no criticality adjustment for ${type})`;
  const capped = base + adjustment > 5;
  return `, plus ${adjustment} for ${type} criticality${capped ? " (capped at 5)" : ""}`;
}

function Breakdown({
  result,
  assessment,
  explanation,
}: {
  result: AvailableHazardResult;
  assessment: Assessment;
  explanation: Explanation;
}) {
  const { hazardLabel } = useReferenceData();
  const hazard = explanation.hazards.find((h) => h.hazard === result.hazard);
  const band = explanation.riskBands.find((b) => b.band === result.band);
  const label = hazardLabel(result.hazard).toLowerCase();
  const location = explanation.locationName;

  const factors: { k: string; v: number; p: ReactNode }[] = [
    {
      k: "Severity",
      v: result.severity,
      p: `Assumed ${label} intensity for ${location} at the ${assessment.input.horizon} horizon (synthetic).`,
    },
    {
      k: "× Exposure",
      v: result.exposure,
      p: `Assumed site exposure for ${location}. Held constant across horizons (synthetic).`,
    },
    {
      k: "× Vulnerability",
      v: result.vulnerability,
      p: hazard?.baseVulnerability != null && hazard.optionLabel ? (
        <>
          {hazard.characteristicLabel} <strong>“{hazard.optionLabel}”</strong> = {hazard.baseVulnerability}
          {adjustmentText(hazard.baseVulnerability, explanation)}.
        </>
      ) : (
        "Derived from one building characteristic (synthetic)."
      ),
    },
  ];

  return (
    <div className="pb-4">
      <h4 className="text-sm font-bold">How this score is calculated</h4>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {factors.map((f) => (
          <div key={f.k} className="rounded-md border border-[#E2C9C9] bg-white p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{f.k}</p>
            <p className="my-1 text-3xl font-bold tabular-nums">{f.v}</p>
            <p className="text-xs text-slate-700">{f.p}</p>
          </div>
        ))}
      </div>
      <ol className="mt-3 flex flex-wrap items-center gap-2 text-sm tabular-nums" aria-label="Calculation steps">
        <li className="rounded-md border bg-white px-3 py-1.5">
          {result.severity} × {result.exposure} × {result.vulnerability} = <strong>{result.rawRisk}</strong> raw
        </li>
        <li aria-hidden="true" className="text-muted-foreground">→</li>
        <li className="rounded-md border bg-white px-3 py-1.5">
          {result.rawRisk} ÷ 125 × 100 = <strong>{result.score}</strong>
        </li>
        <li aria-hidden="true" className="text-muted-foreground">→</li>
        <li className="rounded-md border bg-white px-3 py-1.5">
          <strong>{band?.label ?? result.band}</strong>
          {band ? ` (band ${band.min}–${band.max})` : ""}
        </li>
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Only {hazard ? hazard.characteristicLabel.toLowerCase() : "one building characteristic"} feeds {label}{" "}
        vulnerability, so no building characteristic is counted twice. This is an illustrative ordinal index — not a probability or a validated engineering threshold.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        <span className="font-semibold">Source:</span> synthetic dataset {explanation.datasetVersion}.{" "}
        {explanation.locationProvenance}
      </p>
    </div>
  );
}

function HazardRow({
  result,
  assessment,
  explanation,
  isTop,
  expanded,
  onToggle,
}: {
  result: HazardResult;
  assessment: Assessment;
  explanation: Explanation;
  isTop: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { hazardLabel } = useReferenceData();
  const label = hazardLabel(result.hazard);
  const panelId = `calc-${result.hazard}`;
  // Labels come from the explanation, so a saved project shows those of its own dataset version.
  const explained = explanation.hazards.find((h) => h.hazard === result.hazard);

  if (result.status === "unavailable") {
    return (
      <li className="-mx-5 grid gap-x-4 gap-y-2 bg-slate-50 px-5 py-3.5 md:grid-cols-[minmax(150px,1.2fr)_minmax(190px,1.5fr)_minmax(100px,1fr)_56px_124px] md:items-center">
        <div>
          <h3 className="font-semibold">{label}</h3>
          <p className="text-xs text-muted-foreground">{explained?.characteristicLabel}</p>
        </div>
        <p className="text-sm">
          Missing: {result.missing.join(", ")}
          <span className="block text-xs text-muted-foreground">Unavailable — not treated as zero risk</span>
        </p>
        <div
          aria-hidden="true"
          className="h-2 rounded border border-dashed border-slate-400 bg-[repeating-linear-gradient(45deg,#e6eaf0_0_6px,#fff_6px_10px)]"
        />
        <p className="text-right text-xl font-bold text-muted-foreground" aria-hidden="true">—</p>
        <div><RiskBadge band={null} /></div>
      </li>
    );
  }

  return (
    <li className={cn("-mx-5 px-5", (isTop || expanded) && "bg-red-50/60")}>
      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 py-3.5 md:grid-cols-[minmax(150px,1.2fr)_minmax(190px,1.5fr)_minmax(100px,1fr)_56px_124px] md:items-center">
        <div>
          <h3 className="font-semibold">
            {label}
            {isTop && <span className="ml-1 text-xs font-semibold text-muted-foreground">· top priority</span>}
          </h3>
          <p className="text-xs text-muted-foreground">
            {explained?.characteristicLabel}: {explained?.optionLabel} ·{" "}
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label={`${expanded ? "Hide" : "Show"} calculation for ${label}`}
              className="font-semibold text-teal underline-offset-2 hover:underline"
            >
              {expanded ? "Hide calculation" : "Show calculation"}
            </button>
          </p>
        </div>
        <div className="order-last col-span-2 text-sm tabular-nums md:order-none md:col-span-1">
          S {result.severity} × E {result.exposure} × V {result.vulnerability} = <strong>{result.rawRisk}</strong> / 125
        </div>
        <div className="order-last col-span-2 h-2 overflow-hidden rounded bg-slate-200 md:order-none md:col-span-1" aria-hidden="true">
          <div className={cn("h-full", METER_FILL[result.band])} style={{ width: `${result.score}%` }} />
        </div>
        <p className="hidden text-right text-xl font-bold tabular-nums md:block">{result.score}</p>
        <div className="flex items-center justify-end gap-2 md:justify-start">
          <span className="text-xl font-bold tabular-nums md:hidden">{result.score}</span>
          <RiskBadge band={result.band} />
        </div>
      </div>
      <div id={panelId} hidden={!expanded}>
        {expanded && <Breakdown result={result} assessment={assessment} explanation={explanation} />}
      </div>
    </li>
  );
}

/**
 * `explanation` is how each score was derived: the stored one for a saved
 * project, or `explainInput` of the live data for live results (ticket 08).
 */
export function RiskDashboard({ assessment, explanation }: { assessment: Assessment; explanation: SnapshotExplanation }) {
  const {
    data: { climate: climateDataset, vulnerability: vulnerabilityRules },
    hazardLabel,
  } = useReferenceData();
  const complete = useMemo(
    () => completeExplanation(explanation, assessment.input, { climate: climateDataset, vulnerability: vulnerabilityRules }),
    [explanation, assessment.input, climateDataset, vulnerabilityRules],
  );
  const { input, overall, hazards } = assessment;
  const [expanded, setExpanded] = useState<string | null>(null);
  const state = climateDataset.locations.find((l) => l.id === input.location)?.state;
  const lifeEnd = designLifeEndYear(input.designLifespan);
  const horizonBeforeLifeEnd = Number(input.horizon) < lifeEnd && input.horizon !== "2075";
  const scored = hazards.filter((h) => h.status === "available").length;

  return (
    <div className="flex flex-col gap-5">
      <Card className={overall.status === "available" && overall.band === "very-high" ? "border-red-200" : undefined}>
        <CardContent className="flex flex-wrap items-center gap-7 p-5">
          <div>
            <h2 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Overall screening priority{overall.status === "available" && overall.partial ? " · partial" : ""}
            </h2>
            {overall.status === "available" ? (
              <p className="mt-2 flex items-baseline gap-2">
                <span className={cn("text-5xl font-bold leading-none tabular-nums", SCORE_TEXT[overall.band])}>
                  {overall.score}
                </span>
                <span className="text-sm text-muted-foreground">/ 100</span>
              </p>
            ) : (
              <p className="mt-2 text-2xl font-bold text-muted-foreground">Unavailable</p>
            )}
          </div>
          <div className="flex min-w-[260px] flex-1 flex-col gap-2.5">
            {overall.status === "available" ? (
              <>
                <p className="flex flex-wrap items-center gap-3">
                  <RiskBadge band={overall.band} />
                  <span className="text-base font-bold">
                    {hazardLabel(overall.hazard)} is the highest-priority hazard{overall.partial ? " scored" : ""}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Taken from the single highest hazard score — never an average, so a critical hazard is not hidden.
                </p>
                {overall.partial && (
                  <p role="status" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Partial result — {scored} of {hazards.length} hazards scored.</strong> The overall
                      priority may be understated.
                    </span>
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm">No hazard could be scored with the current data.</p>
            )}
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                state ? `${complete.locationName}, ${state}` : complete.locationName,
                complete.buildingTypeLabel,
                `${input.designLifespan}-year life (to ${lifeEnd})`,
                `Horizon ${input.horizon}`,
              ]
                .filter(Boolean)
                .map((c) => (
                  <span key={c} className="rounded bg-muted px-2 py-1 text-slate-700">{c}</span>
                ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {horizonBeforeLifeEnd && (
        <p className="flex items-start gap-2 rounded-md border border-teal/40 bg-secondary p-3 text-sm text-secondary-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          The {input.designLifespan}-year design life extends to about {lifeEnd}, beyond the selected horizon.
          Consider also reviewing a later horizon.
        </p>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <CardTitle className="text-base">Hazard scores</CardTitle>
              <CardDescription>
                Score = Severity × Exposure × Vulnerability ÷ 125 × 100. Each input is an ordinal 1–5.
              </CardDescription>
            </div>
            <p className="text-xs text-muted-foreground">
              Bands: {complete.riskBands.map((b) => `${b.label} ${b.min}–${b.max}`).join(" · ")} (provisional)
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="divide-y border-t" aria-label="Hazard scores">
            {hazards.map((h) => (
              <HazardRow
                key={h.hazard}
                result={h}
                assessment={assessment}
                explanation={complete}
                isTop={overall.status === "available" && overall.hazard === h.hazard}
                expanded={expanded === h.hazard}
                onToggle={() => setExpanded((e) => (e === h.hazard ? null : h.hazard))}
              />
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            S = assumed climate severity at the horizon · E = assumed site exposure · V = vulnerability from one
            building characteristic (with building-type criticality, max 5). Scores are illustrative indices, not
            probabilities.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
