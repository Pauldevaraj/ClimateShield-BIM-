// Request body limits and strict JSON (ticket 20): 413/415/400, never a write.
import { describe, expect, it } from "vitest";
import { MAX_JSON_BODY_BYTES, readJsonBody } from "@/lib/server/json-body";

const request = (body: BodyInit | null, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://localhost/api/v1/test", { method: "POST", headers, body, duplex: "half" } as RequestInit);

/** A body sent in chunks with no Content-Length, as a client may stream it. */
function streamed(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    pull(controller) {
      const next = chunks.shift();
      if (next === undefined) controller.close();
      else controller.enqueue(encoder.encode(next));
    },
  });
}

async function failure(promise: ReturnType<typeof readJsonBody>) {
  const result = await promise;
  if (result.ok) throw new Error("expected a failure");
  return { status: result.response.status, body: await result.response.json() };
}

describe("readJsonBody", () => {
  it("returns a JSON object", async () => {
    expect(await readJsonBody(request('{"a":1}'))).toEqual({ ok: true, value: { a: 1 } });
  });

  it("accepts application/json with a charset", async () => {
    const result = await readJsonBody(request("{}", { "content-type": "Application/JSON; charset=utf-8" }));
    expect(result.ok).toBe(true);
  });

  it("accepts a body of exactly the limit", async () => {
    const body = JSON.stringify({ a: "x".repeat(MAX_JSON_BODY_BYTES - 8) });
    expect(body.length).toBe(MAX_JSON_BODY_BYTES);
    expect((await readJsonBody(request(body))).ok).toBe(true);
  });

  it("answers a body over the limit with 413", async () => {
    const body = JSON.stringify({ a: "x".repeat(MAX_JSON_BODY_BYTES) });
    expect(await failure(readJsonBody(request(body)))).toEqual({
      status: 413,
      body: { error: { code: "payload_too_large", message: `The request body must be at most ${MAX_JSON_BODY_BYTES} bytes.` } },
    });
  });

  it("answers 413 from Content-Length alone, before reading", async () => {
    const req = request("{}", { "content-type": "application/json", "content-length": String(10 * 1024 * 1024) });
    expect((await failure(readJsonBody(req))).status).toBe(413);
    expect(req.bodyUsed).toBe(false);
  });

  it("answers 413 for a streamed body with no Content-Length, without reading all of it", async () => {
    const chunk = "x".repeat(4096);
    const chunks = ['{"a":"', ...Array.from({ length: 1000 }, () => chunk), '"}'];
    const result = await failure(readJsonBody(request(streamed(chunks))));
    expect(result.status).toBe(413);
    expect(chunks.length).toBeGreaterThan(900); // stopped early
  });

  it("honours a smaller limit", async () => {
    expect((await failure(readJsonBody(request('{"a":"0123456789"}'), { maxBytes: 10 }))).status).toBe(413);
  });

  it.each([
    ["no content type", {}],
    ["text/plain (a cross-site form can send it without a preflight)", { "content-type": "text/plain" }],
    ["a form", { "content-type": "application/x-www-form-urlencoded" }],
    ["a JSON look-alike", { "content-type": "application/jsonp" }],
  ])("answers %s with 415", async (_name, headers) => {
    const result = await failure(readJsonBody(request("{}", headers as Record<string, string>)));
    expect(result.status).toBe(415);
    expect(result.body.error.code).toBe("unsupported_media_type");
  });

  it.each([
    ["an empty body", ""],
    ["invalid JSON", "{not json"],
    ["trailing garbage", '{"a":1} x'],
    ["an array", "[1,2]"],
    ["a string", '"hello"'],
    ["null", "null"],
    ["a number", "42"],
  ])("answers %s with 400", async (_name, body) => {
    const result = await failure(readJsonBody(request(body)));
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("bad_request");
  });

  it("answers no body at all with 400", async () => {
    expect((await failure(readJsonBody(request(null)))).status).toBe(400);
  });

  it("answers invalid UTF-8 with 400", async () => {
    const bytes = new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]); // {"a":"\xff"}
    expect((await failure(readJsonBody(request(bytes)))).status).toBe(400);
  });

  it("rejects top-level fields not in allowedFields", async () => {
    const result = await failure(readJsonBody(request('{"input":{},"admin":true}'), { allowedFields: ["input"] }));
    expect(result).toEqual({
      status: 400,
      body: { error: { code: "bad_request", message: "Unknown field in the request body: admin." } },
    });
  });

  it("treats __proto__ as an unknown field, not a prototype", async () => {
    const result = await failure(readJsonBody(request('{"__proto__":{"x":1}}'), { allowedFields: ["input"] }));
    expect(result.status).toBe(400);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});
