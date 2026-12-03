// GET /api/v1/assessments/{id}/report.pdf (ticket 16): same read rule as the project.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot } from "@/lib/snapshot";
import type { StoredAssessment } from "@/lib/server/projects";

const data = { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules };
const ALICE = { id: "11111111-1111-4111-8111-111111111111", name: "Alice", email: "alice@example.invalid" };
const BOB = { id: "22222222-2222-4222-8222-222222222222", name: "Bob", email: "bob@example.invalid" };
const ANON_ASSESSMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNED_ASSESSMENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let viewer: typeof ALICE | null = null;
const loadDatasetVersion = vi.fn(async () => ({ id: "ds", version: climateDataset.meta.version, data }));

function stored(ownerId: string | null, assessmentId: string): StoredAssessment {
  const now = new Date("2026-12-03T11:42:00Z");
  return {
    project: {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      name: "Clinic (renamed)",
      location: DEMO_PROJECT.location,
      buildingType: DEMO_PROJECT.buildingType,
      designLifespan: DEMO_PROJECT.designLifespan,
      horizon: DEMO_PROJECT.horizon,
      characteristics: DEMO_PROJECT.characteristics,
      appliedHazards: [],
      ownerId,
      editTokenHash: null,
      createdAt: now,
      updatedAt: now,
    },
    assessmentId,
    savedAt: now,
    datasetVersion: climateDataset.meta.version,
    datasetVersionId: "ds",
    inputSnapshot: { input: DEMO_PROJECT, appliedHazards: [] },
    resultSnapshot: calculateSnapshot(DEMO_PROJECT, [], data),
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("DATABASE_URL", "postgresql://u:p@ep-example.ap-southeast-1.aws.neon.tech/neondb");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  viewer = null;
  loadDatasetVersion.mockClear();
  vi.doMock("@/lib/server/db", () => ({ getDb: () => ({}) }));
  vi.doMock("@/lib/server/session", () => ({ currentUser: async () => viewer }));
  vi.doMock("@/lib/server/datasets", () => ({ loadDatasetVersion }));
  vi.doMock("@/lib/server/projects", () => ({
    findAssessment: async (_db: unknown, id: string) =>
      id === ANON_ASSESSMENT ? stored(null, id) : id === OWNED_ASSESSMENT ? stored(ALICE.id, id) : null,
  }));
});

afterEach(() => {
  vi.doUnmock("@/lib/server/db");
  vi.doUnmock("@/lib/server/session");
  vi.doUnmock("@/lib/server/datasets");
  vi.doUnmock("@/lib/server/projects");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function get(id: string) {
  const { GET } = await import("@/app/api/v1/assessments/[id]/report.pdf/route");
  return GET(new Request(`http://localhost/api/v1/assessments/${id}/report.pdf`), { params: Promise.resolve({ id }) });
}

describe("GET /api/v1/assessments/{id}/report.pdf", () => {
  it("an anonymous project's report: anyone with the link gets the PDF as a download", async () => {
    const res = await get(ANON_ASSESSMENT);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="climateshield-clinic-renamed-2026-12-03.pdf"');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);

  it("an owned project's report: its owner only; anyone else, signed in or not, gets 404", async () => {
    viewer = ALICE;
    expect((await get(OWNED_ASSESSMENT)).status).toBe(200);
    viewer = BOB;
    expect((await get(OWNED_ASSESSMENT)).status).toBe(404);
    viewer = null;
    expect((await get(OWNED_ASSESSMENT)).status).toBe(404);
  }, 20_000);

  it("404 for an unknown or malformed id, and the dataset is not loaded", async () => {
    expect((await get("dddddddd-dddd-4ddd-8ddd-dddddddddddd")).status).toBe(404);
    expect((await get("not-a-uuid")).status).toBe(404);
    expect(loadDatasetVersion).not.toHaveBeenCalled();
  });
});
