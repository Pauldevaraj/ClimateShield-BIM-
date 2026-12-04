// API integration tests (ticket 06): the real route handlers against a real,
// migrated database with a promoted dataset. Runs only when TEST_DATABASE_URL
// is set: in CI, a throwaway Neon branch that is deleted after the run (the
// "migrations" job, after the import and promote step). Every endpoint that
// touches the database is called here through its route handler, and every
// response is checked against the API contract.
//
// Who is signed in is replaced (Neon Auth isn't part of the test branch); the
// database, queries and routes are real.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { ENDPOINTS } from "@/lib/server/api-contract";
import { parseReferenceData, BUNDLED_REFERENCE_DATA } from "@/lib/reference-data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot } from "@/lib/snapshot";
import type { HttpMethod } from "@/lib/server/api-contract";
import { assessProject } from "@/lib/risk-engine";
import { expectMatchesContract } from "./contract-check";

const auth = vi.hoisted(() => ({
  viewer: null as null | { id: string; name: string; email: string },
  deleteUser: async () => ({ data: {}, error: null as null | { status: number; code?: string } }),
}));
vi.mock("@/lib/server/session", () => ({ currentUser: async () => auth.viewer }));
vi.mock("@/lib/auth/server", () => ({
  // Saving stays anonymous, as on a deployment without accounts; signed-in routes use auth.viewer.
  authConfigured: () => false,
  getAuth: async () => ({ deleteUser: () => auth.deleteUser() }),
}));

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
  beforeEach(() => {
    auth.viewer = null;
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

      const forbidden = await item.PUT(send("PUT", `/api/v1/projects/${id}`, { input: DEMO_PROJECT }), ctx(id));
      expect(forbidden.status).toBe(403);
      await expectMatchesContract(forbidden, "PUT", "/api/v1/projects/{id}");
      const changed = await item.PUT(
        send("PUT", `/api/v1/projects/${id}`, { input: { ...DEMO_PROJECT, horizon: "2075" }, appliedHazards: [] }, editToken),
        ctx(id),
      );
      expect(changed.status).toBe(200);
      await expectMatchesContract(changed, "PUT", "/api/v1/projects/{id}");
      expect((await changed.json()).data.input.horizon).toBe("2075");
    } finally {
      const deleted = await item.DELETE(send("DELETE", `/api/v1/projects/${id}`, undefined, editToken), ctx(id));
      expect(deleted.status).toBe(204);
      await expectMatchesContract(deleted, "DELETE", "/api/v1/projects/{id}");
    }
    const gone = await item.GET(send("GET", `/api/v1/projects/${id}`), ctx(id));
    expect(gone.status).toBe(404);
    await expectMatchesContract(gone, "GET", "/api/v1/projects/{id}");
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
    await expectMatchesContract(rejected, "POST", "/api/v1/projects");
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
      await expectMatchesContract(put, "PUT", "/api/v1/projects/{id}");
      expect((await put.json()).error.fields).toEqual({
        horizon: "Select an assessment horizon.",
        thermalEnvelope: "Select a value for thermal envelope.",
      });

      const patch = await item.PATCH(send("PATCH", `/api/v1/projects/${id}`, { name: "   " }, editToken), ctx(id));
      expect(patch.status).toBe(422);
      await expectMatchesContract(patch, "PATCH", "/api/v1/projects/{id}");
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

  it("signed in: claims, lists, duplicates, exports the PDF report and deletes the account, through the routes (tickets 13, 14, 16)", async () => {
    const collection = await import("@/app/api/v1/projects/route");
    const item = await import("@/app/api/v1/projects/[id]/route");
    const claim = await import("@/app/api/v1/projects/[id]/claim/route");
    const duplicate = await import("@/app/api/v1/projects/[id]/duplicate/route");
    const report = await import("@/app/api/v1/assessments/[id]/report.pdf/route");
    const account = await import("@/app/api/v1/account/route");
    const { getDb } = await import("@/lib/server/db");
    const { deleteProjectsOf } = await import("@/lib/server/projects");
    const user = (name: string) => ({ id: crypto.randomUUID(), name, email: `${name.toLowerCase()}@example.invalid` });
    const alice = user("Alice");
    const bob = user("Bob");
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const req = (method: string, url: string, token?: string) =>
      new Request(`http://localhost${url}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
    const checked = async (method: HttpMethod, path: string, res: Response | Promise<Response>) =>
      expectMatchesContract(await res, method, path);
    const as = (who: typeof alice | null) => {
      auth.viewer = who;
    };

    // Saved anonymously, with its edit token.
    const created = await checked(
      "POST",
      "/api/v1/projects",
      collection.POST(
        new Request("http://localhost/api/v1/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: { ...DEMO_PROJECT, projectName: "Claimed" }, appliedHazards: ["flooding"] }),
        }),
      ),
    );
    expect(created.status).toBe(201);
    const { id, editToken, assessmentId, result } = (await created.json()).data;

    try {
      // Claim: 401 signed out, 403 without the token, 200 with it, 404 for anyone else afterwards.
      as(null);
      expect((await checked("POST", "/api/v1/projects/{id}/claim", claim.POST(req("POST", `/api/v1/projects/${id}/claim`, editToken), ctx(id)))).status).toBe(401);
      as(alice);
      expect((await checked("POST", "/api/v1/projects/{id}/claim", claim.POST(req("POST", `/api/v1/projects/${id}/claim`), ctx(id)))).status).toBe(403);
      const claimed = await checked("POST", "/api/v1/projects/{id}/claim", claim.POST(req("POST", `/api/v1/projects/${id}/claim`, editToken), ctx(id)));
      expect(claimed.status).toBe(200);
      expect((await claimed.json()).data.ownedByYou).toBe(true);
      expect((await checked("POST", "/api/v1/projects/{id}/claim", claim.POST(req("POST", `/api/v1/projects/${id}/claim`, editToken), ctx(id)))).status).toBe(200);
      as(bob);
      expect((await checked("POST", "/api/v1/projects/{id}/claim", claim.POST(req("POST", `/api/v1/projects/${id}/claim`, editToken), ctx(id)))).status).toBe(404);
      // Once claimed, the project is private to its owner, and the token no longer opens it to anyone else.
      as(null);
      expect((await checked("GET", "/api/v1/projects/{id}", item.GET(req("GET", `/api/v1/projects/${id}`, editToken), ctx(id)))).status).toBe(404);

      // Duplicate: 401 signed out, 404 for someone else's project, 201 for the owner, with the result unchanged.
      expect((await checked("POST", "/api/v1/projects/{id}/duplicate", duplicate.POST(req("POST", `/api/v1/projects/${id}/duplicate`), ctx(id)))).status).toBe(401);
      as(bob);
      expect((await checked("POST", "/api/v1/projects/{id}/duplicate", duplicate.POST(req("POST", `/api/v1/projects/${id}/duplicate`), ctx(id)))).status).toBe(404);
      as(alice);
      const copied = await checked("POST", "/api/v1/projects/{id}/duplicate", duplicate.POST(req("POST", `/api/v1/projects/${id}/duplicate`), ctx(id)));
      expect(copied.status).toBe(201);
      const copy = (await copied.json()).data;
      expect(copied.headers.get("location")).toBe(`/api/v1/projects/${copy.id}`);
      expect(copy.input.projectName).toBe("Copy of Claimed");
      // The same stored result, not recalculated; only the name it shows is the copy's.
      const renamed = { ...result, assessment: { ...result.assessment, input: { ...result.assessment.input, projectName: "Copy of Claimed" } } };
      expect(copy.result).toEqual(renamed);

      // List: only Alice's two projects; a bad query is 400; signed out is 401.
      const listed = await checked("GET", "/api/v1/projects", collection.GET(req("GET", "/api/v1/projects?sort=name")));
      expect(listed.status).toBe(200);
      const list = (await listed.json()).data;
      expect(list.total).toBe(2);
      expect(list.items.map((p: { name: string }) => p.name)).toEqual(["Claimed", "Copy of Claimed"]);
      expect((await checked("GET", "/api/v1/projects", collection.GET(req("GET", "/api/v1/projects?sort=sideways")))).status).toBe(400);
      as(bob);
      expect((await (await checked("GET", "/api/v1/projects", collection.GET(req("GET", "/api/v1/projects")))).json()).data.total).toBe(0);
      as(null);
      expect((await checked("GET", "/api/v1/projects", collection.GET(req("GET", "/api/v1/projects")))).status).toBe(401);

      // PDF report of the stored assessment: the owner gets a PDF; anyone else and unknown ids get 404.
      const pdfPath = "/api/v1/assessments/{id}/report.pdf";
      const pdfUrl = (a: string) => `/api/v1/assessments/${a}/report.pdf`;
      as(alice);
      // A PDF, not JSON: the contract describes its 200 as having no JSON body, so it is checked as a PDF here.
      const pdf = await report.GET(req("GET", pdfUrl(assessmentId)), ctx(assessmentId));
      expect(pdf.status).toBe(200);
      expect(pdf.headers.get("content-type")).toBe("application/pdf");
      expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
      as(bob);
      expect((await checked("GET", pdfPath, report.GET(req("GET", pdfUrl(assessmentId)), ctx(assessmentId)))).status).toBe(404);
      const unknown = crypto.randomUUID();
      expect((await checked("GET", pdfPath, report.GET(req("GET", pdfUrl(unknown)), ctx(unknown)))).status).toBe(404);

      // Account deletion: 401 signed out; otherwise the account goes, then all its projects.
      as(null);
      expect((await checked("DELETE", "/api/v1/account", account.DELETE())).status).toBe(401);
      as(alice);
      const deleted = await checked("DELETE", "/api/v1/account", account.DELETE());
      expect(deleted.status).toBe(204);
      for (const gone of [id, copy.id]) {
        expect((await checked("GET", "/api/v1/projects/{id}", item.GET(req("GET", `/api/v1/projects/${gone}`), ctx(gone)))).status).toBe(404);
      }
    } finally {
      await deleteProjectsOf(getDb(), alice.id);
      await deleteProjectsOf(getDb(), bob.id);
      as(null);
      await item.DELETE(req("DELETE", `/api/v1/projects/${id}`, editToken), ctx(id));
    }
  });

  it("GET /api/v1/jobs/retention: 404 without the cron secret; with it, deletes anonymous projects untouched for 12 months and keeps newer ones (ticket 13)", async () => {
    const collection = await import("@/app/api/v1/projects/route");
    const item = await import("@/app/api/v1/projects/[id]/route");
    const job = await import("@/app/api/v1/jobs/retention/route");
    const { getDb } = await import("@/lib/server/db");
    const { projects } = await import("@/lib/server/schema");
    const { eq } = await import("drizzle-orm");
    const secret = "s".repeat(40);
    vi.stubEnv("CRON_SECRET", secret);
    const path = "/api/v1/jobs/retention";
    const run = (header?: string) =>
      job.GET(new Request(`http://localhost${path}`, { headers: header ? { authorization: header } : {} }));
    const save = async (projectName: string) => {
      const res = await collection.POST(
        new Request("http://localhost/api/v1/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: { ...DEMO_PROJECT, projectName }, appliedHazards: [] }),
        }),
      );
      expect(res.status).toBe(201);
      return (await res.json()).data as { id: string; editToken: string };
    };
    const exists = async (id: string) =>
      (await item.GET(new Request(`http://localhost/api/v1/projects/${id}`), { params: Promise.resolve({ id }) })).status === 200;

    const old = await save("retention old");
    const fresh = await save("retention fresh");
    try {
      await getDb()
        .update(projects)
        .set({ updatedAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000) })
        .where(eq(projects.id, old.id));

      for (const header of [undefined, "Bearer wrong", `Bearer ${secret}x`]) {
        const refused = await expectMatchesContract(await run(header), "GET", path);
        expect(refused.status).toBe(404);
      }
      expect(await exists(old.id)).toBe(true);

      const ran = await expectMatchesContract(await run(`Bearer ${secret}`), "GET", path);
      expect(ran.status).toBe(200);
      expect((await ran.json()).data.anonymousDeleted).toBeGreaterThanOrEqual(1);
      expect(await exists(old.id)).toBe(false);
      expect(await exists(fresh.id)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      vi.stubEnv("APP_ENV", "test");
      vi.stubEnv("DATABASE_URL", url!);
      for (const p of [old, fresh]) {
        await item.DELETE(
          new Request(`http://localhost/api/v1/projects/${p.id}`, { method: "DELETE", headers: { authorization: `Bearer ${p.editToken}` } }),
          { params: Promise.resolve({ id: p.id }) },
        );
      }
    }
  });

  it("missing data: a dataset version with a null severity is served as null, and the browser shows that hazard as unavailable, never a score", async () => {
    const { Client } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { importDataset } = await import("@/lib/server/datasets");
    const { GET } = await import("@/app/api/v1/reference-data/route");

    // A separate, never-promoted version, so the live dataset other tests use is untouched.
    // It stays in the database (the app role may not delete dataset versions): harmless on
    // CI's throwaway branch; against a long-lived database, each run adds one version.
    const climate = structuredClone(climateDataset);
    climate.meta.version = `${climateDataset.meta.version}-missing.${Date.now()}`;
    climate.locations.find((l) => l.id === DEMO_PROJECT.location)!.severity[DEMO_PROJECT.horizon].flooding = null;
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      const imported = await importDataset(drizzle({ client }), {
        climate,
        vulnerability: structuredClone(vulnerabilityRules),
        interventions: structuredClone(interventionRules),
      });
      expect(imported.status, JSON.stringify(imported)).not.toBe("invalid");
    } finally {
      await client.end();
    }

    const res = await expectMatchesContract(
      await GET(new Request(`http://localhost/api/v1/reference-data?version=${encodeURIComponent(climate.meta.version)}`)),
      "GET",
      "/api/v1/reference-data",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const served = body.data.climate.locations.find((l: { id: string }) => l.id === DEMO_PROJECT.location);
    expect(served.severity[DEMO_PROJECT.horizon].flooding).toBeNull();

    const data = parseReferenceData(body.data);
    const assessment = assessProject(DEMO_PROJECT, data.climate, data.vulnerability);
    const flooding = assessment.hazards.find((h) => h.hazard === "flooding")!;
    expect(flooding.status).toBe("unavailable");
    expect(flooding).not.toHaveProperty("score");
    expect(assessment.hazards.filter((h) => h.status === "available").length).toBeGreaterThan(0);
  });
});
