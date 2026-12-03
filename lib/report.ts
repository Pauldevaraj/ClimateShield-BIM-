/**
 * What the PDF report says (ticket 16, mockup 25), built only from one stored
 * assessment and the dataset version it was calculated with. Pure: no
 * database, no PDF library, so tests can check every number against the
 * stored snapshot.
 *
 * Nothing is recalculated except the "score if applied" of a suggested
 * intervention, which uses the shared engine's calculateScore with the stored
 * severity, exposure and the stored vulnerability after the change.
 */
import { createLabels } from "@/lib/reference-data";
import { calculateScore, scoreToBand } from "@/lib/risk-engine";
import type { ResultSnapshot } from "@/lib/snapshot";
import { HORIZONS, type ClimateDataset, type HazardId, type ProjectInput, type RiskBand, type VulnerabilityRules } from "@/lib/types";

export interface ReportSource {
  projectName: string;
  assessmentId: string;
  savedAt: Date;
  datasetVersion: string;
  input: ProjectInput;
  appliedHazards: HazardId[];
  result: ResultSnapshot;
  /** The dataset version the result was calculated with (not necessarily the live one). */
  data: { climate: ClimateDataset; vulnerability: VulnerabilityRules };
}

export interface ReportHazardRow {
  hazard: string;
  characteristic: string;
  /** "S 4 × E 4 × V 5 = 80 / 125", or why it is unavailable. */
  formula: string;
  score: number | null;
  band: string;
  bandId: RiskBand | null;
}

export interface ReportModel {
  title: string;
  projectName: string;
  assessedAt: string;
  printedAt: string;
  disclaimer: string;
  footer: string;
  details: { label: string; value: string }[];
  overall:
    | { available: true; score: number; band: string; bandId: string; hazard: string; partial: boolean }
    | { available: false };
  hazards: ReportHazardRow[];
  bandNote: string;
  horizons: { id: string; label: string }[];
  /** Hazard label and its score per horizon (null: unavailable). */
  scenarios: { hazard: string; scores: (number | null)[] }[];
  interventions: { rank: number; title: string; change: string; effect: string; applied: boolean }[];
  /** Interventions not offered, and why (rule 5: explain rather than offer one that changes nothing). */
  notOffered: { title: string; reason: string }[];
  interventionNote: string;
  assumptions: string[];
}

const TIME_ZONE = "Asia/Kuala_Lumpur";
const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: TIME_ZONE,
});
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TIME_ZONE });

/** "7c2e…91": enough to match a report to its assessment without printing the whole id. */
export function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 4)}…${id.slice(-2)}` : id;
}

/** A safe download name, e.g. "climateshield-district-health-clinic-2026-12-03.pdf". */
export function reportFileName(projectName: string, savedAt: Date): string {
  const slug = projectName
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 60)
    .replace(/-+$/, "");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(savedAt);
  return `climateshield-${slug || "project"}-${day}.pdf`;
}

export function buildReportModel(source: ReportSource, now: Date = new Date()): ReportModel {
  const { climate, vulnerability } = source.data;
  const labels = createLabels(source.data);
  const { input, result } = source;
  const location = climate.locations.find((l) => l.id === input.location);
  const buildingType = vulnerability.buildingTypes.find((b) => b.id === input.buildingType);
  const characteristicLabel = (id: string) => labels.characteristicDefinition(id)?.label ?? id;
  const disclaimer = climate.meta.disclaimer;

  const hazards: ReportHazardRow[] = result.assessment.hazards.map((h) => {
    if (h.status === "unavailable") {
      return {
        hazard: labels.hazardLabel(h.hazard),
        characteristic: "—",
        formula: `Unavailable: no ${h.missing.join(" or ")} value`,
        score: null,
        band: "Unavailable",
        bandId: null,
      };
    }
    return {
      hazard: labels.hazardLabel(h.hazard),
      characteristic: `${characteristicLabel(h.characteristic)}: ${labels.optionLabel(h.characteristic, h.characteristicOption)}`,
      formula: `S ${h.severity} × E ${h.exposure} × V ${h.vulnerability} = ${h.rawRisk} / 125`,
      score: h.score,
      band: labels.bandLabel(h.band),
      bandId: h.band,
    };
  });

  const overall = result.assessment.overall;
  const applied = new Set(source.appliedHazards);
  const interventions = result.recommendations
    .filter((r) => r.canImprove)
    .map((r) => {
      const hazard = result.assessment.hazards.find((h) => h.hazard === r.hazard);
      let effect = labels.hazardLabel(r.hazard);
      if (hazard?.status === "available" && r.vulnerabilityAfter !== null) {
        const after = calculateScore(hazard.severity, hazard.exposure, r.vulnerabilityAfter).score;
        effect = `${labels.hazardLabel(r.hazard)} ${hazard.score} to ${after} (${labels.bandLabel(
          scoreToBand(after, climate.riskBands.bands),
        )})`;
      }
      return {
        rank: r.rank,
        title: r.rule.title,
        change: `${characteristicLabel(r.rule.characteristic)}: ${labels.optionLabel(
          r.rule.characteristic,
          r.currentOption,
        )} to ${labels.optionLabel(r.rule.characteristic, r.proposedOption)}`,
        effect,
        applied: applied.has(r.hazard),
      };
    });

  const notOffered = result.recommendations
    .filter((r) => !r.canImprove)
    .map((r) => {
      const option = labels.optionLabel(r.rule.characteristic, r.currentOption);
      const reason =
        r.blockedReason === "criticality-cap"
          ? `Moving up one category would not lower the score: the ${buildingType?.label.toLowerCase() ?? "building type"} criticality adjustment keeps vulnerability at the maximum of 5.`
          : r.blockedReason === "best-category"
            ? `Already at the highest documented category (${option}).`
            : "Vulnerability could not be worked out for this category.";
      return { title: r.rule.title, reason };
    });

  const appliedNames = source.appliedHazards.map((h) => labels.hazardLabel(h));
  const interventionNote = [
    appliedNames.length === 0
      ? "None of these were applied in the saved project, so the scores on page 1 are without interventions."
      : `Applied in the saved project: ${appliedNames.join(", ")}. The scores on page 1 are before these interventions; "Score if applied" shows the change.`,
    "Interventions change vulnerability only. Climate severity and site exposure are held constant. Changes are illustrative, not proven risk reductions.",
  ].join(" ");

  const bands = climate.riskBands.bands.map((b) => `${b.label} ${b.min}–${b.max}`).join(" · ");
  const horizonLabel = (id: string) => climate.horizons.find((h) => h.id === id)?.label ?? id;

  return {
    title: "Climate-risk screening report",
    projectName: source.projectName,
    assessedAt: dateTime.format(source.savedAt),
    printedAt: dateOnly.format(now),
    disclaimer,
    footer: `ClimateShield BIM · ${source.projectName} · assessment ${shortId(source.assessmentId)} · dataset ${source.datasetVersion} (synthetic)`,
    details: [
      { label: "Name", value: source.projectName },
      { label: "Location", value: location ? `${location.name}, ${location.state}` : input.location },
      { label: "Building type", value: buildingType?.label ?? input.buildingType },
      { label: "Design lifespan · horizon", value: `${input.designLifespan} years · ${horizonLabel(input.horizon)}` },
      { label: "Building values", value: "Entered by hand (no model uploaded)" },
    ],
    overall:
      overall.status === "available"
        ? {
            available: true,
            score: overall.score,
            band: labels.bandLabel(overall.band),
            bandId: overall.band,
            hazard: labels.hazardLabel(overall.hazard),
            partial: overall.partial,
          }
        : { available: false },
    hazards,
    bandNote: `Score = S × E × V ÷ 125 × 100. Inputs are ordinal 1–5. Bands (provisional): ${bands}.`,
    horizons: HORIZONS.map((id) => ({ id, label: horizonLabel(id) })),
    scenarios: result.assessment.hazards.map((h) => ({
      hazard: labels.hazardLabel(h.hazard),
      scores: HORIZONS.map((y) => {
        const at = result.scenarioSweep[y].hazards.find((x) => x.hazard === h.hazard);
        return at?.status === "available" ? at.score : null;
      }),
    })),
    interventions,
    notOffered,
    interventionNote,
    assumptions: [
      ...climate.meta.assumptions,
      "Risk bands and max-score aggregation are provisional and need stakeholder review.",
      "Each hazard takes vulnerability from one building characteristic, so nothing is counted twice.",
      `Potential future validation sources (not sources of these values): ${climate.meta.potentialValidationSources
        .map((s) => s.name)
        .join(", ")}.`,
    ],
  };
}
