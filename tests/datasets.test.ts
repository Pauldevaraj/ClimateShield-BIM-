// Dataset import pipeline without a database (ticket 04): validation,
// bundle <-> rows round trip and checksum. tests/db/datasets.db.test.ts runs
// the same flow against Postgres.
import { describe, expect, it } from "vitest";
import {
  climateDataset,
  DataValidationError,
  interventionRules,
  parseClimateDataset,
  vulnerabilityRules,
} from "@/lib/data";
import { assessHazard } from "@/lib/risk-engine";
import {
  bundleToRows,
  datasetChecksum,
  importDataset,
  prepareDataset,
  rowsToBundle,
  type DatasetDb,
  type RawDatasetFiles,
} from "@/lib/server/datasets";
import { DEMO_PROJECT } from "@/lib/demo-project";

function files(): RawDatasetFiles & {
  climate: typeof climateDataset;
  vulnerability: typeof vulnerabilityRules;
  interventions: typeof interventionRules;
} {
  return structuredClone({
    climate: climateDataset,
    vulnerability: vulnerabilityRules,
    interventions: interventionRules,
  });
}

/** A database that fails the test if anything touches it. */
const untouchableDb = new Proxy(
  {},
  {
    get(_, prop) {
      throw new Error(`database was used (${String(prop)})`);
    },
  },
) as DatasetDb;

describe("prepareDataset", () => {
  it("reads back exactly what lib/data.ts loads", () => {
    const { bundle, rows } = prepareDataset(files());
    const expected = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };
    expect(bundle).toEqual(expected);
    expect(rowsToBundle(rows)).toEqual(expected);
  });

  it("stores every location, hazard and horizon combination", () => {
    const { rows } = prepareDataset(files());
    expect(rows.locations).toHaveLength(5);
    expect(rows.exposureValues).toHaveLength(5 * 5);
    expect(rows.severityValues).toHaveLength(5 * 5 * 4);
    expect(rows.riskBands.map((b) => b.band)).toEqual(["low", "moderate", "high", "very-high"]);
    expect(rows.version).toMatchObject({ status: "synthetic-demonstration", bandsProvisional: true });
    expect(rows.version.potentialValidationSources.map((s) => s.name)).toEqual([
      "MetMalaysia",
      "JPS/DID",
      "NAHRIM",
      "JKR",
    ]);
  });

  it("reads a null severity back as null, not 0, and the engine reports it unavailable", () => {
    const raw = files();
    raw.climate.locations[0].severity["2050"].flooding = null;
    raw.climate.locations[0].exposure.humidity = null;
    const { rows } = prepareDataset(raw);

    const stored = rows.severityValues.find(
      (r) => r.location === raw.climate.locations[0].id && r.horizon === "2050" && r.hazard === "flooding",
    );
    expect(stored?.severity).toBeNull();

    const back = rowsToBundle(rows).climate;
    expect(back.locations[0].severity["2050"].flooding).toBeNull();
    expect(back.locations[0].exposure.humidity).toBeNull();

    const input = { ...DEMO_PROJECT, location: back.locations[0].id, horizon: "2050" as const };
    expect(assessHazard("flooding", input, back, vulnerabilityRules)).toEqual({
      status: "unavailable",
      hazard: "flooding",
      missing: ["severity"],
    });
  });

  it("rejects a hazard mapped to a characteristic another hazard uses (D4)", () => {
    const raw = files();
    raw.vulnerability.hazardCharacteristic["extreme-rainfall"] = "floorElevation";
    expect(() => prepareDataset(raw)).toThrow(/vulnerability-rules\.json: .*not used by another hazard/);
  });

  it("rejects a dataset whose status is not synthetic-demonstration", () => {
    const raw = files();
    (raw.climate.meta as { status: string }).status = "validated";
    expect(() => prepareDataset(raw)).toThrow(/climate-scenarios\.json: .*meta\.status/);
  });

  it("rejects a field the database would not store", () => {
    const raw = files();
    (raw.climate.locations[1] as unknown as Record<string, unknown>).population = 100;
    expect(() => prepareDataset(raw)).toThrow(/climate-scenarios\.json: locations\[1\]\.population is not stored/);
  });
});

describe("importDataset", () => {
  it("rejects invalid data before touching the database", async () => {
    const raw = files();
    raw.vulnerability.hazardCharacteristic.humidity = "drainageAdequacy";
    await expect(importDataset(untouchableDb, raw)).rejects.toBeInstanceOf(DataValidationError);
  });
});

describe("datasetChecksum", () => {
  it("is a SHA-256 hex digest that ignores object key order", () => {
    const { rows } = prepareDataset(files());
    const reordered = Object.fromEntries(Object.entries(rows).reverse()) as typeof rows;
    expect(datasetChecksum(rows)).toMatch(/^[0-9a-f]{64}$/);
    expect(datasetChecksum(reordered)).toBe(datasetChecksum(rows));
  });

  it("changes when any stored value changes", () => {
    const raw = files();
    const before = prepareDataset(raw).checksum;
    raw.climate.locations[2].severity["2075"].humidity = 1;
    expect(prepareDataset(raw).checksum).not.toBe(before);
  });

  it("distinguishes null from a value", () => {
    const raw = files();
    const rows = bundleToRows(prepareDataset(raw).bundle);
    const withNull = structuredClone(rows);
    withNull.exposureValues[0].exposure = null;
    expect(datasetChecksum(withNull)).not.toBe(datasetChecksum(rows));
  });
});

describe("climate dataset validation (coordinates and bands)", () => {
  const clone = () => structuredClone(climateDataset);

  it("requires every location to have approximate town-centre coordinates", () => {
    const ds = clone();
    (ds.locations[0].coordinates as { precision: string }).precision = "site";
    expect(() => parseClimateDataset(ds)).toThrow(/locations\[0\]\.coordinates\.precision/);
    const ds2 = clone();
    ds2.locations[3].coordinates.latitude = 95;
    expect(() => parseClimateDataset(ds2)).toThrow(/locations\[3\]\.coordinates\.latitude/);
  });

  it("keeps the risk bands provisional", () => {
    const ds = clone();
    (ds.riskBands as { provisional: boolean }).provisional = false;
    expect(() => parseClimateDataset(ds)).toThrow(/riskBands\.provisional/);
  });

  it("requires the bands to cover 0–100 with no gap or overlap", () => {
    const gap = clone();
    gap.riskBands.bands[1].min = 22;
    expect(() => parseClimateDataset(gap)).toThrow(/riskBands\.bands\[1\]\.min/);
    const short = clone();
    short.riskBands.bands[3].max = 99;
    expect(() => parseClimateDataset(short)).toThrow(/end at 100/);
  });

  it("rejects a duplicate location", () => {
    const ds = clone();
    ds.locations[1] = structuredClone(ds.locations[0]);
    expect(() => parseClimateDataset(ds)).toThrow(/locations\[1\]\.id/);
  });
});
