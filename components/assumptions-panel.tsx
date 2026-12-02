import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { climateDataset, vulnerabilityRules } from "@/lib/data";

/** Reads disclosure text straight from the JSON datasets so wording and data cannot drift apart. */
export function AssumptionsPanel() {
  const { meta } = climateDataset;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data and assumptions</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm text-slate-700">
        <p>{meta.disclaimer}</p>
        <ul className="grid list-disc gap-1.5 pl-5">
          {[...meta.assumptions, ...vulnerabilityRules.assumptions].map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>
            Risk bands (Low 0–20, Moderate 21–40, High 41–60, Very High 61–100) and the highest-score
            aggregation are provisional defaults requiring stakeholder review and technical validation.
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
      </CardContent>
    </Card>
  );
}
