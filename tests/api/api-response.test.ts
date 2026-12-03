import { describe, expect, it, vi } from "vitest";
import { apiError, notFound, ok, withErrorHandling } from "@/lib/server/api-response";

describe("API response envelope", () => {
  it("wraps success payloads in { data } and disables caching", async () => {
    const res = ok({ hello: "world" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: { hello: "world" } });
  });

  it("wraps errors in { error: { code, message } } and includes fields only when given", async () => {
    expect(await apiError(400, "bad_request", "Bad").json()).toEqual({
      error: { code: "bad_request", message: "Bad" },
    });
    const res = apiError(422, "validation_failed", "Invalid input", { name: "Required" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: { code: "validation_failed", message: "Invalid input", fields: { name: "Required" } },
    });
  });

  it("returns a JSON 404", async () => {
    const res = notFound();
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });

  it("turns thrown errors into a generic 500 without leaking details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withErrorHandling(() => {
      throw new Error("secret detail: connection string postgres://user:pw@host");
    });
    const res = await handler();
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toEqual({
      error: { code: "internal_error", message: "Something went wrong on the server." },
    });
    expect(text).not.toContain("secret");
    expect(text).not.toContain("at ");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
