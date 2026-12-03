// Dataset import, promotion and read-back against a real, migrated database
// (ticket 04). Runs only when TEST_DATABASE_URL is set (a throwaway Neon branch
// in CI). Every test runs in a transaction that is rolled back.
import { count, eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { climateDataset, DataValidationError, interventionRules, vulnerabilityRules } from "@/lib/data";
import {
  DatasetError,
  findDatasetVersion,
  getLiveDataset,
  getLiveVersionInfo,
  importDataset,
  loadDatasetVersion,
  promoteDataset,
  type RawDatasetFiles,
} from "@/lib/server/datasets";
import { assessments, datasetPromotions, datasetVersions, projects, severityValues } from "@/lib/server/schema";

const url = process.env.TEST_DATABASE_URL;

function files() {
  return structuredClone({
    climate: climateDataset,
    vulnerability: vulnerabilityRules,
    interventions: interventionRules,
  });
}

/** A valid dataset with its own version and content, so it never clashes with real data. */
function variant(version: string): ReturnType<typeof files> & RawDatasetFiles {
  const raw = files();
  raw.climate.meta.version = version;
  raw.climate.meta.title = `${raw.climate.meta.title} (test ${version})`;
  return raw;
}

class Rollback extends Error {}

describe.skipIf(!url)("dataset import and promotion (database)", () => {
  const client = new Client({ connectionString: url });
  const db = drizzle({ client });

  beforeAll(async () => {
    await client.connect();
  });
  afterAll(async () => {
    await client.end();
  });

  /** Runs `fn` in a transaction that is always rolled back. */
  async function inRollback(fn: (tx: NodePgDatabase) => Promise<void>) {
    await expect(
      db.transaction(async (tx) => {
        await fn(tx as unknown as NodePgDatabase);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  }

  const versionCount = async (tx: NodePgDatabase) =>
    (await tx.select({ n: count() }).from(datasetVersions))[0].n;

  it("imports the current JSON and reads back objects deep-equal to lib/data.ts", () =>
    inRollback(async (tx) => {
      const result = await importDataset(tx, files());
      const loaded = await loadDatasetVersion(tx, result.id);
      expect(loaded?.version).toBe(climateDataset.meta.version);
      expect(loaded?.data).toEqual({
        climate: climateDataset,
        vulnerability: vulnerabilityRules,
        interventions: interventionRules,
      });
    }));

  it("rejects an invalid dataset (D4) and writes nothing", () =>
    inRollback(async (tx) => {
      const before = await versionCount(tx);
      const raw = variant("test-invalid");
      raw.vulnerability.hazardCharacteristic["strong-winds"] = "thermalEnvelope";
      await expect(importDataset(tx, raw)).rejects.toBeInstanceOf(DataValidationError);
      expect(await versionCount(tx)).toBe(before);
    }));

  it("does not create a duplicate version when unchanged data is imported again", () =>
    inRollback(async (tx) => {
      const first = await importDataset(tx, variant("test-same"));
      const before = await versionCount(tx);
      const second = await importDataset(tx, variant("test-same"));
      expect(second).toMatchObject({ status: "unchanged", id: first.id, checksum: first.checksum });
      expect(await versionCount(tx)).toBe(before);
    }));

  it("refuses changed data under a version that already exists", () =>
    inRollback(async (tx) => {
      await importDataset(tx, variant("test-clash"));
      const changed = variant("test-clash");
      changed.climate.locations[0].severity["2075"].flooding = 1;
      await expect(importDataset(tx, changed)).rejects.toBeInstanceOf(DatasetError);
    }));

  it("reads a null severity back as null, not 0", () =>
    inRollback(async (tx) => {
      const raw = variant("test-null");
      raw.climate.locations[1].severity["2030"]["extreme-heat"] = null;
      const { id } = await importDataset(tx, raw);

      const [row] = await tx
        .select({ severity: severityValues.severity })
        .from(severityValues)
        .where(eq(severityValues.datasetVersionId, id))
        .then((rows) => rows.filter((r) => r.severity === null));
      expect(row).toEqual({ severity: null });

      const loaded = await loadDatasetVersion(tx, id);
      const location = loaded!.data.climate.locations.find((l) => l.id === raw.climate.locations[1].id)!;
      expect(location.severity["2030"]["extreme-heat"]).toBeNull();
    }));

  it("promoting changes what new saves use; existing assessments keep their version", () =>
    inRollback(async (tx) => {
      const liveBefore = await getLiveDataset(tx);
      const a = await importDataset(tx, variant("test-a"));
      const b = await importDataset(tx, variant("test-b"));

      expect(await promoteDataset(tx, "test-a", "vitest")).toMatchObject({ status: "promoted", version: "test-a" });
      const liveA = await getLiveDataset(tx);
      expect(liveA?.id).toBe(a.id);

      // A save uses the live version.
      const [project] = await tx
        .insert(projects)
        .values({
          name: "Promotion test",
          location: "shah-alam",
          buildingType: "school",
          designLifespan: 50,
          horizon: "2050",
          characteristics: {} as never,
        })
        .returning({ id: projects.id });
      const [saved] = await tx
        .insert(assessments)
        .values({ projectId: project.id, datasetVersionId: liveA!.id, inputSnapshot: {} as never, resultSnapshot: {} as never })
        .returning({ id: assessments.id });

      expect(await promoteDataset(tx, "test-b", "vitest")).toEqual({
        status: "promoted",
        id: b.id,
        version: "test-b",
        previousVersion: "test-a",
      });
      expect(await promoteDataset(tx, "test-b", "vitest")).toMatchObject({ status: "already-live" });

      // New saves now get B; the saved assessment still points at A, which is still readable.
      expect((await getLiveDataset(tx))?.id).toBe(b.id);
      const [stored] = await tx.select().from(assessments).where(eq(assessments.id, saved.id));
      expect(stored.datasetVersionId).toBe(a.id);
      expect((await loadDatasetVersion(tx, a.id))?.data.climate.meta.version).toBe("test-a");

      const live = await tx.select().from(datasetVersions).where(eq(datasetVersions.isLive, true));
      expect(live.map((v) => v.id)).toEqual([b.id]);

      const log = await tx
        .select()
        .from(datasetPromotions)
        .where(eq(datasetPromotions.promotedBy, "vitest"))
        .orderBy(datasetPromotions.promotedAt);
      expect(log.map((p) => [p.datasetVersionId, p.previousDatasetVersionId])).toEqual([
        [a.id, liveBefore?.id ?? null],
        [b.id, a.id],
      ]);
      expect(log[0].databaseRole).toBeTruthy();
    }));

  it("looks up the live version and a version by name without loading data", () =>
    inRollback(async (tx) => {
      const a = await importDataset(tx, variant("test-lookup"));
      expect(await findDatasetVersion(tx, "test-lookup")).toMatchObject({ id: a.id, checksum: a.checksum, isLive: false });
      expect(await findDatasetVersion(tx, "test-none")).toBeNull();
      await promoteDataset(tx, "test-lookup", "vitest");
      expect(await getLiveVersionInfo(tx)).toMatchObject({ id: a.id, version: "test-lookup", isLive: true });
    }));

  it("refuses to promote a version that was never imported", () =>
    inRollback(async (tx) => {
      await expect(promoteDataset(tx, "test-missing", "vitest")).rejects.toThrow(/No dataset version test-missing/);
    }));
});
