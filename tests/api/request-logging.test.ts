import { afterEach, describe, expect, it, vi } from "vitest";
import { ok, withErrorHandling } from "@/lib/server/api-response";
import { log } from "@/lib/server/log";

type RouteHandler = (request?: Request) => Promise<Response>;
/** Route handlers that ignore the request are typed without it; Next.js still passes it. */
const wrap = (fn: () => Response | Promise<Response>) => withErrorHandling(fn) as RouteHandler;

function captureLogs() {
  const lines: Record<string, unknown>[] = [];
  const push = (line: unknown) => lines.push(JSON.parse(String(line)));
  vi.spyOn(console, "log").mockImplementation(push);
  vi.spyOn(console, "warn").mockImplementation(push);
  vi.spyOn(console, "error").mockImplementation(push);
  return lines;
}

describe("withErrorHandling: request ids and structured logs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns X-Request-Id and logs one request line with method, path, status and duration", async () => {
    const lines = captureLogs();
    const handler = wrap(async () => ok({ fine: true }));
    const request = new Request("https://site.test/api/v1/thing?email=a@b.co", {
      headers: { "x-vercel-id": "sin1::req-1" },
    });
    const res = await handler(request);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("sin1::req-1");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      level: "info",
      msg: "api request",
      requestId: "sin1::req-1",
      method: "GET",
      path: "/api/v1/thing",
      status: 200,
    });
    expect(typeof lines[0].durationMs).toBe("number");
    expect(JSON.stringify(lines)).not.toContain("a@b.co");
  });

  it("logs a thrown error with the request id, without personal data, and answers a generic 500", async () => {
    const lines = captureLogs();
    const handler = wrap(async () => {
      throw new Error("failed for jane@example.com from 198.51.100.4 via postgres://u:pw@h/db");
    });
    const res = await handler(new Request("https://site.test/api/v1/boom"));
    const requestId = res.headers.get("x-request-id");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "internal_error", message: "Something went wrong on the server." },
    });
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

    const error = lines.find((l) => l.msg === "api unhandled error");
    expect(error).toMatchObject({ level: "error", requestId, path: "/api/v1/boom", errorName: "Error" });
    expect(lines.find((l) => l.msg === "api request")).toMatchObject({ level: "error", status: 500, requestId });
    const all = JSON.stringify(lines);
    for (const secret of ["jane@example.com", "198.51.100.4", "pw@"]) expect(all).not.toContain(secret);
  });

  it("gives log lines written inside the handler the same request id", async () => {
    const lines = captureLogs();
    const handler = wrap(async () => {
      log("warn", "inside handler");
      return ok({});
    });
    const res = await handler(new Request("https://site.test/api/v1/x"));
    expect(lines[0]).toMatchObject({ msg: "inside handler", requestId: res.headers.get("x-request-id") });
  });

  it("still works when called without a request (tests, internal callers)", async () => {
    captureLogs();
    const res = await wrap(() => ok({}))();
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
});
