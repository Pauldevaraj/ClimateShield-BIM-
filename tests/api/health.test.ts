import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import packageJson from "@/package.json";
import { climateDataset } from "@/lib/data";

const DB = "postgresql://climateshield_app:pw@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb";

async function loadRoute(database: { status: "ok" | "unreachable"; latencyMs: number }) {
  vi.doMock("@/lib/server/db", () => ({ checkDatabase: vi.fn().mockResolvedValue(database) }));
  return import("@/app/api/v1/health/route");
}

describe("GET /api/v1/health", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("DATABASE_URL", DB);
  });

  afterEach(() => {
    vi.doUnmock("@/lib/server/db");
    vi.unstubAllEnvs();
  });

  it("returns 200 with status, app version, dataset version and database status", async () => {
    const { GET } = await loadRoute({ status: "ok", latencyMs: 12 });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.data).toMatchObject({
      status: "ok",
      appVersion: packageJson.version,
      environment: "test",
      dataset: { version: climateDataset.meta.version, source: "bundled" },
      database: { status: "ok", latencyMs: 12 },
    });
    expect(Number.isNaN(Date.parse(body.data.time))).toBe(false);
    expect(JSON.stringify(body)).not.toContain("pw@");
  });

  it("returns 503 degraded when the database is unreachable", async () => {
    const { GET } = await loadRoute({ status: "unreachable", latencyMs: 10000 });
    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.data.status).toBe("degraded");
    expect(body.data.database.status).toBe("unreachable");
  });

  it("returns a generic 500 envelope, not a stack trace, if config is invalid at request time", async () => {
    vi.stubEnv("APP_ENV", "");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await loadRoute({ status: "ok", latencyMs: 1 });
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "internal_error", message: "Something went wrong on the server." },
    });
    log.mockRestore();
  });
});

describe("unknown /api paths", () => {
  it("answer 404 with the JSON error envelope", async () => {
    const { GET, POST } = await import("@/app/api/[...path]/route");
    for (const handler of [GET, POST]) {
      const res = handler();
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: { code: "not_found", message: "No such API endpoint." },
      });
    }
  });
});
