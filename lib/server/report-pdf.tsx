/**
 * The PDF report (ticket 16, mockup 25), drawn with @react-pdf/renderer on the
 * server from a ReportModel (lib/report.ts). No headless browser; the
 * scenario chart is SVG. The disclaimer and the dataset version are on every
 * page (fixed header and footer). Bands are always written out, never shown
 * by colour alone.
 *
 * Server-only. Uses the built-in Helvetica, so nothing is fetched.
 */
import { Circle, Document, Font, G, Line, Page, Polyline, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { ReportModel } from "@/lib/report";

// Whole words only: hyphenated band and option names read badly.
Font.registerHyphenationCallback((word) => [word]);

const NAVY = "#0F2340";
const MUTED = "#4A5565";
const RULE = "#D5DCE5";
const BAND_COLOUR: Record<string, string> = {
  low: "#2F6B3B",
  moderate: "#8A6100",
  high: "#B54708",
  "very-high": "#B42318",
};

const s = StyleSheet.create({
  page: { paddingTop: 70, paddingBottom: 56, paddingHorizontal: 40, fontSize: 9, color: NAVY, fontFamily: "Helvetica" },
  notice: {
    position: "absolute",
    top: 24,
    left: 40,
    right: 40,
    padding: 6,
    backgroundColor: "#FFF7E6",
    borderWidth: 1,
    borderColor: "#F2C46D",
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    color: "#5C3B00",
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: MUTED,
    borderTopWidth: 1,
    borderTopColor: RULE,
    paddingTop: 5,
  },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 12 },
  title: { fontSize: 17, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 9, color: MUTED, marginTop: 2 },
  meta: { fontSize: 8, color: MUTED, textAlign: "right" },
  h2: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 12, marginBottom: 5 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: RULE, paddingVertical: 4 },
  head: { fontFamily: "Helvetica-Bold", color: MUTED, fontSize: 7.5 },
  note: { fontSize: 7.5, color: MUTED, marginTop: 5 },
  overall: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: RULE, padding: 10, marginTop: 2 },
  bigScore: { fontSize: 26, fontFamily: "Helvetica-Bold", marginRight: 10 },
  bullet: { flexDirection: "row", marginBottom: 2, fontSize: 8 },
});

function Band({ id, label }: { id: string | null; label: string }) {
  return (
    <Text style={{ fontFamily: "Helvetica-Bold", color: id ? (BAND_COLOUR[id] ?? NAVY) : MUTED }}>{label}</Text>
  );
}

function Chrome({ model }: { model: ReportModel }) {
  return (
    <>
      <Text style={s.notice} fixed>
        {model.disclaimer}
      </Text>
      <View style={s.footer} fixed>
        <Text>{model.footer}</Text>
        <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </View>
    </>
  );
}

/** Lines are told apart by dash pattern and a label at the end, not by colour alone. */
const DASHES = ["", "6 3", "2 2", "8 2 2 2", "1 3"];

function ScenarioChart({ model }: { model: ReportModel }) {
  const width = 515;
  const height = 150;
  const left = 28;
  const right = 110;
  const top = 8;
  const bottom = 20;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const x = (i: number) => left + (plotW * i) / Math.max(1, model.horizons.length - 1);
  const y = (score: number) => top + plotH * (1 - score / 100);
  return (
    <Svg width={width} height={height}>
      {[0, 25, 50, 75, 100].map((v) => (
        <Line key={v} x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} stroke={RULE} strokeWidth={0.5} />
      ))}
      {[0, 50, 100].map((v) => (
        <Text key={v} x={left - 4} y={y(v) + 2.5} style={{ fontSize: 6.5, color: MUTED }} textAnchor="end">
          {String(v)}
        </Text>
      ))}
      {model.horizons.map((h, i) => (
        <Text key={h.id} x={x(i)} y={height - 6} style={{ fontSize: 6.5, color: MUTED }} textAnchor="middle">
          {h.id}
        </Text>
      ))}
      {endLabels(model, y).map((l) => (
        <Text key={l.text} x={left + plotW + 6} y={l.y + 2.5} style={{ fontSize: 6.5 }}>
          {l.text}
        </Text>
      ))}
      {model.scenarios.map((row, i) => {
        // A missing value breaks the line: nothing is drawn across a horizon with no data.
        const segments: string[][] = [[]];
        row.scores.forEach((v, j) => {
          if (v === null) segments.push([]);
          else segments[segments.length - 1].push(`${x(j)},${y(v)}`);
        });
        return (
          <G key={row.hazard}>
            {segments.map((points, k) =>
              points.length > 1 ? (
                <Polyline
                  key={k}
                  points={points.join(" ")}
                  fill="none"
                  stroke={NAVY}
                  strokeWidth={1.2}
                  strokeDasharray={DASHES[i % DASHES.length] || undefined}
                />
              ) : points.length === 1 ? (
                <Circle key={k} cx={Number(points[0].split(",")[0])} cy={Number(points[0].split(",")[1])} r={1.8} fill={NAVY} />
              ) : null,
            )}
          </G>
        );
      })}
    </Svg>
  );
}

/** One label per line at its last value, pushed apart so they never overlap. */
function endLabels(model: ReportModel, y: (score: number) => number): { text: string; y: number }[] {
  const labels = model.scenarios.flatMap((row) => {
    const last = [...row.scores].reverse().find((v) => v !== null);
    return last === undefined || last === null ? [] : [{ text: `${row.hazard} ${last}`, y: y(last) }];
  });
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 8);
  return labels;
}

function Table({
  columns,
  rows,
}: {
  columns: { label: string; width: string | number; align?: "right" }[];
  rows: React.ReactNode[][];
}) {
  return (
    <View>
      <View style={s.row}>
        {columns.map((c) => (
          <Text key={c.label} style={[s.head, { width: c.width, textAlign: c.align ?? "left" }]}>
            {c.label}
          </Text>
        ))}
      </View>
      {rows.map((cells, i) => (
        <View key={i} style={s.row} wrap={false}>
          {cells.map((cell, j) => (
            <View key={j} style={{ width: columns[j].width, alignItems: columns[j].align === "right" ? "flex-end" : "flex-start" }}>
              {typeof cell === "string" || typeof cell === "number" ? <Text>{cell}</Text> : cell}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function ReportDocument({ model }: { model: ReportModel }) {
  return (
    <Document title={`${model.title}: ${model.projectName}`} author="ClimateShield BIM" subject={model.disclaimer} language="en-GB">
      <Page size="A4" style={s.page}>
        <Chrome model={model} />
        <View style={s.titleRow}>
          <View>
            <Text style={s.title}>{model.title}</Text>
            <Text style={s.subtitle}>ClimateShield BIM · proof of concept</Text>
          </View>
          <View>
            <Text style={s.meta}>Assessed {model.assessedAt}</Text>
            <Text style={s.meta}>Printed {model.printedAt}</Text>
          </View>
        </View>

        <Text style={s.h2}>Project</Text>
        {model.details.map((d) => (
          <View key={d.label} style={s.row}>
            <Text style={[s.head, { width: "32%", fontSize: 8.5 }]}>{d.label}</Text>
            <Text style={{ width: "68%" }}>{d.value}</Text>
          </View>
        ))}

        <Text style={s.h2}>Overall screening priority</Text>
        <View style={s.overall}>
          {model.overall.available ? (
            <>
              <Text style={[s.bigScore, { color: BAND_COLOUR[model.overall.bandId] ?? NAVY }]}>{model.overall.score}</Text>
              <View>
                <Band id={model.overall.bandId} label={model.overall.band} />
                <Text>
                  {model.overall.hazard} is the highest-priority hazard
                  {model.overall.partial ? " (partial: one or more hazards could not be scored)" : ""}
                </Text>
              </View>
            </>
          ) : (
            <Text style={{ fontFamily: "Helvetica-Bold", color: MUTED }}>
              Unavailable: no hazard could be scored with the stored values.
            </Text>
          )}
        </View>
        <Text style={s.note}>The single highest hazard score, never an average.</Text>

        <Text style={s.h2}>Hazard scores</Text>
        <Table
          columns={[
            { label: "Hazard", width: "17%" },
            { label: "Characteristic", width: "29%" },
            { label: "Severity × Exposure × Vulnerability", width: "32%" },
            { label: "Score", width: "8%", align: "right" },
            { label: "Band", width: "14%", align: "right" },
          ]}
          rows={model.hazards.map((h) => [
            h.hazard,
            h.characteristic,
            h.formula,
            h.score === null ? "—" : String(h.score),
            <Band key="b" id={h.bandId} label={h.band} />,
          ])}
        />
        <Text style={s.note}>{model.bandNote}</Text>

        <View break>
          <Text style={s.h2}>Scenario comparison</Text>
          <ScenarioChart model={model} />
          <Table
            columns={[
              { label: "Hazard", width: "28%" },
              ...model.horizons.map((h) => ({ label: h.label, width: `${72 / model.horizons.length}%`, align: "right" as const })),
            ]}
            rows={model.scenarios.map((r) => [r.hazard, ...r.scores.map((v) => (v === null ? "Unavailable" : String(v)))])}
          />
          <Text style={s.note}>Future horizons are illustrative scenarios, not forecasts. Exposure is held constant across horizons.</Text>
        </View>

        <Text style={s.h2}>Design interventions for technical review</Text>
        {model.interventions.length === 0 ? (
          <Text>No intervention would lower vulnerability for this building.</Text>
        ) : (
          <Table
            columns={[
              { label: "#", width: "5%" },
              { label: "Review", width: "37%" },
              { label: "Assumed change", width: "33%" },
              { label: "Score if applied", width: "25%" },
            ]}
            rows={model.interventions.map((r) => [
              String(r.rank),
              r.applied ? `${r.title} (applied)` : r.title,
              r.change,
              r.effect,
            ])}
          />
        )}
        {model.notOffered.length > 0 && (
          <View style={{ marginTop: 5 }}>
            <Text style={[s.head, { marginBottom: 2 }]}>Not offered</Text>
            {model.notOffered.map((n) => (
              <View key={n.title} style={s.bullet}>
                <Text style={{ width: 10 }}>•</Text>
                <Text style={{ flex: 1 }}>
                  {n.title}: {n.reason}
                </Text>
              </View>
            ))}
          </View>
        )}
        <Text style={s.note}>{model.interventionNote}</Text>

        <Text style={s.h2}>Data and assumptions</Text>
        {model.assumptions.map((a) => (
          <View key={a} style={s.bullet}>
            <Text style={{ width: 10 }}>•</Text>
            <Text style={{ flex: 1 }}>{a}</Text>
          </View>
        ))}
      </Page>
    </Document>
  );
}

/**
 * The built-in Helvetica only has the Windows-1252 (WinAnsi) characters.
 * Anything else (Chinese, Tamil, emoji…) would print as nothing or garbage,
 * so it is shown as "?" instead. An embedded font would need a font file in
 * the repo; not needed while the data and names are Latin-script.
 */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export function pdfSafe(text: string): string {
  return Array.from(text, (ch) => {
    const code = ch.codePointAt(0)!;
    return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(ch) || ch === "\n"
      ? ch
      : "?";
  }).join("");
}

function safeModel<T>(value: T): T {
  if (typeof value === "string") return pdfSafe(value) as T;
  if (Array.isArray(value)) return value.map(safeModel) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, safeModel(v)])) as T;
  }
  return value;
}

export function renderReport(model: ReportModel): Promise<Buffer> {
  return renderToBuffer(<ReportDocument model={safeModel(model)} />);
}
