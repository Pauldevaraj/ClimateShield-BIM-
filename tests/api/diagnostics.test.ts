import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DB = "postgresql://climateshield_app:pw@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb";

describe("GET /api/v1/diagnostics/error (forced error for the monitoring check)", () => {
  let lines: Record<string, unknown>[];

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", DB);
    lines = [];
    const push = (line: unknown) => lines.push(JSON.parse(String(line)));
    vi.spyOn(console, "log").mockImplementation(push);
    vi.spyOn(console, "error").mockImplementation(push);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function call(appEnv: string) {
    vi.stubEnv("APP_ENV", appEnv);
    const { GET } = await import("@/app/api/v1/diagnostics/error/route");
    // Typed without a request (it ignores it); Next.js passes one, which gives the request id.
    return (GET as unknown as (request: Request) => Promise<Response>)(new Request("https://site.test/api/v1/diagnostics/error", { headers: { "x-vercel-id": "sin1::diag-1" } }));
  }

  it.each(["production", "test"])("is an ordinary 404 on %s", async (appEnv) => {
    const res = await call(appEnv);
    expect(res.status).toBe(404);
    expect(lines.some((l) => l.level === "error")).toBe(false);
  });

  it.each(["preview", "development"])(
    "on %s, logs the error with the request id and with the fake personal data removed",
    async (appEnv) => {
      const res = await call(appEnv);
      expect(res.status).toBe(500);
      expect(res.headers.get("x-request-id")).toBe("sin1::diag-1");
      const error = lines.find((l) => l.msg === "api unhandled error");
      expect(error).toMatchObject({ level: "error", requestId: "sin1::diag-1", errorName: "ForcedDiagnosticError" });
      expect(String(error?.error)).toContain("<email> <ip>");
      const all = JSON.stringify(lines);
      expect(all).not.toContain("jane.doe@example.com");
      expect(all).not.toContain("203.0.113.7");
    },
  );
});
