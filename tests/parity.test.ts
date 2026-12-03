// Parity tests (ticket 06): the server and the browser give the same answers.
//
// The server stores a dataset as rows (bundleToRows), reads it back
// (rowsToBundle) and sends it as JSON from GET /api/v1/reference-data; the
// browser parses that JSON (parseReferenceData) and runs the engine. These
// tests run the engine on both sides for every location × building type ×
// horizon in the synthetic dataset, at every characteristic category, and
// require identical results. The snapshot stored on save is held to the same
// engine for the whole matrix below, and tests/api/api.db.test.ts saves and
// reopens projects through the real routes and database.
import { describe, expect, it } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { compareInterventions } from "@/lib/recommendations";
import { calculateSnapshot } from "@/lib/snapshot";
import { BUNDLED_REFERENCE_DATA, parseReferenceData, type ReferenceData } from "@/lib/reference-data";
import { assessAcrossHorizons, assessProject } from "@/lib/risk-engine";
import { ReferenceDataResponse } from "@/lib/server/api-contract";
import { bundleToRows, datasetChecksum, parseDatasetBundle, rowsToBundle } from "@/lib/server/datasets";
import {
  BUILDING_TYPES,
  CHARACTERISTIC_IDS,
  HAZARD_IDS,
  HORIZONS,
  LOCATION_IDS,
  type BuildingCharacteristics,
  type ProjectInput,
} from "@/lib/types";

/** What the browser receives after a round trip through the database and the API. */
function viaServer(files: { climate: unknown; vulnerability: unknown; interventions: unknown }): ReferenceData {
  const rows = bundleToRows(parseDatasetBundle(structuredClone(files)));
  const stored = rowsToBundle(structuredClone(rows));
  const body = {
    version: stored.climate.meta.version,
    checksum: datasetChecksum(rows),
    climate: stored.climate,
    vulnerability: stored.vulnerability,
    interventions: stored.interventions,
  };
  const wire = JSON.parse(JSON.stringify({ data: body })).data;
  // The API's own contract holds for what it sends.
  expect(ReferenceDataResponse.safeParse(wire).success).toBe(true);
  return parseReferenceData(wire);
}

const OPTION_COUNT = vulnerabilityRules.characteristics[0].options.length;

/** Every characteristic at its n-th documented category (0 = most vulnerable). */
function characteristicsAt(level: number): BuildingCharacteristics {
  return Object.fromEntries(
    CHARACTERISTIC_IDS.map((id) => {
      const def = vulnerabilityRules.characteristics.find((c) => c.id === id)!;
      return [id, def.options[level].id];
    }),
  ) as BuildingCharacteristics;
}

function* allInputs(): Generator<ProjectInput> {
  for (const location of LOCATION_IDS)
    for (const buildingType of BUILDING_TYPES)
      for (const horizon of HORIZONS)
        for (let level = 0; level < OPTION_COUNT; level++)
          yield {
            projectName: "Parity",
            location,
            buildingType,
            designLifespan: 50,
            horizon,
            characteristics: characteristicsAt(level),
          };
}

function engine(data: ReferenceData, input: ProjectInput) {
  return {
    assessment: assessProject(input, data.climate, data.vulnerability),
    horizons: assessAcrossHorizons(input, data.climate, data.vulnerability),
    interventions: compareInterventions(input, HAZARD_IDS, data.climate, data.vulnerability, data.interventions),
  };
}

const FILES = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };

describe("server and browser parity", () => {
  const server = viaServer(FILES);

  it("the dataset survives the database and API round trip unchanged", () => {
    expect(server.climate).toEqual(BUNDLED_REFERENCE_DATA.climate);
    expect(server.vulnerability).toEqual(BUNDLED_REFERENCE_DATA.vulnerability);
    expect(server.interventions).toEqual(BUNDLED_REFERENCE_DATA.interventions);
  });

  it(`gives identical results for all ${LOCATION_IDS.length} locations × ${BUILDING_TYPES.length} building types × ${HORIZONS.length} horizons × ${OPTION_COUNT} categories`, () => {
    let compared = 0;
    for (const input of allInputs()) {
      expect(engine(server, input), JSON.stringify(input)).toEqual(engine(BUNDLED_REFERENCE_DATA, input));
      compared++;
    }
    expect(compared).toBe(LOCATION_IDS.length * BUILDING_TYPES.length * HORIZONS.length * OPTION_COUNT);
  });
});

describe("the snapshot stored on save", () => {
  const server = viaServer(FILES);
  /** What the database stores (jsonb) and the API sends back. */
  const stored = (value: unknown) => JSON.parse(JSON.stringify(value));

  it(`equals assessProject, assessAcrossHorizons and compareInterventions in the browser, for every input, with and without interventions applied`, () => {
    let compared = 0;
    for (const input of allInputs()) {
      for (const applied of [[], HAZARD_IDS]) {
        const snapshot = stored(calculateSnapshot(input, [...applied], server));
        const browser = BUNDLED_REFERENCE_DATA;
        const label = JSON.stringify({ input, applied });
        expect(snapshot.assessment, label).toEqual(stored(assessProject(input, browser.climate, browser.vulnerability)));
        expect(snapshot.scenarioSweep, label).toEqual(stored(assessAcrossHorizons(input, browser.climate, browser.vulnerability)));
        expect(snapshot.interventionComparison, label).toEqual(
          stored(compareInterventions(input, [...applied], browser.climate, browser.vulnerability, browser.interventions)),
        );
        compared++;
      }
    }
    expect(compared).toBe(2 * LOCATION_IDS.length * BUILDING_TYPES.length * HORIZONS.length * OPTION_COUNT);
  });
});

describe("missing data through the server", () => {
  const files = structuredClone(FILES);
  files.climate.locations.find((l) => l.id === "shah-alam")!.severity["2050"].flooding = null;
  const server = viaServer(files);
  const input: ProjectInput = {
    projectName: "Missing",
    location: "shah-alam",
    buildingType: "school",
    designLifespan: 50,
    horizon: "2050",
    characteristics: characteristicsAt(2),
  };

  it("a null severity gives unavailable, never a score of 0", () => {
    const flooding = assessProject(input, server.climate, server.vulnerability).hazards.find(
      (h) => h.hazard === "flooding",
    )!;
    expect(flooding).toEqual({ status: "unavailable", hazard: "flooding", missing: ["severity"] });
    expect(flooding).not.toHaveProperty("score");
  });

  it("the overall priority is the highest available score, marked partial", () => {
    const { hazards, overall } = assessProject(input, server.climate, server.vulnerability);
    const scores = hazards.flatMap((h) => (h.status === "available" ? [h.score] : []));
    expect(overall).toMatchObject({ status: "available", score: Math.max(...scores), partial: true });
  });

  it("other horizons for the same location still score", () => {
    const other = assessProject({ ...input, horizon: "2030" }, server.climate, server.vulnerability);
    expect(other.hazards.every((h) => h.status === "available")).toBe(true);
  });
});
