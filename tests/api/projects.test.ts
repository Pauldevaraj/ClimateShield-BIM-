// Saving and reopening projects (ticket 07): the routes, with the database
// replaced by an in-memory store. The real queries run in tests/api/api.db.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot, type InputSnapshot } from "@/lib/snapshot";
import { ENDPOINTS, type HttpMethod } from "@/lib/server/api-contract";
import { expectMatchesContract } from "./contract-check";
import type { LoadedDataset } from "@/lib/server/datasets";
import type { StoredProject } from "@/lib/server/projects";
import { hashEditToken } from "@/lib/server/project-access";
import { MAX_JSON_BODY_BYTES } from "@/lib/server/json-body";

const DB = "postgresql://climateshield_app:pw@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb";
const LIVE: LoadedDataset = {
  id: "dataset-live",
  version: climateDataset.meta.version,
  checksum: "c".repeat(64),
  isLive: true,
  importedAt: new Date("2026-12-02T00:00:00Z"),
  promotedAt: new Date("2026-12-02T00:00:00Z"),
  data: { climate: climateDataset, vulnerability: vulnerabilityRules, interventions: interventionRules },
};

const store = new Map<string, StoredProject & { tokenHash: string | null }>();
let live: LoadedDataset | null = LIVE;
let nextId = 0;
/** Accounts (ticket 13): whether they are configured, and who is signed in. */
let accountsOn = false;
let viewer: { id: string; name: string; email: string } | null = null;
const ALICE = { id: "11111111-1111-4111-8111-111111111111", name: "Alice", email: "alice@example.invalid" };
const BOB = { id: "22222222-2222-4222-8222-222222222222", name: "Bob", email: "bob@example.invalid" };
const deleteUser = vi.fn(async () => ({ data: {}, error: null as null | { status: number; code?: string } }));

const contract = (method: string, path: string) => ENDPOINTS.find((e) => e.method === method && e.path === path)!.responses;

function stored(id: string, snapshot: InputSnapshot, dataset: LoadedDataset, tokenHash: string | null, ownerId: string | null = null) {
  const now = new Date();
  return {
    project: {
      id,
      name: snapshot.input.projectName,
      location: snapshot.input.location,
      buildingType: snapshot.input.buildingType,
      designLifespan: snapshot.input.designLifespan,
      horizon: snapshot.input.horizon,
      characteristics: snapshot.input.characteristics,
      appliedHazards: snapshot.appliedHazards,
      ownerId,
      editTokenHash: tokenHash,
      createdAt: store.get(id)?.project.createdAt ?? now,
      updatedAt: now,
    },
    assessmentId: crypto.randomUUID(),
    savedAt: now,
    datasetVersion: dataset.version,
    datasetVersionId: dataset.id,
    inputSnapshot: structuredClone(snapshot),
    resultSnapshot: calculateSnapshot(snapshot.input, snapshot.appliedHazards, dataset.data),
    tokenHash,
  };
}


beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("DATABASE_URL", DB);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  store.clear();
  live = LIVE;
  accountsOn = false;
  viewer = null;
  deleteUser.mockClear();
  vi.doMock("@/lib/auth/server", () => ({
    authConfigured: () => accountsOn,
    getAuth: async () => ({ deleteUser }),
  }));
  vi.doMock("@/lib/server/session", () => ({ currentUser: async () => viewer }));
  vi.doMock("@/lib/server/db", () => ({ getDb: () => ({}) }));
  vi.doMock("@/lib/server/datasets", () => ({
    getLiveDataset: async () => live,
    getLiveVersionInfo: async () => live,
    findDatasetVersion: async (_db: unknown, v: string) => (v === LIVE.version ? LIVE : null),
    loadDatasetVersion: async () => LIVE,
  }));
  vi.doMock("@/lib/server/projects", async () => {
    const actual = await vi.importActual<typeof import("@/lib/server/projects")>("@/lib/server/projects");
    const { createEditToken } = await vi.importActual<typeof import("@/lib/server/project-access")>(
      "@/lib/server/project-access",
    );
    return {
      toSavedProject: actual.toSavedProject,
      createProject: vi.fn(
        async (_db: unknown, snapshot: InputSnapshot, dataset: LoadedDataset, ownerId: string | null = null) => {
          const id = `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`;
          const { token, hash } = ownerId ? { token: null, hash: null } : createEditToken();
          store.set(id, stored(id, snapshot, dataset, hash, ownerId));
          return { id, editToken: token };
        },
      ),
      updateProject: vi.fn(async (_db: unknown, id: string, snapshot: InputSnapshot, dataset: LoadedDataset) => {
        const row = store.get(id)!;
        store.set(id, stored(id, snapshot, dataset, row.tokenHash, row.project.ownerId));
      }),
      claimProject: vi.fn(async (_db: unknown, id: string, ownerId: string) => {
        const row = store.get(id)!;
        if (row.project.ownerId !== null) return;
        row.project.ownerId = ownerId;
        row.project.editTokenHash = null;
        row.tokenHash = null;
      }),
      deleteProjectsOf: vi.fn(async (_db: unknown, ownerId: string) => {
        let n = 0;
        for (const [id, row] of store) if (row.project.ownerId === ownerId && store.delete(id)) n++;
        return n;
      }),
      findProject: vi.fn(async (_db: unknown, id: string) => store.get(id) ?? null),
      renameProject: vi.fn(async (_db: unknown, id: string, name: string) => {
        store.get(id)!.project.name = name;
      }),
      duplicateProject: vi.fn(async (_db: unknown, source: StoredProject, ownerId: string) => {
        const id = `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`;
        const copy = structuredClone(source) as StoredProject & { tokenHash: string | null };
        copy.project = { ...copy.project, id, name: actual.copyName(source.project.name), ownerId, editTokenHash: null };
        copy.tokenHash = null;
        copy.assessmentId = crypto.randomUUID();
        store.set(id, copy);
        return id;
      }),
      // The SQL (sorting, paging) runs against Postgres in tests/api/api.db.test.ts; here only the owner filter matters.
      listProjects: vi.fn(async (_db: unknown, ownerId: string, { page, pageSize }: { page: number; pageSize: number }) => {
        const mine = [...store.values()].filter((row) => row.project.ownerId === ownerId);
        return {
          total: mine.length,
          items: mine.slice((page - 1) * pageSize, page * pageSize).map((row) => ({
            id: row.project.id,
            assessmentId: row.assessmentId,
            name: row.project.name,
            location: row.project.location,
            buildingType: row.project.buildingType,
            savedAt: row.savedAt.toISOString(),
            datasetVersion: row.datasetVersion,
            overall: row.resultSnapshot.assessment.overall,
          })),
        };
      }),
      deleteProject: vi.fn(async (_db: unknown, id: string) => void store.delete(id)),
    };
  });
});

afterEach(() => {
  vi.doUnmock("@/lib/server/db");
  vi.doUnmock("@/lib/server/datasets");
  vi.doUnmock("@/lib/server/projects");
  vi.doUnmock("@/lib/auth/server");
  vi.doUnmock("@/lib/server/session");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function routes() {
  const collection = await import("@/app/api/v1/projects/route");
  const item = await import("@/app/api/v1/projects/[id]/route");
  const claimRoute = await import("@/app/api/v1/projects/[id]/claim/route");
  const duplicateRoute = await import("@/app/api/v1/projects/[id]/duplicate/route");
  const account = await import("@/app/api/v1/account/route");
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const json = (method: string, url: string, body: unknown, headers: Record<string, string> = {}) =>
    new Request(`http://localhost${url}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  // Every response, errors included, is checked against the API contract (ticket 06).
  const c = (method: HttpMethod, path: string) => async (res: Response | Promise<Response>) =>
    expectMatchesContract(await res, method, path);
  const item_ = "/api/v1/projects/{id}";
  const token = (t?: string): Record<string, string> => (t ? { authorization: `Bearer ${t}` } : {});
  return {
    post: (body: unknown) => c("POST", "/api/v1/projects")(collection.POST(json("POST", "/api/v1/projects", body))),
    /** POST or PUT with a raw body and content type (malformed JSON, wrong type, too large). */
    rawSave: (method: "POST" | "PUT", body: string, contentType: string, id?: string, t?: string) => {
      const request = new Request(`http://localhost/api/v1/projects${id ? `/${id}` : ""}`, {
        method,
        headers: { "content-type": contentType, ...token(t) },
        body,
      });
      return method === "POST"
        ? c("POST", "/api/v1/projects")(collection.POST(request))
        : c("PUT", item_)(item.PUT(request, ctx(id!)));
    },
    get: (id: string) => c("GET", item_)(item.GET(new Request(`http://localhost/api/v1/projects/${id}`), ctx(id))),
    put: (id: string, body: unknown, t?: string) =>
      c("PUT", item_)(item.PUT(json("PUT", `/api/v1/projects/${id}`, body, token(t)), ctx(id))),
    del: (id: string, t?: string) =>
      c("DELETE", item_)(
        item.DELETE(new Request(`http://localhost/api/v1/projects/${id}`, { method: "DELETE", headers: token(t) }), ctx(id)),
      ),
    claim: (id: string, t?: string) =>
      c("POST", "/api/v1/projects/{id}/claim")(
        claimRoute.POST(new Request(`http://localhost/api/v1/projects/${id}/claim`, { method: "POST", headers: token(t) }), ctx(id)),
      ),
    deleteAccount: () => c("DELETE", "/api/v1/account")(account.DELETE()),
    list: (query = "") =>
      c("GET", "/api/v1/projects")(collection.GET(new Request(`http://localhost/api/v1/projects${query}`))),
    rename: (id: string, body: unknown, t?: string) =>
      c("PATCH", item_)(item.PATCH(json("PATCH", `/api/v1/projects/${id}`, body, token(t)), ctx(id))),
    duplicate: (id: string) =>
      c("POST", "/api/v1/projects/{id}/duplicate")(
        duplicateRoute.POST(new Request(`http://localhost/api/v1/projects/${id}/duplicate`, { method: "POST" }), ctx(id)),
      ),
  };
}

const SAVE = { input: DEMO_PROJECT, appliedHazards: ["flooding", "extreme-heat"] };

describe("POST /api/v1/projects", () => {
  it("saves, returns 201 with an edit token, and stores only the token's hash", async () => {
    const api = await routes();
    const res = await api.post(SAVE);
    expect(res.status).toBe(201);
    const body = await res.clone().json();
    expect(contract("POST", "/api/v1/projects")[201].body!.safeParse(body).success).toBe(true);
    expect(res.headers.get("location")).toBe(`/api/v1/projects/${body.data.id}`);
    const row = store.get(body.data.id)!;
    expect(row.project.editTokenHash).toBe(hashEditToken(body.data.editToken));
    expect(JSON.stringify(row)).not.toContain(body.data.editToken);
  });

  it("stores exactly the result the browser shows for the same input and interventions", async () => {
    const api = await routes();
    const { data } = await (await api.post(SAVE)).json();
    const browser = calculateSnapshot(DEMO_PROJECT, ["flooding", "extreme-heat"], LIVE.data);
    expect(data.result).toEqual(JSON.parse(JSON.stringify(browser)));
    expect(data.appliedHazards).toEqual(["flooding", "extreme-heat"]);
    expect(data.datasetVersion).toBe(LIVE.version);
    expect(data.disclaimer).toBe(climateDataset.meta.disclaimer);
  });

  it("422 with the form's messages for invalid input, and nothing is written", async () => {
    const api = await routes();
    const res = await api.post({ input: { ...DEMO_PROJECT, projectName: "  " }, appliedHazards: [] });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.fields.projectName).toBeTruthy();
    expect(store.size).toBe(0);
  });

  it.each([
    ["an unknown hazard", ["tsunami"]],
    ["a repeated hazard", ["flooding", "flooding"]],
    ["not a list", "flooding"],
  ])("422 for applied interventions with %s", async (_name, appliedHazards) => {
    const api = await routes();
    const res = await api.post({ input: DEMO_PROJECT, appliedHazards });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toHaveProperty("appliedHazards");
    expect(store.size).toBe(0);
  });

  it("400 for unknown top-level fields (e.g. trying to set an owner)", async () => {
    const api = await routes();
    const res = await api.post({ ...SAVE, ownerId: "someone" });
    expect(res.status).toBe(400);
    expect(store.size).toBe(0);
  });

  it("with a data gap, stores humidity as unavailable and the response has no 0 score (ticket 12)", async () => {
    const climate = structuredClone(climateDataset);
    for (const loc of climate.locations) loc.severity["2050"].humidity = null;
    live = { ...LIVE, data: { ...LIVE.data, climate } };
    const api = await routes();
    const res = await api.post(SAVE);
    const body = await res.clone().json();
    expect(res.status).toBe(201);
    expect(contract("POST", "/api/v1/projects")[201].body!.safeParse(body).success).toBe(true);
    expect(body.data.result.assessment.hazards.find((h: { hazard: string }) => h.hazard === "humidity")).toEqual({
      status: "unavailable",
      hazard: "humidity",
      missing: ["severity"],
    });
    expect(await res.text()).not.toMatch(/"score":0[,}]/);
  });

  it("503 when no dataset version is live", async () => {
    live = null;
    const api = await routes();
    const res = await api.post(SAVE);
    expect(res.status).toBe(503);
    expect(store.size).toBe(0);
  });
});

describe("GET /api/v1/projects/{id}", () => {
  it("reopens a saved project with identical results and the same applied interventions", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const res = await api.get(created.id);
    expect(res.status).toBe(200);
    const { data } = await res.clone().json();
    expect(contract("GET", "/api/v1/projects/{id}")[200].body!.safeParse(await res.json()).success).toBe(true);
    expect(data.result).toEqual(created.result);
    expect(data.appliedHazards).toEqual(created.appliedHazards);
    expect(data.input).toEqual(DEMO_PROJECT);
    expect(data).not.toHaveProperty("editToken");
    expect(JSON.stringify(data)).not.toContain("sha256:");
  });

  it.each([
    ["an unknown id", "00000000-0000-4000-8000-999999999999"],
    ["a malformed id (same answer)", "not-a-uuid"],
  ])("404 for %s", async (_name, id) => {
    const api = await routes();
    const res = await api.get(id);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "No such project." } });
  });
});

describe("a project saved before a newer dataset is promoted", () => {
  it("reopens on its saved version, names the live one, and re-saving the same input moves it to the live version", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const NEWER: LoadedDataset = { ...LIVE, id: "dataset-newer", version: `${LIVE.version}-newer`, checksum: "d".repeat(64) };
    live = NEWER;

    const reopened = (await (await api.get(created.id)).json()).data;
    expect(reopened.datasetVersion).toBe(LIVE.version);
    expect(reopened.liveDatasetVersion).toBe(NEWER.version);
    expect(reopened.result).toEqual(created.result);

    // The editor's Save with no other change (ticket 07 review): same input, stored on the live version.
    const res = await api.put(created.id, SAVE, created.editToken);
    expect(res.status).toBe(200);
    const resaved = (await res.json()).data;
    expect(resaved.datasetVersion).toBe(NEWER.version);
    expect(resaved.liveDatasetVersion).toBe(NEWER.version);
    expect(resaved.input).toEqual(DEMO_PROJECT);
    expect(resaved.appliedHazards).toEqual(created.appliedHazards);
  });
});

describe("PUT and DELETE /api/v1/projects/{id}", () => {
  it("403 without the edit token or with a wrong one; nothing changes", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const change = { input: { ...DEMO_PROJECT, horizon: "2075" }, appliedHazards: [] };
    expect((await api.put(created.id, change)).status).toBe(403);
    expect((await api.put(created.id, change, "A".repeat(43))).status).toBe(403);
    expect((await api.del(created.id, "A".repeat(43))).status).toBe(403);
    expect(store.get(created.id)!.inputSnapshot.input.horizon).toBe(DEMO_PROJECT.horizon);
  });

  it("saves changes with the token, recalculated on the server", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const input = { ...DEMO_PROJECT, horizon: "2075" as const };
    const res = await api.put(created.id, { input, appliedHazards: [] }, created.editToken);
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.result).toEqual(JSON.parse(JSON.stringify(calculateSnapshot(input, [], LIVE.data))));
    expect(data.appliedHazards).toEqual([]);
  });

  it("422 with the form's messages for invalid input; the stored project is unchanged", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const before = structuredClone(store.get(created.id)!);
    const bad = { input: { ...DEMO_PROJECT, projectName: "", horizon: "2999" }, appliedHazards: [] };
    const res = await api.put(created.id, bad, created.editToken);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.fields).toMatchObject({
      projectName: "Enter a project name.",
      horizon: "Select an assessment horizon.",
    });
    expect(store.get(created.id)).toEqual(before);
  });

  it("deletes with the token; the link then answers 404", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const res = await api.del(created.id, created.editToken);
    expect(res.status).toBe(204);
    expect((await api.get(created.id)).status).toBe(404);
  });
});

describe("accounts (ticket 13)", () => {
  beforeEach(() => {
    accountsOn = true;
  });

  it("saving needs a signed-in user: 401, and nothing is written", async () => {
    const api = await routes();
    const res = await api.post(SAVE);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
    expect(store.size).toBe(0);
  });

  it("production never falls back to anonymous saves when accounts aren't configured: 503", async () => {
    accountsOn = false;
    vi.stubEnv("APP_ENV", "production");
    const api = await routes();
    expect((await api.post(SAVE)).status).toBe(503);
    expect(store.size).toBe(0);
  });

  it("a signed-in save belongs to the account and has no edit token", async () => {
    viewer = ALICE;
    const api = await routes();
    const res = await api.post(SAVE);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(contract("POST", "/api/v1/projects")[201].body!.safeParse(body).success).toBe(true);
    expect(body.data.editToken).toBeNull();
    expect(body.data.ownedByYou).toBe(true);
    expect(store.get(body.data.id)!.project).toMatchObject({ ownerId: ALICE.id, editTokenHash: null });
  });

  it("the owner can view, change and delete their project", async () => {
    viewer = ALICE;
    const api = await routes();
    const { data } = await (await api.post(SAVE)).json();
    const got = await api.get(data.id);
    expect(got.status).toBe(200);
    expect((await got.json()).data.ownedByYou).toBe(true);
    const put = await api.put(data.id, { input: { ...DEMO_PROJECT, horizon: "2075" }, appliedHazards: [] });
    expect(put.status).toBe(200);
    expect((await api.del(data.id)).status).toBe(204);
    expect(store.size).toBe(0);
  });

  it.each([
    ["another user", BOB],
    ["someone signed out", null],
  ])("%s gets 404 for every action on an owned project, the same as an unknown id; nothing changes", async (_n, who) => {
    viewer = ALICE;
    const api = await routes();
    const { data } = await (await api.post(SAVE)).json();
    viewer = who;
    const unknown = await (await api.get("00000000-0000-4000-8000-999999999999")).json();
    for (const res of [
      await api.get(data.id),
      await api.put(data.id, { input: { ...DEMO_PROJECT, horizon: "2075" }, appliedHazards: [] }),
      await api.del(data.id),
    ]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(unknown);
    }
    expect(store.get(data.id)!.inputSnapshot.input.horizon).toBe(DEMO_PROJECT.horizon);
  });

  it("an edit token can't change an owned project", async () => {
    accountsOn = false;
    const api = await routes();
    const anon = (await (await api.post(SAVE)).json()).data;
    accountsOn = true;
    viewer = ALICE;
    expect((await api.claim(anon.id, anon.editToken)).status).toBe(200);
    viewer = null;
    expect((await api.put(anon.id, SAVE, anon.editToken)).status).toBe(404);
    expect((await api.del(anon.id, anon.editToken)).status).toBe(404);
    expect(store.has(anon.id)).toBe(true);
  });

  it("anonymous projects saved before accounts keep working by link and edit token", async () => {
    accountsOn = false;
    const api = await routes();
    const anon = (await (await api.post(SAVE)).json()).data;
    accountsOn = true;
    expect((await api.get(anon.id)).status).toBe(200);
    expect((await api.put(anon.id, SAVE, anon.editToken)).status).toBe(200);
  });
});

describe("POST /api/v1/projects/{id}/claim (ticket 13)", () => {
  async function anonymousProject() {
    accountsOn = false;
    const api = await routes();
    const anon = (await (await api.post(SAVE)).json()).data;
    accountsOn = true;
    return { api, anon };
  }

  it("moves an anonymous project into the account; the token then stops working", async () => {
    const { api, anon } = await anonymousProject();
    viewer = ALICE;
    const res = await api.claim(anon.id, anon.editToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(contract("POST", "/api/v1/projects/{id}/claim")[200].body!.safeParse(body).success).toBe(true);
    expect(body.data.ownedByYou).toBe(true);
    expect(store.get(anon.id)!.project).toMatchObject({ ownerId: ALICE.id, editTokenHash: null });
    // Claiming again is a no-op.
    expect((await api.claim(anon.id, anon.editToken)).status).toBe(200);
  });

  it("401 when signed out", async () => {
    const { api, anon } = await anonymousProject();
    expect((await api.claim(anon.id, anon.editToken)).status).toBe(401);
    expect(store.get(anon.id)!.project.ownerId).toBeNull();
  });

  it("403 without the edit token or with a wrong one", async () => {
    const { api, anon } = await anonymousProject();
    viewer = ALICE;
    expect((await api.claim(anon.id)).status).toBe(403);
    expect((await api.claim(anon.id, "A".repeat(43))).status).toBe(403);
    expect(store.get(anon.id)!.project.ownerId).toBeNull();
  });

  it("404 for another account's project or an unknown id", async () => {
    const { api, anon } = await anonymousProject();
    viewer = ALICE;
    await api.claim(anon.id, anon.editToken);
    viewer = BOB;
    expect((await api.claim(anon.id, anon.editToken)).status).toBe(404);
    expect((await api.claim("00000000-0000-4000-8000-999999999999", anon.editToken)).status).toBe(404);
    expect(store.get(anon.id)!.project.ownerId).toBe(ALICE.id);
  });
});

describe("DELETE /api/v1/account (ticket 13)", () => {
  beforeEach(() => {
    accountsOn = true;
  });

  it("deletes the account, then only that user's projects", async () => {
    viewer = BOB;
    const api = await routes();
    const bobs = (await (await api.post(SAVE)).json()).data;
    viewer = ALICE;
    await api.post(SAVE);
    await api.post(SAVE);
    const res = await api.deleteAccount();
    expect(res.status).toBe(204);
    expect(deleteUser).toHaveBeenCalledOnce();
    expect([...store.keys()]).toEqual([bobs.id]);
  });

  it("401 when signed out; nothing is deleted", async () => {
    viewer = ALICE;
    const api = await routes();
    await api.post(SAVE);
    viewer = null;
    expect((await api.deleteAccount()).status).toBe(401);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(store.size).toBe(1);
  });

  it("asks for a fresh sign-in when Neon Auth says the session is too old (400 SESSION_EXPIRED)", async () => {
    viewer = ALICE;
    const api = await routes();
    deleteUser.mockResolvedValueOnce({ data: {}, error: { status: 400, code: "SESSION_EXPIRED" } } as never);
    expect((await api.deleteAccount()).status).toBe(401);
  });

  it("keeps the projects when Neon Auth refuses (e.g. the sign-in is too old)", async () => {
    viewer = ALICE;
    const api = await routes();
    await api.post(SAVE);
    deleteUser.mockResolvedValueOnce({ data: {}, error: { status: 401 } } as never);
    const res = await api.deleteAccount();
    expect(res.status).toBe(401);
    expect(store.size).toBe(1);
  });
});

describe("GET /api/v1/projects (ticket 14)", () => {
  beforeEach(() => {
    accountsOn = true;
  });

  it("lists only the signed-in user's own projects, never anonymous or other users' ones", async () => {
    const api = await routes();
    accountsOn = false;
    await api.post(SAVE); // anonymous
    accountsOn = true;
    viewer = BOB;
    await api.post(SAVE);
    viewer = ALICE;
    const mine = (await (await api.post(SAVE)).json()).data;
    const res = await api.list();
    expect(res.status).toBe(200);
    const body = await res.clone().json();
    expect(contract("GET", "/api/v1/projects")[200].body!.safeParse(body).success).toBe(true);
    expect(body.data.items.map((p: { id: string }) => p.id)).toEqual([mine.id]);
    expect(body.data).toMatchObject({ page: 1, pageSize: 20, total: 1, liveDatasetVersion: LIVE.version });
    expect(body.data.items[0].overall).toEqual(mine.result.assessment.overall);
    expect(JSON.stringify(body)).not.toMatch(/ownerId|editToken|owner_id/);
  });

  it("401 when signed out", async () => {
    const api = await routes();
    const res = await api.list();
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  it.each([
    ["?sort=newest"],
    ["?page=0"],
    ["?page=abc"],
    ["?pageSize=51"],
    ["?pageSize=-1"],
    ["?owner=someone"],
  ])("400 for a bad query (%s)", async (query) => {
    viewer = ALICE;
    const api = await routes();
    expect((await api.list(query)).status).toBe(400);
  });

  it("pages with page and pageSize", async () => {
    viewer = ALICE;
    const api = await routes();
    for (let i = 0; i < 3; i++) await api.post(SAVE);
    const body = (await (await api.list("?sort=name&page=2&pageSize=2")).json()).data;
    expect(body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(body.items).toHaveLength(1);
  });
});

describe("PATCH /api/v1/projects/{id}: rename (ticket 14)", () => {
  beforeEach(() => {
    accountsOn = true;
  });

  it("renames your own project without recalculating it", async () => {
    viewer = ALICE;
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const res = await api.rename(created.id, { name: "  Annex B  " });
    expect(res.status).toBe(200);
    const body = await res.clone().json();
    expect(contract("PATCH", "/api/v1/projects/{id}")[200].body!.safeParse(body).success).toBe(true);
    expect(body.data.input.projectName).toBe("Annex B");
    expect(body.data.result.assessment.input.projectName).toBe("Annex B");
    expect(body.data.savedAt).toBe(created.savedAt);
    expect(body.data.result.assessment.overall).toEqual(created.result.assessment.overall);
  });

  it("404 for another user's project; nothing changes", async () => {
    viewer = BOB;
    const api = await routes();
    const bobs = (await (await api.post(SAVE)).json()).data;
    viewer = ALICE;
    expect((await api.rename(bobs.id, { name: "Mine now" })).status).toBe(404);
    expect(store.get(bobs.id)!.project.name).toBe(DEMO_PROJECT.projectName);
  });

  it("anonymous project: needs its edit token (403 without)", async () => {
    const api = await routes();
    accountsOn = false;
    const anon = (await (await api.post(SAVE)).json()).data;
    expect((await api.rename(anon.id, { name: "X" })).status).toBe(403);
    expect((await api.rename(anon.id, { name: "X" }, anon.editToken)).status).toBe(200);
  });

  it.each([
    ["an empty name", { name: "   " }, 422],
    ["a name over 100 characters", { name: "a".repeat(101) }, 422],
    ["a name that is not text", { name: 7 }, 422],
    ["another field", { name: "X", ownerId: "me" }, 400],
  ])("rejects %s", async (_case, body, status) => {
    viewer = ALICE;
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const res = await api.rename(created.id, body);
    expect(res.status).toBe(status);
    if (status === 422) expect((await res.json()).error.fields).toHaveProperty("name");
    expect(store.get(created.id)!.project.name).toBe(DEMO_PROJECT.projectName);
  });
});

describe("POST /api/v1/projects/{id}/duplicate (ticket 14)", () => {
  beforeEach(() => {
    accountsOn = true;
  });

  it("copies your own project and its stored result as \"Copy of …\"", async () => {
    viewer = ALICE;
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const res = await api.duplicate(created.id);
    expect(res.status).toBe(201);
    const body = await res.clone().json();
    expect(contract("POST", "/api/v1/projects/{id}/duplicate")[201].body!.safeParse(body).success).toBe(true);
    expect(body.data.id).not.toBe(created.id);
    expect(body.data.input.projectName).toBe(`Copy of ${DEMO_PROJECT.projectName}`);
    expect(body.data.ownedByYou).toBe(true);
    expect(body.data.savedAt).toBe(created.savedAt);
    expect(body.data.result.assessment.hazards).toEqual(created.result.assessment.hazards);
    expect(store.size).toBe(2);
  });

  it("404 for another user's project or an anonymous one; 401 signed out", async () => {
    const api = await routes();
    accountsOn = false;
    const anon = (await (await api.post(SAVE)).json()).data;
    accountsOn = true;
    viewer = BOB;
    const bobs = (await (await api.post(SAVE)).json()).data;
    viewer = ALICE;
    expect((await api.duplicate(bobs.id)).status).toBe(404);
    expect((await api.duplicate(anon.id)).status).toBe(404);
    viewer = null;
    expect((await api.duplicate(bobs.id)).status).toBe(401);
    expect(store.size).toBe(2);
  });
});

describe("copyName (ticket 14)", () => {
  it("stays within the name limit without splitting an emoji", async () => {
    const { copyName } = await vi.importActual<typeof import("@/lib/server/projects")>("@/lib/server/projects");
    expect(copyName("Annex")).toBe("Copy of Annex");
    const name = copyName(`${"a".repeat(91)}🏥🏥`);
    expect(name.length).toBeLessThanOrEqual(100);
    expect(name).toBe(`Copy of ${"a".repeat(91)}`);
    expect(name).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

// Ticket 05, criterion 3: every endpoint that writes project input answers
// invalid input with 422 and per-field errors from the shared schema, and
// writes nothing. Adding a write route means adding it here.
describe("invalid input to any write endpoint: 422, per-field errors, nothing written (ticket 05)", () => {
  const BAD_INPUT = {
    ...DEMO_PROJECT,
    projectName: " ",
    designLifespan: 0,
    characteristics: { ...DEMO_PROJECT.characteristics, thermalEnvelope: "not-an-option" },
  };

  type Api = Awaited<ReturnType<typeof routes>>;
  const cases: [string, (api: Api, id: string, token: string) => Response | Promise<Response>, Record<string, string>][] = [
    [
      "POST /api/v1/projects",
      (api) => api.post({ input: BAD_INPUT, appliedHazards: [] }),
      {
        projectName: "Enter a project name.",
        designLifespan: "Select a design lifespan.",
        thermalEnvelope: "Select a value for thermal envelope.",
      },
    ],
    [
      "PUT /api/v1/projects/{id}",
      (api, id, token) => api.put(id, { input: BAD_INPUT, appliedHazards: [] }, token),
      {
        projectName: "Enter a project name.",
        designLifespan: "Select a design lifespan.",
        thermalEnvelope: "Select a value for thermal envelope.",
      },
    ],
    ["PATCH /api/v1/projects/{id}", (api, id, token) => api.rename(id, { name: "" }, token), { name: "Enter a project name." }],
  ];

  it.each(cases)("%s", async (_endpoint, send, fields) => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const snapshot = structuredClone([...store.entries()]);

    const res = await send(api, created.id, created.editToken);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.fields).toEqual(fields);
    expect([...store.entries()]).toEqual(snapshot);
  });
});

describe("POST and PUT refuse input before writing (ticket 05)", () => {
  /** The live version no longer offers the demo's thermal envelope option; the bundled copy still does. */
  function liveWithoutDemoEnvelope() {
    const vulnerability = structuredClone(vulnerabilityRules);
    const envelope = vulnerability.characteristics.find((c) => c.id === "thermalEnvelope")!;
    const removed = DEMO_PROJECT.characteristics.thermalEnvelope;
    expect(envelope.options.some((o) => o.id === removed)).toBe(true);
    envelope.options = envelope.options.filter((o) => o.id !== removed);
    return { ...LIVE, data: { ...LIVE.data, vulnerability } };
  }

  it("POST: 422 for an option the bundled data has but the live dataset does not; nothing is written", async () => {
    live = liveWithoutDemoEnvelope();
    const api = await routes();
    const res = await api.post(SAVE);
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ thermalEnvelope: "Select a value for thermal envelope." });
    expect(store.size).toBe(0);
  });

  it("PUT: 422 for an option the live dataset no longer has; the saved project is unchanged", async () => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const before = structuredClone(store.get(created.id)!);
    live = liveWithoutDemoEnvelope();
    const res = await api.put(created.id, SAVE, created.editToken);
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toEqual({ thermalEnvelope: "Select a value for thermal envelope." });
    expect(store.get(created.id)).toEqual(before);
  });

  const malformed = [
    ["malformed JSON", "{ not json", "application/json", 400],
    ["a body that is not an object", "[1, 2]", "application/json", 400],
    ["a content type other than JSON", JSON.stringify(SAVE), "text/plain", 415],
    ["a body over the size limit", JSON.stringify({ ...SAVE, pad: "x".repeat(MAX_JSON_BODY_BYTES) }), "application/json", 413],
  ] as const;

  it.each(malformed)("POST: %s is refused (%i) and nothing is written", async (_name, body, contentType, status) => {
    const api = await routes();
    const res = await api.rawSave("POST", body, contentType);
    expect(res.status).toBe(status);
    expect(store.size).toBe(0);
  });

  it.each(malformed)("PUT: %s is refused (%i); the saved project is unchanged", async (_name, body, contentType, status) => {
    const api = await routes();
    const created = (await (await api.post(SAVE)).json()).data;
    const before = structuredClone(store.get(created.id)!);
    const res = await api.rawSave("PUT", body, contentType, created.id, created.editToken);
    expect(res.status).toBe(status);
    expect(store.get(created.id)).toEqual(before);
  });
});
