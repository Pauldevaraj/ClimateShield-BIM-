import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CLIENT_ERROR_BYTES, parseClientErrorReport } from "@/lib/server/client-errors";

describe("parseClientErrorReport", () => {
  it("accepts a report and keeps only paths, never query strings", () => {
    const result = parseClientErrorReport({
      kind: "error",
      message: "  TypeError: x is undefined  ",
      page: "/?project=abc&email=a@b.co",
      source: "https://site.test/_next/static/chunks/app.js?v=1",
      line: 10,
      column: 4,
      userEmail: "ignored@b.co",
    });
    expect(result).toEqual({
      ok: true,
      report: {
        kind: "error",
        message: "TypeError: x is undefined",
        page: "/",
        source: "/_next/static/chunks/app.js",
        line: 10,
        column: 4,
      },
    });
  });

  it("defaults kind to error and drops bad positions", () => {
    const result = parseClientErrorReport({ message: "m", line: -1, column: 1.5 });
    expect(result.ok && result.report).toMatchObject({ kind: "error", line: undefined, column: undefined });
  });

  it("rejects non-objects, missing messages and unknown kinds", () => {
    expect(parseClientErrorReport(null).ok).toBe(false);
    expect(parseClientErrorReport([]).ok).toBe(false);
    const bad = parseClientErrorReport({ kind: "other", message: " " });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && Object.keys(bad.fields).sort()).toEqual(["kind", "message"]);
  });
});

describe("POST /api/v1/client-errors", () => {
  let lines: Record<string, unknown>[];

  beforeEach(() => {
    lines = [];
    const push = (line: unknown) => lines.push(JSON.parse(String(line)));
    vi.spyOn(console, "log").mockImplementation(push);
    vi.spyOn(console, "warn").mockImplementation(push);
    vi.spyOn(console, "error").mockImplementation(push);
  });
  afterEach(() => vi.restoreAllMocks());

  async function post(body: string, contentType = "application/json") {
    const { POST } = await import("@/app/api/v1/client-errors/route");
    return POST(
      new Request("https://site.test/api/v1/client-errors", {
        method: "POST",
        headers: { "content-type": contentType },
        body,
      }),
    );
  }

  it("logs the report as a warning with the request id and without personal data, and answers 202", async () => {
    const res = await post(
      JSON.stringify({ message: "Failed for jane@example.com at 192.0.2.1", page: "/?email=jane@example.com" }),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ data: { received: true } });
    const report = lines.find((l) => l.msg === "browser error");
    expect(report).toMatchObject({
      level: "warn",
      kind: "error",
      message: "Failed for <email> at <ip>",
      page: "/",
      requestId: res.headers.get("x-request-id"),
    });
    expect(JSON.stringify(lines)).not.toContain("jane@example.com");
  });

  it("refuses other content types, invalid JSON, incomplete reports and large bodies", async () => {
    expect((await post("{}", "text/plain")).status).toBe(415);
    expect((await post("{nope")).status).toBe(400);
    const incomplete = await post(JSON.stringify({ kind: "error" }));
    expect(incomplete.status).toBe(422);
    expect((await incomplete.json()).error.fields.message).toBeTruthy();
    const big = await post(JSON.stringify({ message: "x".repeat(MAX_CLIENT_ERROR_BYTES) }));
    expect(big.status).toBe(413);
    // The shared body reader (ticket 05): exact media type, JSON objects only.
    expect((await post("{}", "application/jsonp")).status).toBe(415);
    expect((await post("[1]")).status).toBe(400);
    const incompleteBody = await post(JSON.stringify({ kind: "error" }));
    expect((await incompleteBody.json()).error.code).toBe("validation_failed");
    expect(lines.some((l) => l.msg === "browser error")).toBe(false);
  });
});
