import { afterEach, describe, expect, it, vi } from "vitest";
import {
  currentRequestId,
  describeError,
  formatLogLine,
  log,
  MAX_FIELD_LENGTH,
  pathOf,
  requestIdFor,
  runWithRequestId,
  scrub,
} from "@/lib/server/log";

describe("scrub: personal data and secrets stay out of logs", () => {
  it.each([
    ["contact jane.doe@example.com now", "contact <email> now"],
    ["from 203.0.113.7", "from <ip>"],
    ["from 2001:db8::1 today", "from <ip> today"],
    ["full 2001:0db8:85a3:0000:0000:8a2e:0370:7334", "full <ip>"],
    ["db postgresql://user:pw@host/db failed", "db <connection string> failed"],
    ["Authorization: Bearer abc.def-123", "Authorization: Bearer <redacted>"],
    ["/save?token=s3cret&x=1", "/save?token=<redacted>&x=1"],
  ])("%s", (input, expected) => {
    expect(scrub(input)).toBe(expected);
  });

  it("leaves times, versions, paths and Vercel request ids alone", () => {
    const text = "at 05:28:41 v0.2.0 /api/v1/health iad1::sin1::bqhsl-1796275720590-a29bd26e5ca3";
    expect(scrub(text)).toBe(text);
  });

  it("caps long strings", () => {
    expect(scrub("x".repeat(MAX_FIELD_LENGTH + 50))).toHaveLength(MAX_FIELD_LENGTH + 1);
  });
});

describe("formatLogLine", () => {
  it("writes one JSON object with level, message, time and the given fields", () => {
    const line = formatLogLine("info", "api request", { requestId: "r1", status: 200, skip: undefined }, new Date(0));
    expect(JSON.parse(line)).toEqual({
      level: "info",
      msg: "api request",
      time: "1970-01-01T00:00:00.000Z",
      requestId: "r1",
      status: 200,
    });
    expect(line).not.toContain("\n");
  });

  it("scrubs string fields and cannot overwrite level or time", () => {
    const parsed = JSON.parse(formatLogLine("warn", "m", { level: "info", message: "mail a@b.co" }));
    expect(parsed.level).toBe("warn");
    expect(parsed.message).toBe("mail <email>");
  });
});

describe("describeError", () => {
  it("keeps name, first message lines of the cause chain and a short stack, scrubbed", () => {
    const error = new Error("outer for a@b.co\nsecond line", { cause: new Error("inner postgres://u:p@h/d") });
    const fields = describeError(error);
    expect(fields.errorName).toBe("Error");
    expect(fields.error).toBe("outer for <email> <- inner <connection string>");
    expect(String(fields.stack)).toMatch(/^at /);
    expect(String(fields.stack).split(" | ").length).toBeLessThanOrEqual(5);
  });

  it("handles non-Error values", () => {
    expect(describeError("boom 10.0.0.1")).toEqual({ error: "boom <ip>" });
  });
});

describe("request ids", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses the request id Vercel logs show (last part of x-vercel-id) when it is safe, otherwise a new UUID", () => {
    const vercel = new Request("http://x", { headers: { "x-vercel-id": "iad1:iad1::kk552-1796276139334-bff90acf088b" } });
    expect(requestIdFor(vercel)).toBe("kk552-1796276139334-bff90acf088b");
    const unsafe = new Request("http://x", { headers: { "x-vercel-id": "<script>" } });
    expect(requestIdFor(unsafe)).toMatch(/^[0-9a-f-]{36}$/);
    expect(requestIdFor()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("adds the current request id to every log line written inside runWithRequestId", async () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await runWithRequestId("req-42", async () => {
      await Promise.resolve();
      expect(currentRequestId()).toBe("req-42");
      log("info", "inside");
      log("error", "failed");
    });
    log("info", "outside");
    expect(JSON.parse(out.mock.calls[0][0]).requestId).toBe("req-42");
    expect(JSON.parse(err.mock.calls[0][0]).requestId).toBe("req-42");
    expect(JSON.parse(out.mock.calls[1][0]).requestId).toBeUndefined();
  });

  it("pathOf drops the query string and fragment", () => {
    expect(pathOf("https://site.test/projects/1?token=abc#x")).toBe("/projects/1");
    expect(pathOf("/")).toBe("/");
    expect(pathOf(undefined)).toBeUndefined();
  });
});
