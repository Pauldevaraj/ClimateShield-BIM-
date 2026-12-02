import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import packageJson from "@/package.json";
import { climateDataset } from "@/lib/data";

describe("GET /api/v1/health", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 200 with status, app version and live dataset version", async () => {
    vi.stubEnv("APP_ENV", "test");
    const { GET } = await import("@/app/api/v1/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.data).toMatchObject({
      status: "ok",
      appVersion: packageJson.version,
      environment: "test",
      dataset: { version: climateDataset.meta.version, source: "bundled" },
    });
    expect(Number.isNaN(Date.parse(body.data.time))).toBe(false);
  });

  it("returns a generic 500 envelope, not a stack trace, if config is invalid at request time", async () => {
    vi.stubEnv("APP_ENV", "");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/v1/health/route");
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
