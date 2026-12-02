import { AlertTriangle, Info } from "lucide-react";
import { RiskBadge } from "@/components/risk-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { characteristicDefinition, climateDataset, hazardLabel, optionLabel, vulnerabilityRules } from "@/lib/data";
import { designLifeEndYear } from "@/lib/risk-engine";
import type { Assessment, HazardResult } from "@/lib/types";

function HazardCard({ result, isTop }: { result: HazardResult; isTop: boolean }) {
  const label = hazardLabel(result.hazard);

  if (result.status === "unavailable") {
    return (
      <li className="rounded-lg border border-dashed bg-muted/50 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{label}</h3>
          <RiskBadge band={null} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Score unavailable — missing {result.missing.join(", ")}. This is not a zero-risk result.
        </p>
      </li>
    );
  }

  const characteristic = characteristicDefinition(result.characteristic);
  return (
    <li className={`rounded-lg border bg-card p-4 ${isTop ? "ring-2 ring-navy" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{label}</h3>
          {isTop && (
            <p className="text-xs font-semibold uppercase tracking-wide text-navy">Highest priority</p>
          )}
        </div>
        <RiskBadge band={result.band} />
      </div>
      <p className="mt-2 text-3xl font-bold tabular-nums text-navy">
        {result.score}
        <span className="text-base font-normal text-muted-foreground"> / 100</span>
      </p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-medium text-teal">How this score was calculated</summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">Hazard severity</dt>
          <dd className="tabular-nums">{result.severity} / 5</dd>
          <dt className="text-muted-foreground">Site exposure</dt>
          <dd className="tabular-nums">{result.exposure} / 5</dd>
          <dt className="text-muted-foreground">Vulnerability</dt>
          <dd className="tabular-nums">
            {result.vulnerability} / 5{" "}
            <span className="text-muted-foreground">
              ({characteristic?.label}: {optionLabel(result.characteristic, result.characteristicOption)})
            </span>
          </dd>
        </dl>
        <p className="mt-2 rounded bg-muted px-2 py-1 font-mono text-xs">
          {result.severity} × {result.exposure} × {result.vulnerability} = {result.rawRisk}; round({result.rawRisk} ÷ 125 × 100) ={" "}
          {result.score}
        </p>
      </details>
    </li>
  );
}

export function RiskDashboard({ assessment }: { assessment: Assessment }) {
  const { input, overall, hazards } = assessment;
  const location = climateDataset.locations.find((l) => l.id === input.location);
  const horizon = climateDataset.horizons.find((h) => h.id === input.horizon);
  const buildingType = vulnerabilityRules.buildingTypes.find((b) => b.id === input.buildingType);
  const lifeEnd = designLifeEndYear(input.designLifespan);
  const horizonBeforeLifeEnd = Number(input.horizon) < lifeEnd;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Screening results</CardTitle>
        <CardDescription>
          {input.projectName} · {buildingType?.label} · {location?.name} · {horizon?.label}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <section
          aria-labelledby="overall-heading"
          className="rounded-lg bg-navy p-5 text-primary-foreground"
        >
          <h3 id="overall-heading" className="text-sm font-semibold uppercase tracking-wide opacity-80">
            Overall screening priority
          </h3>
          {overall.status === "available" ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-4xl font-bold tabular-nums">{overall.score}</p>
              <RiskBadge band={overall.band} />
              <p className="text-sm">
                Driven by <strong>{hazardLabel(overall.hazard)}</strong> — the highest individual hazard
                score (scores are not averaged).
              </p>
              {overall.partial && (
                <p className="flex w-full items-center gap-2 text-sm">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  Some hazards could not be scored; the priority reflects available data only.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2">Unavailable — no hazard could be scored with the current data.</p>
          )}
        </section>

        {horizonBeforeLifeEnd && (
          <p className="flex items-start gap-2 rounded-md border border-teal/40 bg-secondary p-3 text-sm text-secondary-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            The {input.designLifespan}-year design life extends to about {lifeEnd}, beyond the selected
            horizon. Consider also reviewing a later horizon.
          </p>
        )}

        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Hazard scores">
          {hazards.map((h) => (
            <HazardCard
              key={h.hazard}
              result={h}
              isTop={overall.status === "available" && overall.hazard === h.hazard}
            />
          ))}
        </ul>

        <p className="text-xs text-muted-foreground">
          Provisional bands: Low 0–20 · Moderate 21–40 · High 41–60 · Very High 61–100. Scores are
          illustrative ordinal indices, not probabilities or validated engineering thresholds.
        </p>
      </CardContent>
    </Card>
  );
}
