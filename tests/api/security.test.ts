// Same-origin API and security headers (ticket 20).
import { describe, expect, it } from "vitest";
import { API_CSP, pageCsp, securityHeaders } from "@/lib/security-headers";
import { isCrossOriginWrite, middleware, config } from "@/middleware";
import { NextRequest } from "next/server";

const ORIGIN = "https://climateshield.example";
const req = (method: string, headers: Record<string, string> = {}) =>
  new NextRequest(`${ORIGIN}/api/v1/projects`, { method, headers });

describe("same-origin guard", () => {
  it.each([
    ["a same-origin POST", "POST", { origin: ORIGIN, "sec-fetch-site": "same-origin" }],
    ["a POST from curl (no browser headers)", "POST", {}],
    ["a cross-site GET (cannot change anything; CORS stops reading)", "GET", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }],
    ["a preflight", "OPTIONS", { origin: "https://evil.example" }],
  ])("lets through %s", (_name, method, headers) => {
    expect(isCrossOriginWrite(req(method, headers), ORIGIN)).toBe(false);
  });

  it.each([
    ["a cross-site POST", "POST", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }],
    ["a same-site but other-origin PUT", "PUT", { origin: "https://preview.climateshield.example", "sec-fetch-site": "same-site" }],
    ["a DELETE with only a foreign Origin", "DELETE", { origin: "https://evil.example" }],
    ["a PATCH with only Sec-Fetch-Site: cross-site", "PATCH", { "sec-fetch-site": "cross-site" }],
    ["a POST from a sandboxed frame (Origin: null)", "POST", { origin: "null" }],
  ])("blocks %s with 403", async (_name, method, headers) => {
    const response = middleware(req(method, headers));
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(await response.json()).toEqual({
      error: { code: "forbidden", message: "Cross-origin requests are not allowed." },
    });
  });

  it("runs only on the API", () => {
    expect(config.matcher).toBe("/api/:path*");
  });

  it("never sends CORS headers", () => {
    const response = middleware(req("POST", { origin: ORIGIN }));
    expect([...response.headers.keys()].filter((k) => k.startsWith("access-control-"))).toEqual([]);
  });
});

describe("security headers", () => {
  const headers = (source: string, options = {}) =>
    Object.fromEntries(
      securityHeaders(options)
        .filter((entry) => entry.source === source)
        .flatMap((entry) => entry.headers.map((h) => [h.key, h.value])),
    );

  it("sends the baseline on every path", () => {
    const all = headers("/:path*");
    expect(all["Strict-Transport-Security"]).toMatch(/^max-age=\d{8,}; includeSubDomains$/);
    expect(all["X-Content-Type-Options"]).toBe("nosniff");
    expect(all["X-Frame-Options"]).toBe("DENY");
    expect(all["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(all["Permissions-Policy"]).toContain("camera=()");
    expect(all["Content-Security-Policy"]).toBe(pageCsp());
  });

  it("locks the page to its own origin and forbids framing", () => {
    const csp = pageCsp();
    for (const directive of [
      "default-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:|\*/);
  });

  it("allows eval only in development and the Vercel toolbar only on previews", () => {
    expect(pageCsp({ dev: true })).toContain("'unsafe-eval'");
    expect(pageCsp({ preview: true })).toContain("https://vercel.live");
    expect(pageCsp({ preview: true })).not.toContain("'unsafe-eval'");
  });

  it("gives the API a CSP that allows nothing, after the page CSP so it wins", () => {
    const entries = securityHeaders();
    const api = entries.findIndex((e) => e.source === "/api/:path*");
    expect(api).toBeGreaterThan(entries.findIndex((e) => e.source === "/:path*"));
    expect(headers("/api/:path*")["Content-Security-Policy"]).toBe(API_CSP);
    expect(API_CSP).toContain("default-src 'none'");
  });
});
