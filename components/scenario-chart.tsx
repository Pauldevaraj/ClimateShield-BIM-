"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  ReferenceArea,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useReferenceData } from "@/components/reference-data-provider";
import {
  HAZARD_IDS,
  HORIZONS,
  type Assessment,
  type HazardId,
  type Horizon,
  type RiskBand,
  type RiskBandDefinition,
} from "@/lib/types";

/** Colour + dash pattern per hazard, so lines are distinguishable without colour. */
const SERIES: Record<HazardId, { color: string; dash: string; width: number }> = {
  flooding: { color: "#0f766e", dash: "0", width: 3.5 },
  "extreme-rainfall": { color: "#1d4e89", dash: "0", width: 2.5 },
  "extreme-heat": { color: "#c2410c", dash: "8 4", width: 2.5 },
  humidity: { color: "#6b4fa3", dash: "2 4", width: 2.5 },
  "strong-winds": { color: "#64748b", dash: "10 4 2 4", width: 2.5 },
};

const BAND_FILL: Record<RiskBand, string> = {
  low: "#eef3f8",
  moderate: "#faf6e8",
  high: "#fcf2ea",
  "very-high": "#fbefef",
};

/** Provisional risk bands (from the dataset) shaded behind the lines, highest first; adjacent shades meet. */
function shadedBands(bands: readonly RiskBandDefinition[]) {
  return bands
    .map((b, i) => ({ y1: i === 0 ? b.min : bands[i - 1].max, y2: b.max, fill: BAND_FILL[b.band], label: b.label }))
    .reverse();
}

interface ScenarioChartProps {
  byHorizon: Record<Horizon, Assessment>;
  selectedHorizon: Horizon;
}

export function ScenarioChart({ byHorizon, selectedHorizon }: ScenarioChartProps) {
  const {
    data: { climate: climateDataset },
    hazardLabel,
  } = useReferenceData();
  const BANDS = shadedBands(climateDataset.riskBands.bands);
  const horizonLabel = (h: Horizon) => (h === "2026" ? "2026 (baseline)" : h);

  const rows = HORIZONS.map((h) => {
    const row: Record<string, string | number | null> = { horizon: horizonLabel(h) };
    for (const r of byHorizon[h].hazards) {
      row[r.hazard] = r.status === "available" ? r.score : null;
    }
    return row;
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Scenario comparison</CardTitle>
        <CardDescription>
          Same building and location; only assumed hazard severity changes between horizons. Illustrative
          scenarios, not forecasts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-80 w-full" role="img" aria-label="Line chart of hazard scores by horizon. The same values are listed in the table below.">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 16, right: 12, bottom: 0, left: -16 }}>
              {BANDS.map((b) => (
                <ReferenceArea
                  key={b.label}
                  y1={b.y1}
                  y2={b.y2}
                  fill={b.fill}
                  fillOpacity={1}
                  stroke="none"
                  ifOverflow="hidden"
                  label={{ value: b.label, position: "insideTopLeft", fontSize: 11, fill: "#4a5565" }}
                />
              ))}
              <CartesianGrid strokeDasharray="3 3" stroke="#d7dde5" vertical={false} />
              <XAxis dataKey="horizon" tick={{ fontSize: 12 }} interval={0} />
              <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 100]} tick={{ fontSize: 12 }} />
              <ReferenceLine x={horizonLabel(selectedHorizon)} stroke="#12305a" strokeOpacity={0.4} label={{ value: "Selected", fontSize: 11, position: "insideTop" }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {HAZARD_IDS.map((h) => (
                <Line
                  key={h}
                  type="monotone"
                  dataKey={h}
                  name={hazardLabel(h)}
                  stroke={SERIES[h].color}
                  strokeDasharray={SERIES[h].dash}
                  strokeWidth={SERIES[h].width}
                  dot={{ r: 3 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-teal">View as table</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Hazard scores by assessment horizon</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-1 pr-3">Hazard</th>
                  {climateDataset.horizons.map((h) => (
                    <th key={h.id} scope="col" className="py-1 pr-3 tabular-nums">{h.id}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HAZARD_IDS.map((h) => (
                  <tr key={h} className="border-b last:border-0">
                    <th scope="row" className="py-1 pr-3 font-normal">{hazardLabel(h)}</th>
                    {rows.map((row, i) => (
                      <td key={i} className="py-1 pr-3 tabular-nums">{row[h] ?? "Unavailable"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
