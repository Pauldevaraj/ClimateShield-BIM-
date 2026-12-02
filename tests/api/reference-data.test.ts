// GET /api/v1/reference-data (ticket 19), with the dataset repository mocked.
import { afterEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { parseReferenceData } from "@/lib/reference-data";
import type { DatasetVersionInfo, LoadedDataset } from "@/lib/server/datasets";

const CHECKSUM = "c".repeat(64);
const OLD_CHECKSUM = "a".repeat(64);
const info = (version: string, checksum: string, isLive: boolean): DatasetVersionInfo => ({
  id: `id-${version}`,
  version,
  checksum,
  isLive,
  importedAt: new Date("2026-12-02T00:00:00Z"),
  promotedAt: null,
});

function dataset(version: string) {
  const data = structuredClone({ climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules });
  data.climate.meta.version = version;
  // A missing value must reach the browser as null.
  data.climate.locations[0].severity["2050"].flooding = null;
  return data;
}

const repo = {
  getLiveVersionInfo: vi.fn(),
  findDatasetVersion: vi.fn(),
  loadDatasetVersion: vi.fn(),
};
vi.mock("@/lib/server/datasets", () => repo);
vi.mock("@/lib/server/db", () => ({ getDb: () => ({}) }));

const { GET } = await import("@/app/api/v1/reference-data/route");
const get = (query = "", headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/api/v1/reference-data${query}`, { headers }));

function setUp() {
  repo.getLiveVersionInfo.mockResolvedValue(info("0.2.0", CHECKSUM, true));
  repo.findDatasetVersion.mockImplementation(async (_db, v: string) =>
    v === "0.2.0" ? info("0.2.0", CHECKSUM, true) : v === "0.1.0" ? info("0.1.0", OLD_CHECKSUM, false) : null,
  );
  repo.loadDatasetVersion.mockImplementation(async (_db, id: string): Promise<LoadedDataset> => {
    const version = id.replace("id-", "");
    return { ...info(version, version === "0.2.0" ? CHECKSUM : OLD_CHECKSUM, version === "0.2.0"), data: dataset(version) };
  });
}

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("GET /api/v1/reference-data", () => {
  it("returns the live version with its checksum as ETag, revalidated on every use", async () => {
    setUp();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe(`"${CHECKSUM}"`);
    expect(res.headers.get("cache-control")).toBe("public, no-cache");
    const body = await res.json();
    expect(body.data).toMatchObject({ version: "0.2.0", checksum: CHECKSUM });
    // The browser's parser accepts it, and the null survives the round trip.
    const parsed = parseReferenceData(body.data);
    expect(parsed.climate.locations[0].severity["2050"].flooding).toBeNull();
    expect(parsed.climate.locations[0].severity["2075"].flooding).not.toBeNull();
    expect(parsed.vulnerability).toEqual(vulnerabilityRules);
    expect(parsed.interventions).toEqual(interventionRules);
  });

  it("answers 304 to a matching If-None-Match without loading the data", async () => {
    setUp();
    const res = await get("", { "if-none-match": `"${CHECKSUM}"` });
    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe(`"${CHECKSUM}"`);
    expect(repo.loadDatasetVersion).not.toHaveBeenCalled();
  });

  it("sends the data again once a different version is live", async () => {
    setUp();
    const res = await get("", { "if-none-match": `"${OLD_CHECKSUM}"` });
    expect(res.status).toBe(200);
  });

  it("returns an older version by ?version, cacheable for good", async () => {
    setUp();
    const res = await get("?version=0.1.0");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("etag")).toBe(`"${OLD_CHECKSUM}"`);
    expect((await res.json()).data.version).toBe("0.1.0");
  });

  it("answers 404 for a version that does not exist", async () => {
    setUp();
    const res = await get("?version=9.9.9");
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });

  it.each(["", "../etc", "a b", "x".repeat(51)])("answers 400 for version %j", async (v) => {
    setUp();
    const res = await get(`?version=${encodeURIComponent(v)}`);
    expect(res.status).toBe(400);
    expect(repo.findDatasetVersion).not.toHaveBeenCalled();
  });

  it("answers 503 when no version is live", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    repo.getLiveVersionInfo.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("service_unavailable");
  });

  it("answers a database failure with a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    repo.getLiveVersionInfo.mockRejectedValue(new Error("connect ECONNREFUSED postgresql://u:secret@host/db"));
    const res = await get();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});
