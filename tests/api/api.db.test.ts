// API integration tests (ticket 06): the real route handlers against a real,
// migrated database with a promoted dataset. Runs only when TEST_DATABASE_URL
// is set: in CI, a throwaway Neon branch that is deleted after the run (the
// "migrations" job, after the import and promote step).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { climateDataset } from "@/lib/data";
import { ENDPOINTS } from "@/lib/server/api-contract";
import { parseReferenceData } from "@/lib/reference-data";

const url = process.env.TEST_DATABASE_URL;
const contract = (path: string) => ENDPOINTS.find((e) => e.path === path && e.method === "GET")!.responses;

describe.skipIf(!url)("API against a real database", () => {
  beforeAll(() => {
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("DATABASE_URL", url!);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("GET /api/v1/health reaches the database and matches its contract", async () => {
    const { GET } = await import("@/app/api/v1/health/route");
    const res = await GET();
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.data.database.status).toBe("ok");
    expect(contract("/api/v1/health")[200].body!.safeParse(body).success).toBe(true);
  });

  it("GET /api/v1/reference-data serves the promoted dataset, which the browser can parse", async () => {
    const { GET } = await import("@/app/api/v1/reference-data/route");
    const res = await GET(new Request("http://localhost/api/v1/reference-data"));
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(contract("/api/v1/reference-data")[200].body!.safeParse(body).success).toBe(true);
    expect(body.data.version).toBe(climateDataset.meta.version);
    expect(parseReferenceData(body.data).climate).toEqual(climateDataset);

    // Same ETag → 304, and a named version is served too.
    const again = await GET(
      new Request("http://localhost/api/v1/reference-data", { headers: { "if-none-match": res.headers.get("etag")! } }),
    );
    expect(again.status).toBe(304);
    const named = await GET(new Request(`http://localhost/api/v1/reference-data?version=${body.data.version}`));
    expect(named.status).toBe(200);
    expect(named.headers.get("cache-control")).toContain("immutable");
  });

  it("GET /api/v1/reference-data answers 404 for a version that was never imported", async () => {
    const { GET } = await import("@/app/api/v1/reference-data/route");
    const res = await GET(new Request("http://localhost/api/v1/reference-data?version=0.0.0-never"));
    expect(res.status).toBe(404);
    expect(contract("/api/v1/reference-data")[404].body!.safeParse(await res.json()).success).toBe(true);
  });
});
