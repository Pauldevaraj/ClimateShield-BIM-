import { ArrowRight } from "lucide-react";
import { RiskBadge } from "@/components/risk-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useReferenceData } from "@/components/reference-data-provider";
import type { InterventionScenario } from "@/lib/recommendations";
import type { ReferenceData, ReferenceLabels } from "@/lib/reference-data";
import type { Assessment, HazardId, HazardResult, Recommendation } from "@/lib/types";
import { cn } from "@/lib/utils";

interface RecommendationsProps {
  recommendations: Recommendation[];
  assessment: Assessment;
  scenario: InterventionScenario;
  applied: HazardId[];
  onToggle: (hazard: HazardId) => void;
  /** A saved project opened from a link: shows what was applied, without changing it. */
  readOnly?: boolean;
}

/** Plain-English reason an intervention is not offered. */
function blockedMessage(
  r: Recommendation,
  buildingType: string,
  vulnerabilityRules: ReferenceData["vulnerability"],
  optionLabel: ReferenceLabels["optionLabel"],
): string {
  if (r.blockedReason === "criticality-cap") {
    const bt = vulnerabilityRules.buildingTypes.find((b) => b.id === buildingType);
    const label = bt?.label.toLowerCase() ?? "this building type";
    const step = bt ? `+${bt.criticalityAdjustment} ` : "";
    return (
      `Not offered: moving up one category (to “${optionLabel(r.rule.characteristic, r.proposedOption)}”) ` +
      `would not lower the score. The ${step}criticality adjustment for a ${label} keeps vulnerability at the ` +
      `maximum of 5, so a larger design change would be needed.`
    );
  }
  if (r.blockedReason === "unavailable") {
    return "Not offered: vulnerability could not be worked out for this category.";
  }
  return "(already at the highest documented category)";
}

function ScoreCell({ result }: { result: HazardResult }) {
  if (result.status === "unavailable") return <RiskBadge band={null} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <strong className="tabular-nums">{result.score}</strong>
      <RiskBadge band={result.band} />
    </span>
  );
}

function BeforeAfter({ scenario }: { scenario: InterventionScenario }) {
  const {
    data: { climate: climateDataset },
    hazardLabel,
    characteristicDefinition,
    optionLabel,
  } = useReferenceData();
  const { before, after, comparisons, changes } = scenario;
  const location =
    climateDataset.locations.find((l) => l.id === before.input.location)?.name ?? before.input.location;
  const changedHazards = new Set(changes.map((c) => c.hazard));

  return (
    <section
      aria-labelledby="before-after-title"
      className="rounded-lg border-2 border-teal bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="before-after-title" className="text-base font-bold">
          Before / after — {changes.length} illustrative {changes.length === 1 ? "change" : "changes"} applied
        </h3>
        <span className="rounded bg-teal px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
          Illustrative scenario
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(
          [
            ["Before · overall priority", before.overall, false],
            ["After · residual overall priority", after.overall, true],
          ] as const
        ).map(([label, overall, isAfter]) => (
          <div key={label} className={cn("rounded-md border p-3", isAfter && "border-2 border-teal")}>
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
            {overall.status === "available" ? (
              <>
                <p className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-3xl font-bold tabular-nums">{overall.score}</span>
                  <RiskBadge band={overall.band} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{hazardLabel(overall.hazard)}</p>
              </>
            ) : (
              <p className="mt-1">Unavailable</p>
            )}
          </div>
        ))}
      </div>

      <p className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-slate-700" aria-label="Held constant">
        <span>Held constant:</span>
        {[`Location — ${location}`, `Horizon — ${before.input.horizon}`, "Severity", "Exposure"].map((t) => (
          <span key={t} className="rounded border border-dashed border-slate-400 px-2 py-0.5">
            {t}
          </span>
        ))}
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="pb-2 text-left text-xs text-muted-foreground">
            Hazard scores before and after the assumed changes (0–100)
          </caption>
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="px-2 py-2 font-semibold">Hazard</th>
              <th scope="col" className="px-2 py-2 font-semibold">Before</th>
              <th scope="col" className="px-2 py-2 font-semibold">After (residual)</th>
              <th scope="col" className="px-2 py-2 font-semibold">Assumed change</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((c) => {
              const change = changes.find((ch) => ch.hazard === c.hazard);
              const def = change ? characteristicDefinition(change.characteristic) : undefined;
              return (
                <tr key={c.hazard} className={cn("border-b last:border-0", changedHazards.has(c.hazard) && "bg-teal/5")}>
                  <th scope="row" className="px-2 py-3 font-semibold">{hazardLabel(c.hazard)}</th>
                  <td className="px-2 py-3"><ScoreCell result={c.before} /></td>
                  <td className="px-2 py-3"><ScoreCell result={c.after} /></td>
                  <td className="px-2 py-3">
                    {change && def ? (
                      change.from === change.to ? (
                        <span className="text-muted-foreground">Already at the highest documented category</span>
                      ) : (
                        <>
                          {def.label}: {optionLabel(change.characteristic, change.from)} →{" "}
                          {optionLabel(change.characteristic, change.to)}
                          {c.before.status === "available" && c.after.status === "available" && (
                            <span className="block text-xs text-muted-foreground">
                              V {c.before.vulnerability} → {c.after.vulnerability} · S {c.after.severity} and E{" "}
                              {c.after.exposure} unchanged
                            </span>
                          )}
                        </>
                      )
                    ) : (
                      <span className="text-muted-foreground">No change</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 rounded-md bg-muted px-3 py-2 text-xs text-slate-700">
        Each reviewed design is assumed to move up one documented category. This is an illustrative
        assumption, not a verified performance outcome or engineering specification. Residual scores are
        screening indices, not proven risk reductions.
      </p>
    </section>
  );
}

export function Recommendations({
  recommendations,
  assessment,
  scenario,
  applied,
  onToggle,
  readOnly = false,
}: RecommendationsProps) {
  const {
    data: { vulnerability: vulnerabilityRules },
    hazardLabel,
    characteristicDefinition,
    optionLabel,
  } = useReferenceData();
  const unranked = assessment.hazards.filter((h) => h.status === "unavailable");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Prioritised design interventions</CardTitle>
        <CardDescription>
          For technical review — highest-risk hazard first. Apply one to see an illustrative before/after;
          climate assumptions stay fixed.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {applied.length > 0 && <BeforeAfter scenario={scenario} />}

        <ol className="divide-y border-t" aria-label="Recommended interventions">
          {recommendations.map((r) => {
            const isApplied = applied.includes(r.hazard);
            const def = characteristicDefinition(r.rule.characteristic);
            const checkboxId = `apply-${r.hazard}`;
            return (
              <li
                key={r.hazard}
                className={cn(
                  "grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-2 py-4 sm:grid-cols-[28px_minmax(0,1fr)_auto]",
                  isApplied && "-mx-5 bg-teal/5 px-5",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full text-xs font-bold text-white",
                    isApplied ? "bg-teal" : "bg-navy",
                  )}
                >
                  {r.rank}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <strong>
                      <span className="sr-only">Priority {r.rank}: </span>
                      {r.rule.title}
                    </strong>
                    <RiskBadge band={r.band} label={`${hazardLabel(r.hazard)} ${r.score}`} />
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1 text-sm">
                    {def?.label}: <strong>{optionLabel(r.rule.characteristic, r.currentOption)}</strong>
                    {r.canImprove ? (
                      <>
                        <ArrowRight className="size-3.5" aria-label="to" />
                        <strong>{optionLabel(r.rule.characteristic, r.proposedOption)}</strong>
                      </>
                    ) : (
                      r.blockedReason === "best-category" && (
                        <span className="text-muted-foreground">{blockedMessage(r, assessment.input.buildingType, vulnerabilityRules, optionLabel)}</span>
                      )
                    )}
                  </p>
                  {!r.canImprove && r.blockedReason !== "best-category" && (
                    <p id={`${checkboxId}-reason`} className="mt-1 text-sm text-muted-foreground">
                      {blockedMessage(r, assessment.input.buildingType, vulnerabilityRules, optionLabel)}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">{r.rule.description}</p>
                </div>
                <label
                  htmlFor={checkboxId}
                  className={cn(
                    "col-start-2 inline-flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-md border border-teal/40 px-3 text-sm font-semibold text-teal-800 sm:col-start-3",
                    (!r.canImprove || readOnly) && "cursor-not-allowed",
                    !r.canImprove && "opacity-60",
                  )}
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    className="size-4 accent-teal"
                    checked={isApplied && r.canImprove}
                    disabled={!r.canImprove || readOnly}
                    aria-describedby={
                      !r.canImprove && r.blockedReason !== "best-category" ? `${checkboxId}-reason` : undefined
                    }
                    onChange={() => onToggle(r.hazard)}
                  />
                  {isApplied && r.canImprove ? "Applied" : "Apply illustrative change"}
                </label>
              </li>
            );
          })}
        </ol>

        {unranked.length > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {unranked.map((h) => hazardLabel(h.hazard)).join(", ")} not ranked because{" "}
            {unranked.length === 1 ? "its score is" : "their scores are"} unavailable. The related intervention
            can still be raised for technical review.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
