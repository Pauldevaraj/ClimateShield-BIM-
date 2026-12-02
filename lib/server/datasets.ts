/**
 * Dataset versions in the database: import, promote and read back (ticket 04,
 * architecture D13).
 *
 * Server-only. The flow is:
 *
 *   JSON files → parse (the lib/data.ts validators) → rows → checksum → one transaction
 *
 * - **Bad data is never imported.** The three parsers run before any query, so
 *   a rejected dataset writes nothing. The database constraints (ticket 03)
 *   are a second line of defence, and the import runs in one transaction.
 * - **Versions are kept.** Each import adds a complete copy keyed by its
 *   `dataset_versions` row; nothing is updated or deleted, so saved
 *   assessments stay traceable to the data they used.
 * - **Re-importing unchanged data is a no-op**, detected by a SHA-256 checksum
 *   of exactly what is stored.
 * - **One live version.** `promoteDataset` switches it and records the change
 *   in `dataset_promotions`. New saves and the reference-data API read
 *   `getLiveDataset`; stored assessments keep their own `dataset_version_id`.
 * - **Reading back** rebuilds the JSON shapes and runs them through the same
 *   parsers, so the engine gets exactly the types it already uses, and a
 *   `NULL` severity comes back as `null`, never 0 (D6).
 *
 * Import and promote need a driver with transactions (node-postgres, used by
 * the npm scripts). Reads work with any Drizzle Postgres client, including the
 * app's Neon HTTP client.
 */
import { createHash } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  DataValidationError,
  parseClimateDataset,
  parseInterventionRules,
  parseVulnerabilityRules,
} from "@/lib/data";
import {
  buildingTypes,
  characteristicOptions,
  characteristics,
  datasetPromotions,
  datasetVersions,
  exposureValues,
  hazardCharacteristics,
  hazards,
  horizons,
  interventionRules,
  locations,
  riskBands,
  severityValues,
} from "@/lib/server/schema";
import {
  HAZARD_IDS,
  HORIZONS,
  type ClimateDataset,
  type InterventionRules,
  type VulnerabilityRules,
} from "@/lib/types";

/** Any Drizzle Postgres client or transaction. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DatasetDb = PgDatabase<PgQueryResultHKT, any>;

/** The three datasets, validated together. */
export interface DatasetBundle {
  climate: ClimateDataset;
  vulnerability: VulnerabilityRules;
  interventions: InterventionRules;
}

/** The three JSON files as parsed from disk, not yet validated. */
export interface RawDatasetFiles {
  climate: unknown;
  vulnerability: unknown;
  interventions: unknown;
}

export const DATASET_FILES = {
  climate: "climate-scenarios.json",
  vulnerability: "vulnerability-rules.json",
  interventions: "intervention-rules.json",
} as const;

/** A dataset that is valid but cannot be imported or promoted as asked. */
export class DatasetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatasetError";
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function inFile<T>(file: string, parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof DataValidationError) {
      throw new DataValidationError(`${file}: ${error.message}`);
    }
    throw error;
  }
}

/** Runs the lib/data.ts parsers on all three files. Throws DataValidationError naming the file and path. */
export function parseDatasetBundle(raw: RawDatasetFiles): DatasetBundle {
  const climate = inFile(DATASET_FILES.climate, () => parseClimateDataset(raw.climate));
  const vulnerability = inFile(DATASET_FILES.vulnerability, () => parseVulnerabilityRules(raw.vulnerability));
  const interventions = inFile(DATASET_FILES.interventions, () =>
    parseInterventionRules(raw.interventions, vulnerability),
  );
  return { climate, vulnerability, interventions };
}

// ---------------------------------------------------------------------------
// Bundle <-> rows (pure)
// ---------------------------------------------------------------------------

type Row<T extends { $inferInsert: object }> = Omit<T["$inferInsert"], "datasetVersionId">;

/** Everything stored for one dataset version, without the version id. */
export interface DatasetRows {
  version: Pick<
    typeof datasetVersions.$inferInsert,
    | "version"
    | "vulnerabilityRulesVersion"
    | "interventionRulesVersion"
    | "status"
    | "title"
    | "disclaimer"
    | "assumptions"
    | "vulnerabilityAssumptions"
    | "potentialValidationSources"
    | "bandsProvisional"
  >;
  hazards: Row<typeof hazards>[];
  horizons: Row<typeof horizons>[];
  locations: Row<typeof locations>[];
  exposureValues: Row<typeof exposureValues>[];
  severityValues: Row<typeof severityValues>[];
  characteristics: Row<typeof characteristics>[];
  characteristicOptions: Row<typeof characteristicOptions>[];
  hazardCharacteristics: Row<typeof hazardCharacteristics>[];
  buildingTypes: Row<typeof buildingTypes>[];
  interventionRules: Row<typeof interventionRules>[];
  riskBands: Row<typeof riskBands>[];
}

/** Turns a validated bundle into table rows. `sort_order` keeps the JSON order. */
export function bundleToRows({ climate, vulnerability, interventions }: DatasetBundle): DatasetRows {
  return {
    version: {
      version: climate.meta.version,
      vulnerabilityRulesVersion: vulnerability.version,
      interventionRulesVersion: interventions.version,
      status: climate.meta.status,
      title: climate.meta.title,
      disclaimer: climate.meta.disclaimer,
      assumptions: climate.meta.assumptions,
      vulnerabilityAssumptions: vulnerability.assumptions,
      potentialValidationSources: climate.meta.potentialValidationSources,
      bandsProvisional: climate.riskBands.provisional,
    },
    hazards: climate.hazards.map((h, sortOrder) => ({
      hazard: h.id,
      label: h.label,
      description: h.description,
      sortOrder,
    })),
    horizons: climate.horizons.map((h, sortOrder) => ({ horizon: h.id, label: h.label, sortOrder })),
    locations: climate.locations.map((l, sortOrder) => ({
      location: l.id,
      name: l.name,
      state: l.state,
      latitude: l.coordinates.latitude,
      longitude: l.coordinates.longitude,
      provenance: l.provenance,
      assumptions: l.assumptions,
      sortOrder,
    })),
    exposureValues: climate.locations.flatMap((l) =>
      HAZARD_IDS.map((hazard) => ({ location: l.id, hazard, exposure: l.exposure[hazard] })),
    ),
    severityValues: climate.locations.flatMap((l) =>
      HORIZONS.flatMap((horizon) =>
        HAZARD_IDS.map((hazard) => ({ location: l.id, hazard, horizon, severity: l.severity[horizon][hazard] })),
      ),
    ),
    characteristics: vulnerability.characteristics.map((c, sortOrder) => ({
      characteristic: c.id,
      label: c.label,
      help: c.help,
      sortOrder,
    })),
    characteristicOptions: vulnerability.characteristics.flatMap((c) =>
      c.options.map((o, sortOrder) => ({
        characteristic: c.id,
        optionId: o.id,
        label: o.label,
        vulnerability: o.vulnerability,
        sortOrder,
      })),
    ),
    hazardCharacteristics: HAZARD_IDS.map((hazard) => ({
      hazard,
      characteristic: vulnerability.hazardCharacteristic[hazard],
    })),
    buildingTypes: vulnerability.buildingTypes.map((b, sortOrder) => ({
      buildingType: b.id,
      label: b.label,
      criticalityAdjustment: b.criticalityAdjustment,
      rationale: b.rationale,
      sortOrder,
    })),
    interventionRules: interventions.rules.map((r, sortOrder) => ({
      ruleId: r.id,
      hazard: r.hazard,
      characteristic: r.characteristic,
      title: r.title,
      description: r.description,
      rationale: r.rationale,
      upgrade: r.upgrade,
      assumption: r.assumption,
      sortOrder,
    })),
    riskBands: climate.riskBands.bands.map((b, sortOrder) => ({
      band: b.band,
      label: b.label,
      minScore: b.min,
      maxScore: b.max,
      sortOrder,
    })),
  };
}

const bySortOrder = <T extends { sortOrder: number }>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => a.sortOrder - b.sortOrder);

/**
 * Rebuilds the three JSON shapes from table rows (from `bundleToRows` or read
 * from the database) and validates them with the same parsers as the import.
 */
export function rowsToBundle(rows: DatasetRows): DatasetBundle {
  const exposure = new Map(rows.exposureValues.map((r) => [`${r.location}|${r.hazard}`, r.exposure ?? null]));
  const severity = new Map(
    rows.severityValues.map((r) => [`${r.location}|${r.horizon}|${r.hazard}`, r.severity ?? null]),
  );
  const hazardCharacteristic = new Map(rows.hazardCharacteristics.map((r) => [r.hazard, r.characteristic]));
  // A missing row stays undefined, so the parser rejects it rather than reading it as null.
  const hazardValues = (key: (hazard: string) => string, values: Map<string, number | null>) =>
    Object.fromEntries(HAZARD_IDS.map((h) => [h, values.get(key(h))]));

  const climate = {
    meta: {
      title: rows.version.title,
      status: rows.version.status,
      version: rows.version.version,
      disclaimer: rows.version.disclaimer,
      potentialValidationSources: rows.version.potentialValidationSources,
      assumptions: rows.version.assumptions,
    },
    hazards: bySortOrder(rows.hazards).map((h) => ({ id: h.hazard, label: h.label, description: h.description })),
    horizons: bySortOrder(rows.horizons).map((h) => ({ id: h.horizon, label: h.label })),
    locations: bySortOrder(rows.locations).map((l) => ({
      id: l.location,
      name: l.name,
      state: l.state,
      coordinates:
        l.latitude == null || l.longitude == null
          ? undefined
          : { latitude: l.latitude, longitude: l.longitude, precision: "approximate-town-centre" },
      exposure: hazardValues((h) => `${l.location}|${h}`, exposure),
      severity: Object.fromEntries(
        HORIZONS.map((horizon) => [horizon, hazardValues((h) => `${l.location}|${horizon}|${h}`, severity)]),
      ),
      provenance: l.provenance,
      assumptions: l.assumptions,
    })),
    riskBands: {
      provisional: rows.version.bandsProvisional,
      bands: bySortOrder(rows.riskBands).map((b) => ({
        band: b.band,
        label: b.label,
        min: b.minScore,
        max: b.maxScore,
      })),
    },
  };

  const vulnerability = {
    version: rows.version.vulnerabilityRulesVersion,
    hazardCharacteristic: Object.fromEntries(HAZARD_IDS.map((h) => [h, hazardCharacteristic.get(h)])),
    characteristics: bySortOrder(rows.characteristics).map((c) => ({
      id: c.characteristic,
      label: c.label,
      help: c.help,
      options: bySortOrder(rows.characteristicOptions.filter((o) => o.characteristic === c.characteristic)).map(
        (o) => ({ id: o.optionId, label: o.label, vulnerability: o.vulnerability }),
      ),
    })),
    buildingTypes: bySortOrder(rows.buildingTypes).map((b) => ({
      id: b.buildingType,
      label: b.label,
      criticalityAdjustment: b.criticalityAdjustment,
      rationale: b.rationale,
    })),
    assumptions: rows.version.vulnerabilityAssumptions,
  };

  const interventions = {
    version: rows.version.interventionRulesVersion,
    rules: bySortOrder(rows.interventionRules).map((r) => ({
      id: r.ruleId,
      hazard: r.hazard,
      characteristic: r.characteristic,
      title: r.title,
      description: r.description,
      rationale: r.rationale,
      upgrade: r.upgrade,
      assumption: r.assumption,
    })),
  };

  return parseDatasetBundle({ climate, vulnerability, interventions });
}

/** JSON with object keys sorted, so equal data always serialises the same way. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 of exactly what is stored for a version. Independent of key order and of the version id. */
export function datasetChecksum(rows: DatasetRows): string {
  return createHash("sha256").update(canonicalJson(rows)).digest("hex");
}

/** First path where two JSON values differ, or null if they are equal. */
function firstDifference(a: unknown, b: unknown, path = ""): string | null {
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    if (Array.isArray(a) !== Array.isArray(b)) return path || "root";
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of [...keys].sort()) {
      const diff = firstDifference(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        Array.isArray(a) ? `${path}[${key}]` : path ? `${path}.${key}` : key,
      );
      if (diff) return diff;
    }
    return null;
  }
  return Object.is(a, b) ? null : path || "root";
}

/**
 * Validates the files and prepares exactly what will be stored. Throws
 * DataValidationError if the data is invalid or holds a field the database
 * does not store (it would otherwise be lost silently on import).
 */
export function prepareDataset(raw: RawDatasetFiles): { bundle: DatasetBundle; rows: DatasetRows; checksum: string } {
  const bundle = parseDatasetBundle(raw);
  const rows = bundleToRows(bundle);
  const stored = rowsToBundle(rows);
  const diff = firstDifference(JSON.parse(canonicalJson(bundle)), JSON.parse(canonicalJson(stored)));
  if (diff) {
    const [part, ...rest] = diff.split(".");
    const file = DATASET_FILES[part as keyof typeof DATASET_FILES] ?? part;
    throw new DataValidationError(
      `${file}: ${rest.join(".")} is not stored in the database. Add a column and a migration first, or remove it.`,
    );
  }
  return { bundle, rows, checksum: datasetChecksum(rows) };
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

/** Serialises imports and promotions. Advisory locks need no table privileges. */
const lockDatasetVersions = (db: DatasetDb) =>
  db.execute(sql`select pg_advisory_xact_lock(hashtext('climateshield.dataset_versions'))`);

export type ImportResult =
  | { status: "imported"; id: string; version: string; checksum: string }
  | { status: "unchanged"; id: string; version: string; checksum: string; isLive: boolean };

/**
 * Validates the files, then stores them as a new dataset version in one
 * transaction. Unchanged data (same checksum) returns the existing version.
 * Does not make the version live: use `promoteDataset`.
 */
export async function importDataset(db: DatasetDb, raw: RawDatasetFiles): Promise<ImportResult> {
  // Before any query: invalid data never reaches the database.
  const { rows, checksum } = prepareDataset(raw);
  const version = rows.version.version;

  return db.transaction(async (tx) => {
    await lockDatasetVersions(tx);

    const [same] = await tx
      .select({ id: datasetVersions.id, version: datasetVersions.version, isLive: datasetVersions.isLive })
      .from(datasetVersions)
      .where(eq(datasetVersions.checksum, checksum));
    if (same) return { status: "unchanged", id: same.id, version: same.version, checksum, isLive: same.isLive };

    const [clash] = await tx
      .select({ id: datasetVersions.id })
      .from(datasetVersions)
      .where(eq(datasetVersions.version, version));
    if (clash) {
      throw new DatasetError(
        `Dataset version ${version} is already imported with different content. ` +
          `Bump meta.version in data/${DATASET_FILES.climate} for any data change.`,
      );
    }

    const [{ id }] = await tx
      .insert(datasetVersions)
      .values({ ...rows.version, checksum })
      .returning({ id: datasetVersions.id });
    const withId = <T extends object>(list: T[]) => list.map((r) => ({ ...r, datasetVersionId: id }));

    // Parents before children, for the composite foreign keys.
    await tx.insert(hazards).values(withId(rows.hazards));
    await tx.insert(horizons).values(withId(rows.horizons));
    await tx.insert(locations).values(withId(rows.locations));
    await tx.insert(exposureValues).values(withId(rows.exposureValues));
    await tx.insert(severityValues).values(withId(rows.severityValues));
    await tx.insert(characteristics).values(withId(rows.characteristics));
    await tx.insert(characteristicOptions).values(withId(rows.characteristicOptions));
    await tx.insert(hazardCharacteristics).values(withId(rows.hazardCharacteristics));
    await tx.insert(buildingTypes).values(withId(rows.buildingTypes));
    await tx.insert(interventionRules).values(withId(rows.interventionRules));
    await tx.insert(riskBands).values(withId(rows.riskBands));

    return { status: "imported", id, version, checksum };
  });
}

const versionColumns = {
  id: datasetVersions.id,
  version: datasetVersions.version,
  checksum: datasetVersions.checksum,
  isLive: datasetVersions.isLive,
  importedAt: datasetVersions.importedAt,
  promotedAt: datasetVersions.promotedAt,
};

export type DatasetVersionInfo = {
  id: string;
  version: string;
  checksum: string;
  isLive: boolean;
  importedAt: Date;
  /** When it was last made live; kept after a later promotion. */
  promotedAt: Date | null;
};

export interface LoadedDataset extends DatasetVersionInfo {
  data: DatasetBundle;
}

/** Every imported version, oldest first. */
export function listDatasetVersions(db: DatasetDb): Promise<DatasetVersionInfo[]> {
  return db.select(versionColumns).from(datasetVersions).orderBy(asc(datasetVersions.importedAt));
}

/** The live version's id, version and checksum, without loading its data (one small query). */
export async function getLiveVersionInfo(db: DatasetDb): Promise<DatasetVersionInfo | null> {
  const [live] = await db.select(versionColumns).from(datasetVersions).where(eq(datasetVersions.isLive, true));
  return live ?? null;
}

/** A version by its version string, e.g. "0.2.0", without loading its data. */
export async function findDatasetVersion(db: DatasetDb, version: string): Promise<DatasetVersionInfo | null> {
  const [found] = await db.select(versionColumns).from(datasetVersions).where(eq(datasetVersions.version, version));
  return found ?? null;
}

/** Reads one version back into the engine's types. Null if there is no such version. */
export async function loadDatasetVersion(db: DatasetDb, id: string): Promise<LoadedDataset | null> {
  const [version] = await db.select().from(datasetVersions).where(eq(datasetVersions.id, id));
  if (!version) return null;

  // One query at a time: a transaction's single connection cannot run them in parallel.
  const rows: DatasetRows = {
    version,
    hazards: await db.select().from(hazards).where(eq(hazards.datasetVersionId, id)),
    horizons: await db.select().from(horizons).where(eq(horizons.datasetVersionId, id)),
    locations: await db.select().from(locations).where(eq(locations.datasetVersionId, id)),
    exposureValues: await db.select().from(exposureValues).where(eq(exposureValues.datasetVersionId, id)),
    severityValues: await db.select().from(severityValues).where(eq(severityValues.datasetVersionId, id)),
    characteristics: await db.select().from(characteristics).where(eq(characteristics.datasetVersionId, id)),
    characteristicOptions: await db.select().from(characteristicOptions).where(eq(characteristicOptions.datasetVersionId, id)),
    hazardCharacteristics: await db.select().from(hazardCharacteristics).where(eq(hazardCharacteristics.datasetVersionId, id)),
    buildingTypes: await db.select().from(buildingTypes).where(eq(buildingTypes.datasetVersionId, id)),
    interventionRules: await db.select().from(interventionRules).where(eq(interventionRules.datasetVersionId, id)),
    riskBands: await db.select().from(riskBands).where(eq(riskBands.datasetVersionId, id)),
  };

  const data = rowsToBundle(rows);
  const { checksum, isLive, importedAt, promotedAt } = version;
  return { id, version: version.version, checksum, isLive, importedAt, promotedAt, data };
}

/** The live version, which new saves and the reference-data API use. Null until one is promoted. */
export async function getLiveDataset(db: DatasetDb): Promise<LoadedDataset | null> {
  const [live] = await db.select({ id: datasetVersions.id }).from(datasetVersions).where(eq(datasetVersions.isLive, true));
  return live ? loadDatasetVersion(db, live.id) : null;
}

export type PromoteResult =
  | { status: "promoted"; id: string; version: string; previousVersion: string | null }
  | { status: "already-live"; id: string; version: string };

/**
 * Makes `version` the live dataset version and records the change in
 * dataset_promotions, in one transaction. The version is read back through
 * the validators first, so a version that cannot be loaded never goes live.
 */
export async function promoteDataset(db: DatasetDb, version: string, promotedBy: string): Promise<PromoteResult> {
  return db.transaction(async (tx) => {
    await lockDatasetVersions(tx);

    const [target] = await tx
      .select({ id: datasetVersions.id, isLive: datasetVersions.isLive })
      .from(datasetVersions)
      .where(eq(datasetVersions.version, version));
    if (!target) {
      throw new DatasetError(`No dataset version ${version}. Import it first with npm run db:import.`);
    }
    if (target.isLive) return { status: "already-live", id: target.id, version };

    await loadDatasetVersion(tx, target.id);

    const [previous] = await tx
      .select({ id: datasetVersions.id, version: datasetVersions.version })
      .from(datasetVersions)
      .where(eq(datasetVersions.isLive, true));

    // Clear first: the partial unique index allows only one live row at a time.
    await tx.update(datasetVersions).set({ isLive: false }).where(eq(datasetVersions.isLive, true));
    await tx
      .update(datasetVersions)
      .set({ isLive: true, promotedAt: sql`now()` })
      .where(eq(datasetVersions.id, target.id));
    await tx.insert(datasetPromotions).values({
      datasetVersionId: target.id,
      previousDatasetVersionId: previous?.id ?? null,
      promotedBy,
    });

    return { status: "promoted", id: target.id, version, previousVersion: previous?.version ?? null };
  });
}

export interface PromotionRecord {
  version: string;
  promotedBy: string;
  databaseRole: string;
  promotedAt: Date;
}

/** The most recent promotions, newest first. */
export function listDatasetPromotions(db: DatasetDb, limit = 10): Promise<PromotionRecord[]> {
  return db
    .select({
      version: datasetVersions.version,
      promotedBy: datasetPromotions.promotedBy,
      databaseRole: datasetPromotions.databaseRole,
      promotedAt: datasetPromotions.promotedAt,
    })
    .from(datasetPromotions)
    .innerJoin(datasetVersions, eq(datasetVersions.id, datasetPromotions.datasetVersionId))
    .orderBy(desc(datasetPromotions.promotedAt))
    .limit(limit);
}
