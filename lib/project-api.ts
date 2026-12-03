/**
 * Saved projects (ticket 07): the shapes the API returns and the browser's
 * calls to it. Shared by the server routes, the screens and the tests.
 *
 * The browser keeps each project's edit token in localStorage (the "browser
 * key"): anyone with the link can view a project, only the browser that saved
 * it can change it. Accounts (#15) replace the key with sign-in.
 */
import type { ResultSnapshot } from "@/lib/snapshot";
import { HAZARD_IDS, type HazardId, type ProjectInput } from "@/lib/types";

export interface SavedProject {
  id: string;
  input: ProjectInput;
  appliedHazards: HazardId[];
  createdAt: string;
  /** When the latest result was calculated and stored. */
  savedAt: string;
  /** The dataset version the stored result was calculated with. */
  datasetVersion: string;
  /** The live dataset version now; differs from datasetVersion once a newer one is promoted. */
  liveDatasetVersion: string | null;
  /** The stored result, exactly as calculated on the server when saved. */
  result: ResultSnapshot;
  /** The dataset's synthetic-data disclaimer. */
  disclaimer: string;
  /** True when the signed-in viewer owns the project (ticket 13). Anonymous projects are never "yours" here; the browser key decides. */
  ownedByYou: boolean;
}

/**
 * POST /api/v1/projects: the new project. An anonymous save gets its edit
 * token here, once (never stored in clear); a project saved by a signed-in
 * user belongs to the account and has none.
 */
export interface CreatedProject extends SavedProject {
  editToken: string | null;
}

export interface SaveRequest {
  input: ProjectInput;
  appliedHazards: HazardId[];
}

/** Hazards with an applied intervention: unique hazard ids, any order. Missing means none. */
export function parseAppliedHazards(raw: unknown): { ok: true; value: HazardId[] } | { ok: false; message: string } {
  if (raw === undefined) return { ok: true, value: [] };
  const valid = (HAZARD_IDS as readonly unknown[]).includes.bind(HAZARD_IDS);
  if (!Array.isArray(raw) || raw.length > HAZARD_IDS.length || !raw.every(valid) || new Set(raw).size !== raw.length) {
    return { ok: false, message: "Applied interventions must be a list of different hazards." };
  }
  return { ok: true, value: HAZARD_IDS.filter((h) => raw.includes(h)) };
}

// ---------------------------------------------------------------------------
// Browser side
// ---------------------------------------------------------------------------

export type SaveFailure =
  | { kind: "validation"; fields: Record<string, string> }
  | { kind: "sign-in-required" }
  | { kind: "rate-limited" }
  | { kind: "forbidden" }
  | { kind: "not-found" }
  | { kind: "offline" }
  | { kind: "server"; reference: string | null };

export type ApiResult<T> = { ok: true; value: T } | { ok: false; failure: SaveFailure };

const TOKEN_KEY = (id: string) => `climateshield:edit-token:${id}`;

export function rememberEditToken(id: string, token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY(id), token);
  } catch {
    // Private mode or storage blocked: the project is saved but this browser can't edit it later.
  }
}

export function editTokenFor(id: string): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY(id));
  } catch {
    return null;
  }
}

export function forgetEditToken(id: string): void {
  try {
    localStorage.removeItem(TOKEN_KEY(id));
  } catch {
    // nothing to do
  }
}

async function failureFrom(res: Response): Promise<SaveFailure> {
  const reference = res.headers.get("x-request-id")?.replace(/^.*::/, "").slice(0, 8) || null;
  if (res.status === 429) return { kind: "rate-limited" };
  if (res.status === 401) return { kind: "sign-in-required" };
  if (res.status === 403) return { kind: "forbidden" };
  if (res.status === 404) return { kind: "not-found" };
  if (res.status === 422) {
    const body = await res.json().catch(() => null);
    return { kind: "validation", fields: body?.error?.fields ?? {} };
  }
  return { kind: "server", reference };
}

async function call<T>(url: string, init: RequestInit, parse: (res: Response) => Promise<T>): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { Accept: "application/json", ...init.headers } });
  } catch {
    return { ok: false, failure: { kind: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "server", reference: null } as SaveFailure };
  }
  if (!res.ok) return { ok: false, failure: await failureFrom(res) };
  return { ok: true, value: await parse(res) };
}

const json = <T>(res: Response) => res.json().then((body: { data: T }) => body.data);

export function createProject(body: SaveRequest): Promise<ApiResult<CreatedProject>> {
  return call(
    "/api/v1/projects",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    json<CreatedProject>,
  );
}

/** Saves changes. `token` is the browser key of an anonymous project; null for a project the signed-in user owns. */
export function updateProject(id: string, token: string | null, body: SaveRequest): Promise<ApiResult<SavedProject>> {
  return call(
    `/api/v1/projects/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    },
    json<SavedProject>,
  );
}

/**
 * After signing in or up: moves every project this browser saved anonymously
 * into the account (ticket 13). Each one is claimed with its own browser key;
 * a claimed project's key is forgotten. Returns how many were claimed.
 */
export async function claimAnonymousProjects(): Promise<number> {
  let claimed = 0;
  for (const [id, token] of storedEditTokens()) {
    const res = await call(
      `/api/v1/projects/${encodeURIComponent(id)}/claim`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      json<SavedProject>,
    );
    if (res.ok) {
      claimed++;
      forgetEditToken(id);
    } else if (res.failure.kind === "not-found" || res.failure.kind === "forbidden") {
      forgetEditToken(id);
    }
  }
  return claimed;
}

function storedEditTokens(): [string, string][] {
  try {
    const prefix = TOKEN_KEY("");
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => [k.slice(prefix.length), localStorage.getItem(k) ?? ""] as [string, string])
      .filter(([, token]) => token !== "");
  } catch {
    return [];
  }
}

export function fetchProject(id: string): Promise<ApiResult<SavedProject>> {
  return call(`/api/v1/projects/${encodeURIComponent(id)}`, { method: "GET", cache: "no-store" }, json<SavedProject>);
}

export function projectPath(id: string): string {
  return `/p/${id}`;
}
