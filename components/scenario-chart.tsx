"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { climateDataset, hazardLabel } from "@/lib/data";
import { HAZARD_IDS, HORIZONS, type Assessment, type HazardId, type Horizon } from "@/lib/types";

/** Colour + dash pattern per hazard, so lines are distinguishable without colour. */
const SERIES: Record<HazardId, { color: string; dash: string }> = {
  "extreme-rainfall": { color: "#12305a", dash: "0" },
  flooding: { color: "#0f766e", dash: "6 3" },
  "extreme-heat": { color: "#c2410c", dash: "2 3" },
  humidity: { color: "#7c3aed", dash: "10 4 2 4" },
  "strong-winds": { color: "#64748b", dash: "4 4" },
};

interface ScenarioChartProps {
  byHorizon: Record<Horizon, Assessment>;
  selectedHorizon: Horizon;
}

export function ScenarioChart({ byHorizon, selectedHorizon }: ScenarioChartProps) {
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
        <CardTitle>Scenario comparison across horizons</CardTitle>
        <CardDescription>
          Same building and location; only assumed hazard severity changes between horizons. Illustrative
          scenarios, not forecasts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-72 w-full" role="img" aria-label="Line chart of hazard scores by horizon. The same values are listed in the table below.">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d9dee6" />
              <XAxis dataKey="horizon" tick={{ fontSize: 12 }} />
              <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tick={{ fontSize: 12 }} />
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
                  strokeWidth={2}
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
