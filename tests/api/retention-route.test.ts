// The daily deletion job's route (ticket 13): only Vercel Cron's bearer token
// reaches it; everything else is a 404.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "s".repeat(40);
const runRetention = vi.fn(async () => ({ anonymousDeleted: 2, orphanedDeleted: 1, ownerCheckRan: true }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost/db");
  vi.spyOn(console, "log").mockImplementation(() => {});
  runRetention.mockClear();
  vi.doMock("@/lib/server/db", () => ({ getDb: () => ({}) }));
  vi.doMock("@/lib/server/retention", () => ({ runRetention }));
});

afterEach(() => {
  vi.doUnmock("@/lib/server/db");
  vi.doUnmock("@/lib/server/retention");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function call(authorization?: string) {
  const { GET } = await import("@/app/api/v1/jobs/retention/route");
  return GET(
    new Request("http://localhost/api/v1/jobs/retention", { headers: authorization ? { authorization } : {} }),
  );
}

describe("GET /api/v1/jobs/retention", () => {
  it("runs the job with the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ anonymousDeleted: 2, orphanedDeleted: 1, ownerCheckRan: true });
    expect(runRetention).toHaveBeenCalledOnce();
  });

  it.each([
    ["no header", undefined],
    ["a wrong secret", `Bearer ${"x".repeat(40)}`],
    ["the secret without Bearer", SECRET],
  ])("404 with %s, and nothing is deleted", async (_name, header) => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await call(header)).status).toBe(404);
    expect(runRetention).not.toHaveBeenCalled();
  });

  it("404 when CRON_SECRET is not set, even for an empty bearer", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(404);
    expect(runRetention).not.toHaveBeenCalled();
  });
});
