// Contract tests (ticket 06): every route is described in lib/server/api-contract.ts,
// docs/openapi.json is generated from that description, and real responses from
// the route handlers match it for every status they can answer.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import {
  buildOpenApi,
  COMMON_RESPONSES,
  ENDPOINTS,
  UNKNOWN_API_PATH,
  AUTH_PROXY,
  type ResponseContract,
} from "@/lib/server/api-contract";
import { MAX_CLIENT_ERROR_BYTES } from "@/lib/server/client-errors";
import type { DatasetVersionInfo } from "@/lib/server/datasets";

const ROOT = join(__dirname, "..", "..");
const DB = "postgresql://climateshield_app:pw@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb";
const CHECKSUM = "c".repeat(64);

function routeFiles(dir = join(ROOT, "app", "api")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return entry.name === "route.ts" ? [relative(ROOT, path).split("\\").join("/")] : [];
  });
}

function contractFor(path: string, method: string) {
  const ep = ENDPOINTS.find((e) => e.path === path && e.method === method);
  if (!ep) throw new Error(`No contract for ${method} ${path}`);
  return ep;
}

/** The response's status is in the contract and its body matches that status's schema. */
async function expectMatches(res: Response, responses: Record<number, ResponseContract>) {
  const contract = responses[res.status] ?? COMMON_RESPONSES[res.status];
  expect(contract, `status ${res.status} is not in the contract`).toBeDefined();
  if (contract.body === null) {
    expect(await res.text()).toBe("");
    return;
  }
  expect(res.headers.get("content-type")).toMatch(/^application\/json/);
  const parsed = contract.body.safeParse(await res.json());
  expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues, null, 2)).toBe(true);
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("DATABASE_URL", DB);
  // Route handlers log one line per request; keep the test output clean.
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("@/lib/server/db");
  vi.doUnmock("@/lib/server/datasets");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("API description", () => {
  it("covers every route file, and every described route exists", () => {
    const described = [...ENDPOINTS.map((e) => e.routeFile), UNKNOWN_API_PATH.routeFile, AUTH_PROXY.routeFile];
    expect(new Set(routeFiles())).toEqual(new Set(described));
  });

  it("names, for every endpoint, a method the route file exports", () => {
    for (const ep of ENDPOINTS) {
      const source = readFileSync(join(ROOT, ep.routeFile), "utf8");
      expect(source, `${ep.routeFile} should export ${ep.method}`).toMatch(
        new RegExp(`export const ${ep.method}\\b|as ${ep.method}\\b`),
      );
    }
  });

  it("is published in docs/openapi.json and that file is up to date (run npm run api:docs)", () => {
    const committed = JSON.parse(readFileSync(join(ROOT, "docs", "openapi.json"), "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildOpenApi())));
  });

  it("documents the Firewall rate limit and the cross-origin refusal", () => {
    const doc = buildOpenApi() as { paths: Record<string, Record<string, { responses: Record<string, unknown> }>> };
    for (const ep of ENDPOINTS) {
      const statuses = Object.keys(doc.paths[ep.path][ep.method.toLowerCase()].responses);
      expect(statuses).toContain("429");
      if (ep.method !== "GET") expect(statuses).toContain("403");
    }
  });
});

describe("GET /api/v1/health matches its contract", () => {
  const { responses } = contractFor("/api/v1/health", "GET");

  it.each([
    ["healthy (200)", "ok", 200],
    ["database down (503)", "unreachable", 503],
  ] as const)("%s", async (_name, status, expected) => {
    vi.doMock("@/lib/server/db", () => ({ checkDatabase: vi.fn().mockResolvedValue({ status, latencyMs: 7 }) }));
    const { GET } = await import("@/app/api/v1/health/route");
    const res = await GET();
    expect(res.status).toBe(expected);
    await expectMatches(res, responses);
  });
});

describe("GET /api/v1/reference-data matches its contract", () => {
  const { responses } = contractFor("/api/v1/reference-data", "GET");
  const info: DatasetVersionInfo = {
    id: "id-live",
    version: climateDataset.meta.version,
    checksum: CHECKSUM,
    isLive: true,
    importedAt: new Date("2026-12-02T00:00:00Z"),
    promotedAt: null,
  };

  async function load(repo: Partial<Record<"getLiveVersionInfo" | "findDatasetVersion" | "loadDatasetVersion", unknown>>) {
    vi.doMock("@/lib/server/db", () => ({ getDb: () => ({}) }));
    vi.doMock("@/lib/server/datasets", () => ({
      getLiveVersionInfo: vi.fn().mockResolvedValue(info),
      findDatasetVersion: vi.fn().mockResolvedValue(null),
      loadDatasetVersion: vi.fn().mockResolvedValue({
        ...info,
        data: { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules },
      }),
      ...repo,
    }));
    const { GET } = await import("@/app/api/v1/reference-data/route");
    return (query = "", headers: Record<string, string> = {}) =>
      GET(new Request(`http://localhost/api/v1/reference-data${query}`, { headers }));
  }

  it("200 with the dataset", async () => {
    const get = await load({});
    await expectMatches(await get(), responses);
  });

  it("200 with a missing value as null, never 0", async () => {
    const climate = structuredClone(climateDataset);
    climate.locations[0].severity["2050"].flooding = null;
    const get = await load({
      loadDatasetVersion: vi.fn().mockResolvedValue({
        ...info,
        data: { climate, vulnerability: vulnerabilityRules, interventions: interventionRules },
      }),
    });
    const res = await get();
    const body = await res.clone().json();
    expect(body.data.climate.locations[0].severity["2050"].flooding).toBeNull();
    await expectMatches(res, responses);
  });

  it("304 when the ETag matches", async () => {
    const get = await load({});
    const res = await get("", { "if-none-match": `"${CHECKSUM}"` });
    expect(res.status).toBe(304);
    await expectMatches(res, responses);
  });

  it.each([
    ["400 for a malformed version", "?version=../../etc", 400],
    ["404 for an unknown version", "?version=9.9.9", 404],
  ])("%s", async (_name, query, expected) => {
    const get = await load({});
    const res = await get(query);
    expect(res.status).toBe(expected);
    await expectMatches(res, responses);
  });

  it("503 with no live version", async () => {
    const get = await load({ getLiveVersionInfo: vi.fn().mockResolvedValue(null) });
    const res = await get();
    expect(res.status).toBe(503);
    await expectMatches(res, responses);
  });

  it("500 when the database throws", async () => {
    const get = await load({ getLiveVersionInfo: vi.fn().mockRejectedValue(new Error("connection reset")) });
    const res = await get();
    expect(res.status).toBe(500);
    await expectMatches(res, responses);
  });
});

describe("POST /api/v1/client-errors matches its contract", () => {
  const { responses } = contractFor("/api/v1/client-errors", "POST");

  async function post(body: string, contentType = "application/json") {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { POST } = await import("@/app/api/v1/client-errors/route");
    return POST(
      new Request("http://localhost/api/v1/client-errors", {
        method: "POST",
        headers: { "content-type": contentType },
        body,
      }),
    );
  }

  it.each([
    ["202 for a report", JSON.stringify({ kind: "error", message: "boom", page: "/" }), "application/json", 202],
    ["400 for broken JSON", "{", "application/json", 400],
    ["413 for an oversized body", JSON.stringify({ kind: "error", message: "x".repeat(MAX_CLIENT_ERROR_BYTES) }), "application/json", 413],
    ["415 for another content type", "kind=error", "text/plain", 415],
    ["422 for an incomplete report", JSON.stringify({ kind: "nope" }), "application/json", 422],
  ])("%s", async (_name, body, contentType, expected) => {
    const res = await post(body, contentType);
    expect(res.status).toBe(expected);
    await expectMatches(res, responses);
  });
});

describe("GET /api/v1/diagnostics/error matches its contract", () => {
  const { responses } = contractFor("/api/v1/diagnostics/error", "GET");

  it.each([
    ["production", 404],
    ["preview", 500],
  ])("on %s answers %i", async (appEnv, expected) => {
    vi.stubEnv("APP_ENV", appEnv);
    const { GET } = await import("@/app/api/v1/diagnostics/error/route");
    const res = await (GET as unknown as (r: Request) => Promise<Response>)(
      new Request("http://localhost/api/v1/diagnostics/error"),
    );
    expect(res.status).toBe(expected);
    await expectMatches(res, responses);
  });
});

describe("unknown API paths and the proxy match the contract", () => {
  it("404 for any other /api path", async () => {
    const { GET } = await import("@/app/api/[...path]/route");
    await expectMatches(GET(), UNKNOWN_API_PATH.responses);
  });

  it("403 for a cross-origin write", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    const res = proxy(
      new NextRequest("https://site.test/api/v1/client-errors", {
        method: "POST",
        headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      }),
    );
    expect(res.status).toBe(403);
    await expectMatches(res, {});
  });
});
