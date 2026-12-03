// Schema checks that need no database: they read the Drizzle schema and the generated SQL.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildingTypeEnum,
  characteristicIdEnum,
  hazardIdEnum,
  horizonEnum,
  locationIdEnum,
  riskBandEnum,
} from "@/lib/server/schema";
import { climateDataset } from "@/lib/data";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  RISK_BAND_IDS,
} from "@/lib/types";

const migrationSql = readdirSync("db/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(`db/migrations/${f}`, "utf8"))
  .join("\n");

describe("database enums match lib/types.ts", () => {
  it.each([
    ["location_id", locationIdEnum.enumValues, LOCATION_IDS],
    ["building_type", buildingTypeEnum.enumValues, BUILDING_TYPES],
    ["hazard_id", hazardIdEnum.enumValues, HAZARD_IDS],
    ["horizon", horizonEnum.enumValues, HORIZONS],
    ["characteristic_id", characteristicIdEnum.enumValues, CHARACTERISTIC_IDS],
    ["risk_band", riskBandEnum.enumValues, RISK_BAND_IDS],
  ])("%s", (name, schemaValues, typeValues) => {
    expect([...schemaValues]).toEqual([...typeValues]);
    const created = new RegExp(`CREATE TYPE "public"\\."${name}" AS ENUM\\(([^)]*)\\)`).exec(migrationSql);
    expect(created, `migration creates enum ${name}`).not.toBeNull();
    const values = created![1].split(",").map((v) => v.trim().replace(/^'|'$/g, ""));
    expect(values).toEqual([...typeValues]);
  });
});

describe("missing data is NULL, never 0 (D6)", () => {
  it.each([
    ["severity_values", "severity"],
    ["exposure_values", "exposure"],
  ])("%s.%s is nullable with no default", (table, column) => {
    const body = new RegExp(`CREATE TABLE "${table}" \\(([\\s\\S]*?)\\n\\);`).exec(migrationSql)?.[1];
    expect(body, `table ${table}`).toBeDefined();
    const line = body!.split("\n").find((l) => l.trim().startsWith(`"${column}"`));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/NOT NULL/i);
    expect(line).not.toMatch(/DEFAULT/i);
    expect(body).toContain(`CHECK (${column} is null or ${column} between 1 and 5)`);
  });
});

describe("dataset versions", () => {
  it("the dataset defines a band for every risk_band value, in order", () => {
    expect(climateDataset.riskBands.bands.map((b) => b.band)).toEqual([...RISK_BAND_IDS]);
  });


  it("allow at most one live version", () => {
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "dataset_versions_one_live_idx" ON "dataset_versions" USING btree ("is_live") WHERE "dataset_versions"."is_live"',
    );
  });
});

describe("expand/contract", () => {
  it("migrations never drop or rename (a contract step needs its own reviewed migration)", () => {
    // The first migration is expand-only. When a contract migration is needed, list it here
    // with the release it follows, so the rule is broken on purpose and in review.
    const allowedContract: string[] = [];
    const files = readdirSync("db/migrations").filter((f) => f.endsWith(".sql"));
    for (const f of files) {
      if (allowedContract.includes(f)) continue;
      const text = readFileSync(`db/migrations/${f}`, "utf8");
      expect(text, f).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE|INDEX|CONSTRAINT)\b|\bRENAME\b|\bALTER COLUMN\b[^;]*\bTYPE\b|\bSET NOT NULL\b/i);
    }
  });
});
