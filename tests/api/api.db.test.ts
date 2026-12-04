// API integration tests (ticket 06): the real route handlers against a real,
// migrated database with a promoted dataset. Runs only when TEST_DATABASE_URL
// is set: in CI, a throwaway Neon branch that is deleted after the run (the
// "migrations" job, after the import and promote step).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { ENDPOINTS } from "@/lib/server/api-contract";
import { parseReferenceData, BUNDLED_REFERENCE_DATA } from "@/lib/reference-data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot } from "@/lib/snapshot";

const url = process.env.TEST_DATABASE_URL;
const contract = (path: string, method = "GET") =>
  ENDPOINTS.find((e) => e.path === path && e.method === method)!.responses;

describe.skipIf(!url)("API against a real database", () => {
  beforeAll(() => {
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("DATABASE_URL", url!);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("GET /api/v1/health reaches the database and matches its contract", async () => {
    const { GET } = await import("@/app/api/v1/health/route");
    const res = await GET();
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.data.database.status).toBe("ok");
    expect(contract("/api/v1/health")[200].body!.safeParse(body).success).toBe(true);
  });

  it("GET /api/v1/reference-data serves the promoted dataset, which the browser can parse", async () => {
    const { GET } = await import("@/app/api/v1/reference-data/route");
    const res = await GET(new Request("http://localhost/api/v1/reference-data"));
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(contract("/api/v1/reference-data")[200].body!.safeParse(body).success).toBe(true);
    expect(body.data.version).toBe(climateDataset.meta.version);
    expect(parseReferenceData(body.data).climate).toEqual(climateDataset);

    // Same ETag → 304, and a named version is served too.
    const again = await GET(
      new Request("http://localhost/api/v1/reference-data", { headers: { "if-none-match": res.headers.get("etag")! } }),
    );
    expect(again.status).toBe(304);
    const named = await GET(new Request(`http://localhost/api/v1/reference-data?version=${body.data.version}`));
    expect(named.status).toBe(200);
    expect(named.headers.get("cache-control")).toContain("immutable");
  });

  it("GET /api/v1/reference-data answers 404 for a version that was never imported", async () => {
    const { GET } = await import("@/app/api/v1/reference-data/route");
    const res = await GET(new Request("http://localhost/api/v1/reference-data?version=0.0.0-never"));
    expect(res.status).toBe(404);
    expect(contract("/api/v1/reference-data")[404].body!.safeParse(await res.json()).success).toBe(true);
  });

  it("saves a project, reopens it with the stored snapshot, changes it with the token and deletes it", async () => {
    const collection = await import("@/app/api/v1/projects/route");
    const item = await import("@/app/api/v1/projects/[id]/route");
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const send = (method: string, url: string, body?: unknown, token?: string) =>
      new Request(`http://localhost${url}`, {
        method,
        headers: {
          ...(body ? { "content-type": "application/json" } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    const applied = ["flooding", "extreme-heat"] as const;

    const created = await collection.POST(send("POST", "/api/v1/projects", { input: DEMO_PROJECT, appliedHazards: applied }));
    const createdBody = await created.json();
    expect(created.status, JSON.stringify(createdBody)).toBe(201);
    const { id, editToken } = createdBody.data;

    try {
      // Parity: the stored snapshot equals the browser's calculation for the same input and dataset.
      const opened = await item.GET(send("GET", `/api/v1/projects/${id}`), ctx(id));
      const openedBody = await opened.json();
      expect(opened.status).toBe(200);
      expect(contract("/api/v1/projects/{id}")[200].body!.safeParse(openedBody).success).toBe(true);
      expect(openedBody.data.result).toEqual(
        JSON.parse(JSON.stringify(calculateSnapshot(DEMO_PROJECT, applied, BUNDLED_REFERENCE_DATA))),
      );
      expect(openedBody.data.appliedHazards).toEqual([...applied]);

      expect((await item.PUT(send("PUT", `/api/v1/projects/${id}`, { input: DEMO_PROJECT }), ctx(id))).status).toBe(403);
      const changed = await item.PUT(
        send("PUT", `/api/v1/projects/${id}`, { input: { ...DEMO_PROJECT, horizon: "2075" }, appliedHazards: [] }, editToken),
        ctx(id),
      );
      expect(changed.status).toBe(200);
      expect((await changed.json()).data.input.horizon).toBe("2075");
    } finally {
      const deleted = await item.DELETE(send("DELETE", `/api/v1/projects/${id}`, undefined, editToken), ctx(id));
      expect(deleted.status).toBe(204);
    }
    expect((await item.GET(send("GET", `/api/v1/projects/${id}`), ctx(id))).status).toBe(404);
  });

  it("invalid input to POST, PUT and PATCH: 422 with per-field errors and nothing written (ticket 05)", async () => {
    const collection = await import("@/app/api/v1/projects/route");
    const item = await import("@/app/api/v1/projects/[id]/route");
    const { getDb } = await import("@/lib/server/db");
    const { projects, assessments } = await import("@/lib/server/schema");
    const { eq } = await import("drizzle-orm");
    const db = getDb();
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const send = (method: string, url: string, body: unknown, token?: string) =>
      new Request(`http://localhost${url}`, {
        method,
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    // A unique name, so other test files writing in parallel can't change the count.
    const name = `ticket-05 ${crypto.randomUUID()}`;
    const bad = { ...DEMO_PROJECT, projectName: name, characteristics: { ...DEMO_PROJECT.characteristics, thermalEnvelope: "nope" } };

    const rejected = await collection.POST(send("POST", "/api/v1/projects", { input: bad, appliedHazards: [] }));
    expect(rejected.status).toBe(422);
    expect((await rejected.json()).error.fields).toEqual({ thermalEnvelope: "Select a value for thermal envelope." });
    expect(await db.$count(projects, eq(projects.name, name))).toBe(0);

    const created = await collection.POST(send("POST", "/api/v1/projects", { input: { ...DEMO_PROJECT, projectName: name }, appliedHazards: [] }));
    expect(created.status).toBe(201);
    const { id, editToken } = (await created.json()).data;
    try {
      const rowBefore = await db.select().from(projects).where(eq(projects.id, id));
      const assessmentsBefore = await db.$count(assessments, eq(assessments.projectId, id));

      const put = await item.PUT(send("PUT", `/api/v1/projects/${id}`, { input: { ...bad, horizon: "2999" }, appliedHazards: [] }, editToken), ctx(id));
      expect(put.status).toBe(422);
      expect((await put.json()).error.fields).toEqual({
        horizon: "Select an assessment horizon.",
        thermalEnvelope: "Select a value for thermal envelope.",
      });

      const patch = await item.PATCH(send("PATCH", `/api/v1/projects/${id}`, { name: "   " }, editToken), ctx(id));
      expect(patch.status).toBe(422);
      expect((await patch.json()).error.fields).toEqual({ name: "Enter a project name." });

      expect(await db.select().from(projects).where(eq(projects.id, id))).toEqual(rowBefore);
      expect(await db.$count(assessments, eq(assessments.projectId, id))).toBe(assessmentsBefore);
    } finally {
      await item.DELETE(send("DELETE", `/api/v1/projects/${id}`, undefined, editToken), ctx(id));
    }
  });

  it("lists only an owner's projects, sorted and paged, and renames and duplicates without recalculating (ticket 14)", async () => {
    const { getDb } = await import("@/lib/server/db");
    const { liveDataset } = await import("@/lib/server/project-input");
    const projectsDb = await import("@/lib/server/projects");
    const db = getDb();
    const live = await liveDataset(db);
    if (!live.ok) throw new Error("no live dataset");
    const owner = `test-owner-${crypto.randomUUID()}`;
    const other = `test-owner-${crypto.randomUUID()}`;
    const save = (name: string, horizon: "2030" | "2050" | "2075", ownerId: string | null) =>
      projectsDb.createProject(db, { input: { ...DEMO_PROJECT, projectName: name, horizon }, appliedHazards: [] }, live.value, ownerId);

    const a = await save("bravo", "2030", owner);
    const b = await save("Alpha", "2075", owner);
    await save("other user's", "2075", other);
    const anon = await save("anonymous", "2075", null);
    try {
      const list = (sort: "assessed" | "name" | "priority", page = 1, pageSize = 20) =>
        projectsDb.listProjects(db, owner, { sort, page, pageSize });

      const newest = await list("assessed");
      expect(newest.total).toBe(2);
      expect(newest.items.map((p) => p.id)).toEqual([b.id, a.id]);
      expect((await list("name")).items.map((p) => p.name)).toEqual(["Alpha", "bravo"]);
      const byPriority = (await list("priority")).items;
      const score = (p: (typeof byPriority)[number]) => (p.overall.status === "available" ? p.overall.score : 0);
      expect(score(byPriority[0])).toBeGreaterThanOrEqual(score(byPriority[1]));
      expect((await list("assessed", 2, 1)).items.map((p) => p.id)).toEqual([a.id]);
      expect(newest.items[0].datasetVersion).toBe(live.value.version);

      await projectsDb.renameProject(db, a.id, "Charlie");
      const renamed = (await projectsDb.findProject(db, a.id))!;
      expect(renamed.project.name).toBe("Charlie");
      const before = (await list("assessed")).items.find((p) => p.id === a.id)!;
      expect(before.name).toBe("Charlie");

      const copyId = await projectsDb.duplicateProject(db, renamed, owner);
      const copy = (await projectsDb.findProject(db, copyId))!;
      expect(copy.project.name).toBe("Copy of Charlie");
      expect(copy.project.ownerId).toBe(owner);
      expect(copy.project.editTokenHash).toBeNull();
      expect(copy.savedAt.toISOString()).toBe(renamed.savedAt.toISOString());
      expect(copy.resultSnapshot).toEqual(renamed.resultSnapshot);
      expect((await list("assessed")).total).toBe(3);
    } finally {
      await projectsDb.deleteProjectsOf(db, owner);
      await projectsDb.deleteProjectsOf(db, other);
      await projectsDb.deleteProject(db, anon.id);
    }
  });

  it("saves with the live dataset version, and a promotion changes only what new saves use (ticket 04)", async () => {
    // As the app role, like the real db:import and db:promote in CI. Promoting
    // also proves the app role keeps the UPDATE it needs on dataset_versions
    // after migration 0004.
    const { Client } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const datasets = await import("@/lib/server/datasets");
    const collection = await import("@/app/api/v1/projects/route");
    const item = await import("@/app/api/v1/projects/[id]/route");
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const post = () =>
      collection.POST(
        new Request("http://localhost/api/v1/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: DEMO_PROJECT, appliedHazards: [] }),
        }),
      );
    const open = async (id: string) =>
      (await (await item.GET(new Request(`http://localhost/api/v1/projects/${id}`), ctx(id))).json()).data;
    const remove = (id: string, token: string) =>
      item.DELETE(
        new Request(`http://localhost/api/v1/projects/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } }),
        ctx(id),
      );

    const client = new Client({ connectionString: url });
    await client.connect();
    const db = drizzle({ client });
    const original = (await datasets.getLiveVersionInfo(db))!.version;
    const saved: { id: string; editToken: string }[] = [];
    try {
      const first = await post();
      expect(first.status).toBe(201);
      saved.push((await first.json()).data);
      expect((await open(saved[0].id)).datasetVersion).toBe(original);

      // A distinct, valid version (it stays on this throwaway branch: versions are never deleted).
      const raw = structuredClone({ climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules });
      const next = `${original}-api-test-${crypto.randomUUID().slice(0, 8)}`;
      raw.climate.meta.version = next;
      raw.climate.meta.title = `${raw.climate.meta.title} (${next})`;
      await datasets.importDataset(db, raw);
      await datasets.promoteDataset(db, next, "vitest");

      const second = await post();
      expect(second.status).toBe(201);
      saved.push((await second.json()).data);
      expect((await open(saved[1].id)).datasetVersion).toBe(next);

      // The earlier save keeps the version it was calculated with.
      const reopened = await open(saved[0].id);
      expect(reopened.datasetVersion).toBe(original);
      expect(reopened.liveDatasetVersion).toBe(next);
    } finally {
      await datasets.promoteDataset(db, original, "vitest");
      for (const p of saved) await remove(p.id, p.editToken);
      await client.end();
    }
  });
});
