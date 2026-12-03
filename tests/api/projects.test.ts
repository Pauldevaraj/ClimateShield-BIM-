// Saving and reopening projects (ticket 07): the routes, with the database
// replaced by an in-memory store. The real queries run in tests/api/api.db.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { climateDataset, interventionRules, vulnerabilityRules } from "@/lib/data";
import { DEMO_PROJECT } from "@/lib/demo-project";
import { calculateSnapshot, type InputSnapshot } from "@/lib/snapshot";
import { ENDPOINTS } from "@/lib/server/api-contract";
import type { LoadedDataset } from "@/lib/server/datasets";
import type { StoredProject } from "@/lib/server/projects";
import { hashEditToken } from "@/lib/server/project-access";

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
    savedAt: now,
    datasetVersion: dataset.version,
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
  const account = await import("@/app/api/v1/account/route");
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const json = (method: string, url: string, body: unknown, headers: Record<string, string> = {}) =>
    new Request(`http://localhost${url}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  return {
    post: (body: unknown) => collection.POST(json("POST", "/api/v1/projects", body)),
    get: (id: string) => item.GET(new Request(`http://localhost/api/v1/projects/${id}`), ctx(id)),
    put: (id: string, body: unknown, token?: string) =>
      item.PUT(json("PUT", `/api/v1/projects/${id}`, body, token ? { authorization: `Bearer ${token}` } : {}), ctx(id)),
    del: (id: string, token?: string) =>
      item.DELETE(
        new Request(`http://localhost/api/v1/projects/${id}`, {
          method: "DELETE",
          headers: token ? { authorization: `Bearer ${token}` } : {},
        }),
        ctx(id),
      ),
    claim: (id: string, token?: string) =>
      claimRoute.POST(
        new Request(`http://localhost/api/v1/projects/${id}/claim`, {
          method: "POST",
          headers: token ? { authorization: `Bearer ${token}` } : {},
        }),
        ctx(id),
      ),
    deleteAccount: () => account.DELETE(),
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
