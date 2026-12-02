/**
 * Database schema (Drizzle ORM). Ticket 03, architecture §6.4.
 *
 * Server-only. Change it with expand/contract migrations (docs/database.md):
 * edit this file, run `npm run db:generate`, review the SQL in db/migrations,
 * commit both.
 *
 * Rules carried over from the MVP:
 * - NULL is the only missing value. Severity and exposure are nullable with no
 *   default; nothing stores 0 for "unknown" (D6).
 * - Enumerations come from the const tuples in lib/types.ts, so the database
 *   cannot accept a value the TypeScript types do not know.
 * - One hazard maps to one characteristic, and no characteristic to two
 *   hazards (D4), enforced here as well as by the import validators.
 * - Exactly zero or one dataset version is live (D13), and every promotion is
 *   recorded in dataset_promotions (ticket 04).
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  RISK_BAND_IDS,
  type Assessment,
  type BuildingCharacteristics,
  type HazardId,
  type ProjectInput,
  type ValidationSource,
} from "@/lib/types";
import type { assessAcrossHorizons } from "@/lib/risk-engine";
import type { compareInterventions } from "@/lib/recommendations";

// ---------------------------------------------------------------------------
// Enumerations (from lib/types.ts)
// ---------------------------------------------------------------------------

/** Dataset status. Only synthetic data exists; a validated status is a later expand migration. */
export const DATASET_STATUSES = ["synthetic-demonstration"] as const;

export const locationIdEnum = pgEnum("location_id", LOCATION_IDS);
export const buildingTypeEnum = pgEnum("building_type", BUILDING_TYPES);
export const hazardIdEnum = pgEnum("hazard_id", HAZARD_IDS);
export const horizonEnum = pgEnum("horizon", HORIZONS);
export const characteristicIdEnum = pgEnum("characteristic_id", CHARACTERISTIC_IDS);
export const riskBandEnum = pgEnum("risk_band", RISK_BAND_IDS);
export const datasetStatusEnum = pgEnum("dataset_status", DATASET_STATUSES);

const ordinalCheck = (name: string, column: string, nullable: boolean) =>
  check(
    name,
    nullable
      ? sql`${sql.raw(column)} is null or ${sql.raw(column)} between 1 and 5`
      : sql`${sql.raw(column)} between 1 and 5`,
  );

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Dataset versions (D13)
// ---------------------------------------------------------------------------

export const datasetVersions = pgTable(
  "dataset_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Version of climate-scenarios.json (meta.version), e.g. "0.1.0". */
    version: text("version").notNull(),
    vulnerabilityRulesVersion: text("vulnerability_rules_version").notNull(),
    interventionRulesVersion: text("intervention_rules_version").notNull(),
    status: datasetStatusEnum("status").notNull(),
    title: text("title").notNull(),
    disclaimer: text("disclaimer").notNull(),
    assumptions: jsonb("assumptions").$type<string[]>().notNull(),
    vulnerabilityAssumptions: jsonb("vulnerability_assumptions").$type<string[]>().notNull(),
    potentialValidationSources: jsonb("potential_validation_sources")
      .$type<ValidationSource[]>()
      .notNull(),
    /** Risk bands are still provisional (architecture §15). */
    bandsProvisional: boolean("bands_provisional").notNull().default(true),
    /** SHA-256 of the canonical imported data; re-importing unchanged data is a no-op (ticket 04). */
    checksum: text("checksum").notNull(),
    isLive: boolean("is_live").notNull().default(false),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
    promotedAt: timestamp("promoted_at", { withTimezone: true }),
  },
  (t) => [
    unique("dataset_versions_version_key").on(t.version),
    unique("dataset_versions_checksum_key").on(t.checksum),
    // At most one live version: a unique index over the constant `true` for live rows only.
    uniqueIndex("dataset_versions_one_live_idx").on(t.isLive).where(sql`${t.isLive}`),
    check("dataset_versions_checksum_format", sql`${t.checksum} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Audit log of `npm run db:promote` (ticket 04): one row per change of the
 * live version, never updated or deleted. RESTRICT keeps the versions it names.
 */
export const datasetPromotions = pgTable(
  "dataset_promotions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datasetVersionId: uuid("dataset_version_id")
      .notNull()
      .references(() => datasetVersions.id, { onDelete: "restrict" }),
    /** The version that was live before; NULL for the first promotion. */
    previousDatasetVersionId: uuid("previous_dataset_version_id").references(() => datasetVersions.id, {
      onDelete: "restrict",
    }),
    /** Who ran the promotion (PROMOTED_BY, or the operating-system user). */
    promotedBy: text("promoted_by").notNull(),
    /** The database role that ran it. */
    databaseRole: text("database_role").notNull().default(sql`current_user`),
    promotedAt: timestamp("promoted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("dataset_promotions_promoted_at_idx").on(t.promotedAt.desc()),
    check("dataset_promotions_promoted_by", sql`char_length(btrim(${t.promotedBy})) between 1 and 200`),
  ],
);

const datasetVersionId = () =>
  uuid("dataset_version_id")
    .notNull()
    .references(() => datasetVersions.id, { onDelete: "cascade" });

const sortOrder = () => smallint("sort_order").notNull();

// ---------------------------------------------------------------------------
// Climate data
// ---------------------------------------------------------------------------

export const hazards = pgTable(
  "hazards",
  {
    datasetVersionId: datasetVersionId(),
    hazard: hazardIdEnum("hazard").notNull(),
    label: text("label").notNull(),
    description: text("description").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.datasetVersionId, t.hazard] })],
);

export const horizons = pgTable(
  "horizons",
  {
    datasetVersionId: datasetVersionId(),
    horizon: horizonEnum("horizon").notNull(),
    label: text("label").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.datasetVersionId, t.horizon] })],
);

export const locations = pgTable(
  "locations",
  {
    datasetVersionId: datasetVersionId(),
    location: locationIdEnum("location").notNull(),
    name: text("name").notNull(),
    state: text("state").notNull(),
    /** Approximate town-centre point for the map (#19); added by ticket 04. */
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    provenance: text("provenance").notNull(),
    assumptions: jsonb("assumptions").$type<string[]>().notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.location] }),
    check("locations_latitude_range", sql`${t.latitude} is null or ${t.latitude} between -90 and 90`),
    check("locations_longitude_range", sql`${t.longitude} is null or ${t.longitude} between -180 and 180`),
    check("locations_coordinates_together", sql`(${t.latitude} is null) = (${t.longitude} is null)`),
  ],
);

/** Site exposure per location and hazard; constant across horizons. NULL = unavailable. */
export const exposureValues = pgTable(
  "exposure_values",
  {
    datasetVersionId: datasetVersionId(),
    location: locationIdEnum("location").notNull(),
    hazard: hazardIdEnum("hazard").notNull(),
    exposure: smallint("exposure"),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.location, t.hazard] }),
    foreignKey({
      name: "exposure_values_location_fk",
      columns: [t.datasetVersionId, t.location],
      foreignColumns: [locations.datasetVersionId, locations.location],
    }).onDelete("cascade"),
    foreignKey({
      name: "exposure_values_hazard_fk",
      columns: [t.datasetVersionId, t.hazard],
      foreignColumns: [hazards.datasetVersionId, hazards.hazard],
    }).onDelete("cascade"),
    ordinalCheck("exposure_values_exposure_ordinal", "exposure", true),
  ],
);

/** Hazard severity per location, hazard and horizon. NULL = unavailable. */
export const severityValues = pgTable(
  "severity_values",
  {
    datasetVersionId: datasetVersionId(),
    location: locationIdEnum("location").notNull(),
    hazard: hazardIdEnum("hazard").notNull(),
    horizon: horizonEnum("horizon").notNull(),
    severity: smallint("severity"),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.location, t.hazard, t.horizon] }),
    foreignKey({
      name: "severity_values_location_fk",
      columns: [t.datasetVersionId, t.location],
      foreignColumns: [locations.datasetVersionId, locations.location],
    }).onDelete("cascade"),
    foreignKey({
      name: "severity_values_hazard_fk",
      columns: [t.datasetVersionId, t.hazard],
      foreignColumns: [hazards.datasetVersionId, hazards.hazard],
    }).onDelete("cascade"),
    foreignKey({
      name: "severity_values_horizon_fk",
      columns: [t.datasetVersionId, t.horizon],
      foreignColumns: [horizons.datasetVersionId, horizons.horizon],
    }).onDelete("cascade"),
    ordinalCheck("severity_values_severity_ordinal", "severity", true),
  ],
);

// ---------------------------------------------------------------------------
// Vulnerability rules
// ---------------------------------------------------------------------------

export const characteristics = pgTable(
  "characteristics",
  {
    datasetVersionId: datasetVersionId(),
    characteristic: characteristicIdEnum("characteristic").notNull(),
    label: text("label").notNull(),
    help: text("help").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.datasetVersionId, t.characteristic] })],
);

/** Options for a characteristic, ordered most to least vulnerable. */
export const characteristicOptions = pgTable(
  "characteristic_options",
  {
    datasetVersionId: datasetVersionId(),
    characteristic: characteristicIdEnum("characteristic").notNull(),
    optionId: text("option_id").notNull(),
    label: text("label").notNull(),
    vulnerability: smallint("vulnerability").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.characteristic, t.optionId] }),
    foreignKey({
      name: "characteristic_options_characteristic_fk",
      columns: [t.datasetVersionId, t.characteristic],
      foreignColumns: [characteristics.datasetVersionId, characteristics.characteristic],
    }).onDelete("cascade"),
    ordinalCheck("characteristic_options_vulnerability_ordinal", "vulnerability", false),
  ],
);

/** One hazard -> one characteristic, and no characteristic used by two hazards (D4). */
export const hazardCharacteristics = pgTable(
  "hazard_characteristics",
  {
    datasetVersionId: datasetVersionId(),
    hazard: hazardIdEnum("hazard").notNull(),
    characteristic: characteristicIdEnum("characteristic").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.hazard] }),
    unique("hazard_characteristics_one_hazard_per_characteristic").on(
      t.datasetVersionId,
      t.characteristic,
    ),
    // Target for intervention_rules so a rule can only target its hazard's mapped characteristic.
    unique("hazard_characteristics_pair_key").on(t.datasetVersionId, t.hazard, t.characteristic),
    foreignKey({
      name: "hazard_characteristics_hazard_fk",
      columns: [t.datasetVersionId, t.hazard],
      foreignColumns: [hazards.datasetVersionId, hazards.hazard],
    }).onDelete("cascade"),
    foreignKey({
      name: "hazard_characteristics_characteristic_fk",
      columns: [t.datasetVersionId, t.characteristic],
      foreignColumns: [characteristics.datasetVersionId, characteristics.characteristic],
    }).onDelete("cascade"),
  ],
);

export const buildingTypes = pgTable(
  "building_types",
  {
    datasetVersionId: datasetVersionId(),
    buildingType: buildingTypeEnum("building_type").notNull(),
    label: text("label").notNull(),
    /** Added to vulnerability for every hazard, then clamped to 1-5 (D5). */
    criticalityAdjustment: smallint("criticality_adjustment").notNull(),
    rationale: text("rationale").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.buildingType] }),
    check("building_types_criticality_adjustment", sql`${t.criticalityAdjustment} in (0, 1)`),
  ],
);

// ---------------------------------------------------------------------------
// Intervention rules (D8)
// ---------------------------------------------------------------------------

export const interventionRules = pgTable(
  "intervention_rules",
  {
    datasetVersionId: datasetVersionId(),
    ruleId: text("rule_id").notNull(),
    hazard: hazardIdEnum("hazard").notNull(),
    characteristic: characteristicIdEnum("characteristic").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    rationale: text("rationale").notNull(),
    /** Explicit lookup: current option id -> assumed option id. Validated at import (ticket 04). */
    upgrade: jsonb("upgrade").$type<Record<string, string>>().notNull(),
    assumption: text("assumption").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.ruleId] }),
    unique("intervention_rules_one_per_hazard").on(t.datasetVersionId, t.hazard),
    foreignKey({
      name: "intervention_rules_mapped_characteristic_fk",
      columns: [t.datasetVersionId, t.hazard, t.characteristic],
      foreignColumns: [
        hazardCharacteristics.datasetVersionId,
        hazardCharacteristics.hazard,
        hazardCharacteristics.characteristic,
      ],
    }).onDelete("cascade"),
  ],
);

// ---------------------------------------------------------------------------
// Risk bands (moved into data, still provisional)
// ---------------------------------------------------------------------------

export const riskBands = pgTable(
  "risk_bands",
  {
    datasetVersionId: datasetVersionId(),
    band: riskBandEnum("band").notNull(),
    label: text("label").notNull(),
    minScore: smallint("min_score").notNull(),
    maxScore: smallint("max_score").notNull(),
    sortOrder: sortOrder(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetVersionId, t.band] }),
    check(
      "risk_bands_score_range",
      sql`${t.minScore} between 0 and 100 and ${t.maxScore} between 0 and 100 and ${t.minScore} <= ${t.maxScore}`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Projects and assessments (D12, D14)
// ---------------------------------------------------------------------------

export const projects = pgTable(
  "projects",
  {
    /** Random UUID: unguessable, never sequential (D14). */
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    location: locationIdEnum("location").notNull(),
    buildingType: buildingTypeEnum("building_type").notNull(),
    designLifespan: smallint("design_lifespan").notNull(),
    horizon: horizonEnum("horizon").notNull(),
    /** Option ids per characteristic; checked against the live dataset by the shared schema (ticket 05). */
    characteristics: jsonb("characteristics").$type<BuildingCharacteristics>().notNull(),
    /** Hazards whose intervention is applied. */
    appliedHazards: hazardIdEnum("applied_hazards").array().notNull().default(sql`'{}'`),
    /** Neon Auth user id once accounts ship (#15); NULL for anonymous saves. */
    ownerId: text("owner_id"),
    /** Hash of the secret edit token for anonymous saves (D14); never the token itself. */
    editTokenHash: text("edit_token_hash"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("projects_name_length", sql`char_length(${t.name}) between 1 and 100 and ${t.name} = btrim(${t.name})`),
    check("projects_design_lifespan", sql`${t.designLifespan} in (25, 50, 75)`),
    check("projects_characteristics_object", sql`jsonb_typeof(${t.characteristics}) = 'object'`),
    index("projects_owner_id_idx").on(t.ownerId).where(sql`${t.ownerId} is not null`),
  ],
);

/** Everything the screens show for a saved project, so it never needs recalculating. */
export interface ResultSnapshot {
  assessment: Assessment;
  scenarioSweep: ReturnType<typeof assessAcrossHorizons>;
  interventionComparison: ReturnType<typeof compareInterventions>;
}

export interface InputSnapshot {
  input: ProjectInput;
  appliedHazards: HazardId[];
}

/** One row per save: the input and the result the server calculated with one dataset version. */
export const assessments = pgTable(
  "assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** RESTRICT: a dataset version used by a saved result can never be deleted. */
    datasetVersionId: uuid("dataset_version_id")
      .notNull()
      .references(() => datasetVersions.id, { onDelete: "restrict" }),
    inputSnapshot: jsonb("input_snapshot").$type<InputSnapshot>().notNull(),
    resultSnapshot: jsonb("result_snapshot").$type<ResultSnapshot>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("assessments_project_created_idx").on(t.projectId, t.createdAt.desc())],
);
