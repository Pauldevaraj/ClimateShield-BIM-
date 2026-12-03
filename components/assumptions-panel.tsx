import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useReferenceData, type ReferenceDataStatus } from "@/components/reference-data-provider";

const SOURCE_TEXT: Record<ReferenceDataStatus, string> = {
  bundled: "copy bundled with the app",
  live: "live",
  offline: "copy bundled with the app; live reference data could not be loaded",
};

/**
 * Reads disclosure text straight from the reference data (the live dataset
 * version, or the bundled copy offline) so wording and data cannot drift apart.
 */
export function AssumptionsPanel() {
  const {
    data: { version, climate, vulnerability },
    status,
  } = useReferenceData();
  const { meta } = climate;
  const bands = climate.riskBands.bands.map((b) => `${b.label} ${b.min}–${b.max}`).join(", ");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data and assumptions</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm text-slate-700">
        <p>{meta.disclaimer}</p>
        <ul className="grid list-disc gap-1.5 pl-5">
          {[...meta.assumptions, ...vulnerability.assumptions].map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>
            Risk bands ({bands}) and the highest-score aggregation are provisional defaults requiring stakeholder
            review and technical validation.
          </li>
        </ul>
        <div>
          <h3 className="font-semibold text-foreground">Potential future validation sources</h3>
          <p className="text-xs text-muted-foreground">Not sources of the values shown here.</p>
          <ul className="mt-1.5 grid gap-1">
            {meta.potentialValidationSources.map((s) => (
              <li key={s.name}>
                <strong>{s.name}</strong> — {s.role}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground" data-testid="dataset-version" aria-live="polite">
          Dataset version {version} ({SOURCE_TEXT[status]}).
        </p>
      </CardContent>
    </Card>
  );
}
