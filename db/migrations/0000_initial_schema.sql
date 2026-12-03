CREATE TYPE "public"."building_type" AS ENUM('government-office', 'school', 'healthcare-facility');--> statement-breakpoint
CREATE TYPE "public"."characteristic_id" AS ENUM('floorElevation', 'drainageAdequacy', 'roofWindResistance', 'thermalEnvelope', 'moistureResistance');--> statement-breakpoint
CREATE TYPE "public"."dataset_status" AS ENUM('synthetic-demonstration');--> statement-breakpoint
CREATE TYPE "public"."hazard_id" AS ENUM('extreme-rainfall', 'flooding', 'extreme-heat', 'humidity', 'strong-winds');--> statement-breakpoint
CREATE TYPE "public"."horizon" AS ENUM('2026', '2030', '2050', '2075');--> statement-breakpoint
CREATE TYPE "public"."location_id" AS ENUM('shah-alam', 'putrajaya', 'kota-bharu', 'johor-bahru', 'george-town');--> statement-breakpoint
CREATE TYPE "public"."risk_band" AS ENUM('low', 'moderate', 'high', 'very-high');--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"dataset_version_id" uuid NOT NULL,
	"input_snapshot" jsonb NOT NULL,
	"result_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "building_types" (
	"dataset_version_id" uuid NOT NULL,
	"building_type" "building_type" NOT NULL,
	"label" text NOT NULL,
	"criticality_adjustment" smallint NOT NULL,
	"rationale" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "building_types_dataset_version_id_building_type_pk" PRIMARY KEY("dataset_version_id","building_type"),
	CONSTRAINT "building_types_criticality_adjustment" CHECK ("building_types"."criticality_adjustment" in (0, 1))
);
--> statement-breakpoint
CREATE TABLE "characteristic_options" (
	"dataset_version_id" uuid NOT NULL,
	"characteristic" characteristic_id NOT NULL,
	"option_id" text NOT NULL,
	"label" text NOT NULL,
	"vulnerability" smallint NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "characteristic_options_dataset_version_id_characteristic_option_id_pk" PRIMARY KEY("dataset_version_id","characteristic","option_id"),
	CONSTRAINT "characteristic_options_vulnerability_ordinal" CHECK (vulnerability between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "characteristics" (
	"dataset_version_id" uuid NOT NULL,
	"characteristic" characteristic_id NOT NULL,
	"label" text NOT NULL,
	"help" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "characteristics_dataset_version_id_characteristic_pk" PRIMARY KEY("dataset_version_id","characteristic")
);
--> statement-breakpoint
CREATE TABLE "dataset_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" text NOT NULL,
	"vulnerability_rules_version" text NOT NULL,
	"intervention_rules_version" text NOT NULL,
	"status" "dataset_status" NOT NULL,
	"title" text NOT NULL,
	"disclaimer" text NOT NULL,
	"assumptions" jsonb NOT NULL,
	"vulnerability_assumptions" jsonb NOT NULL,
	"potential_validation_sources" jsonb NOT NULL,
	"bands_provisional" boolean DEFAULT true NOT NULL,
	"checksum" text NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"promoted_at" timestamp with time zone,
	CONSTRAINT "dataset_versions_version_key" UNIQUE("version"),
	CONSTRAINT "dataset_versions_checksum_key" UNIQUE("checksum"),
	CONSTRAINT "dataset_versions_checksum_format" CHECK ("dataset_versions"."checksum" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "exposure_values" (
	"dataset_version_id" uuid NOT NULL,
	"location" "location_id" NOT NULL,
	"hazard" "hazard_id" NOT NULL,
	"exposure" smallint,
	CONSTRAINT "exposure_values_dataset_version_id_location_hazard_pk" PRIMARY KEY("dataset_version_id","location","hazard"),
	CONSTRAINT "exposure_values_exposure_ordinal" CHECK (exposure is null or exposure between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "hazard_characteristics" (
	"dataset_version_id" uuid NOT NULL,
	"hazard" "hazard_id" NOT NULL,
	"characteristic" characteristic_id NOT NULL,
	CONSTRAINT "hazard_characteristics_dataset_version_id_hazard_pk" PRIMARY KEY("dataset_version_id","hazard"),
	CONSTRAINT "hazard_characteristics_one_hazard_per_characteristic" UNIQUE("dataset_version_id","characteristic"),
	CONSTRAINT "hazard_characteristics_pair_key" UNIQUE("dataset_version_id","hazard","characteristic")
);
--> statement-breakpoint
CREATE TABLE "hazards" (
	"dataset_version_id" uuid NOT NULL,
	"hazard" "hazard_id" NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "hazards_dataset_version_id_hazard_pk" PRIMARY KEY("dataset_version_id","hazard")
);
--> statement-breakpoint
CREATE TABLE "horizons" (
	"dataset_version_id" uuid NOT NULL,
	"horizon" "horizon" NOT NULL,
	"label" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "horizons_dataset_version_id_horizon_pk" PRIMARY KEY("dataset_version_id","horizon")
);
--> statement-breakpoint
CREATE TABLE "intervention_rules" (
	"dataset_version_id" uuid NOT NULL,
	"rule_id" text NOT NULL,
	"hazard" "hazard_id" NOT NULL,
	"characteristic" characteristic_id NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"rationale" text NOT NULL,
	"upgrade" jsonb NOT NULL,
	"assumption" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "intervention_rules_dataset_version_id_rule_id_pk" PRIMARY KEY("dataset_version_id","rule_id"),
	CONSTRAINT "intervention_rules_one_per_hazard" UNIQUE("dataset_version_id","hazard")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"dataset_version_id" uuid NOT NULL,
	"location" "location_id" NOT NULL,
	"name" text NOT NULL,
	"state" text NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"provenance" text NOT NULL,
	"assumptions" jsonb NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "locations_dataset_version_id_location_pk" PRIMARY KEY("dataset_version_id","location"),
	CONSTRAINT "locations_latitude_range" CHECK ("locations"."latitude" is null or "locations"."latitude" between -90 and 90),
	CONSTRAINT "locations_longitude_range" CHECK ("locations"."longitude" is null or "locations"."longitude" between -180 and 180),
	CONSTRAINT "locations_coordinates_together" CHECK (("locations"."latitude" is null) = ("locations"."longitude" is null))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"location" "location_id" NOT NULL,
	"building_type" "building_type" NOT NULL,
	"design_lifespan" smallint NOT NULL,
	"horizon" "horizon" NOT NULL,
	"characteristics" jsonb NOT NULL,
	"applied_hazards" "hazard_id"[] DEFAULT '{}' NOT NULL,
	"owner_id" text,
	"edit_token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_name_length" CHECK (char_length("projects"."name") between 1 and 100 and "projects"."name" = btrim("projects"."name")),
	CONSTRAINT "projects_design_lifespan" CHECK ("projects"."design_lifespan" in (25, 50, 75)),
	CONSTRAINT "projects_characteristics_object" CHECK (jsonb_typeof("projects"."characteristics") = 'object')
);
--> statement-breakpoint
CREATE TABLE "risk_bands" (
	"dataset_version_id" uuid NOT NULL,
	"band" "risk_band" NOT NULL,
	"label" text NOT NULL,
	"min_score" smallint NOT NULL,
	"max_score" smallint NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "risk_bands_dataset_version_id_band_pk" PRIMARY KEY("dataset_version_id","band"),
	CONSTRAINT "risk_bands_score_range" CHECK ("risk_bands"."min_score" between 0 and 100 and "risk_bands"."max_score" between 0 and 100 and "risk_bands"."min_score" <= "risk_bands"."max_score")
);
--> statement-breakpoint
CREATE TABLE "severity_values" (
	"dataset_version_id" uuid NOT NULL,
	"location" "location_id" NOT NULL,
	"hazard" "hazard_id" NOT NULL,
	"horizon" "horizon" NOT NULL,
	"severity" smallint,
	CONSTRAINT "severity_values_dataset_version_id_location_hazard_horizon_pk" PRIMARY KEY("dataset_version_id","location","hazard","horizon"),
	CONSTRAINT "severity_values_severity_ordinal" CHECK (severity is null or severity between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "building_types" ADD CONSTRAINT "building_types_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characteristic_options" ADD CONSTRAINT "characteristic_options_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characteristic_options" ADD CONSTRAINT "characteristic_options_characteristic_fk" FOREIGN KEY ("dataset_version_id","characteristic") REFERENCES "public"."characteristics"("dataset_version_id","characteristic") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characteristics" ADD CONSTRAINT "characteristics_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exposure_values" ADD CONSTRAINT "exposure_values_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exposure_values" ADD CONSTRAINT "exposure_values_location_fk" FOREIGN KEY ("dataset_version_id","location") REFERENCES "public"."locations"("dataset_version_id","location") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exposure_values" ADD CONSTRAINT "exposure_values_hazard_fk" FOREIGN KEY ("dataset_version_id","hazard") REFERENCES "public"."hazards"("dataset_version_id","hazard") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazard_characteristics" ADD CONSTRAINT "hazard_characteristics_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazard_characteristics" ADD CONSTRAINT "hazard_characteristics_hazard_fk" FOREIGN KEY ("dataset_version_id","hazard") REFERENCES "public"."hazards"("dataset_version_id","hazard") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazard_characteristics" ADD CONSTRAINT "hazard_characteristics_characteristic_fk" FOREIGN KEY ("dataset_version_id","characteristic") REFERENCES "public"."characteristics"("dataset_version_id","characteristic") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazards" ADD CONSTRAINT "hazards_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horizons" ADD CONSTRAINT "horizons_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervention_rules" ADD CONSTRAINT "intervention_rules_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervention_rules" ADD CONSTRAINT "intervention_rules_mapped_characteristic_fk" FOREIGN KEY ("dataset_version_id","hazard","characteristic") REFERENCES "public"."hazard_characteristics"("dataset_version_id","hazard","characteristic") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_bands" ADD CONSTRAINT "risk_bands_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "severity_values" ADD CONSTRAINT "severity_values_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "severity_values" ADD CONSTRAINT "severity_values_location_fk" FOREIGN KEY ("dataset_version_id","location") REFERENCES "public"."locations"("dataset_version_id","location") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "severity_values" ADD CONSTRAINT "severity_values_hazard_fk" FOREIGN KEY ("dataset_version_id","hazard") REFERENCES "public"."hazards"("dataset_version_id","hazard") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "severity_values" ADD CONSTRAINT "severity_values_horizon_fk" FOREIGN KEY ("dataset_version_id","horizon") REFERENCES "public"."horizons"("dataset_version_id","horizon") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessments_project_created_idx" ON "assessments" USING btree ("project_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "dataset_versions_one_live_idx" ON "dataset_versions" USING btree ("is_live") WHERE "dataset_versions"."is_live";--> statement-breakpoint
CREATE INDEX "projects_owner_id_idx" ON "projects" USING btree ("owner_id") WHERE "projects"."owner_id" is not null;