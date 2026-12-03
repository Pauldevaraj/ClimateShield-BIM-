import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getConfig } from "@/lib/server/config";
import { log } from "@/lib/server/log";
import { getDb } from "@/lib/server/db";
import { liveDataset } from "@/lib/server/project-input";
import { authConfigured } from "@/lib/auth/server";
import { signInRequired } from "@/lib/server/project-access";
import { getLiveVersionInfo } from "@/lib/server/datasets";
import { createProject, findProject, listProjects, toSavedProject } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";
import { readSaveRequest } from "@/lib/server/save-request";
import { PROJECT_LIST_MAX_PAGE_SIZE, PROJECT_SORTS, type CreatedProject, type ProjectList, type ProjectSort } from "@/lib/project-api";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/projects: save a new project (ticket 07).
 *
 * Validates the input against the live dataset (readProjectInput, via
 * readSaveRequest), calculates the result on the server with that dataset and
 * stores both.
 *
 * Accounts (ticket 13): where accounts are configured, saving needs a
 * signed-in user (401 otherwise) and the project belongs to that account.
 * Without accounts configured, the save is anonymous and returns its edit
 * token, once.
 */
export const POST = withErrorHandling(async (request: Request) => {
  // Production must never fall back to anonymous saves because a variable is missing.
  if (!authConfigured() && getConfig().appEnv === "production") {
    log("error", "accounts are not configured in production; saving refused");
    return apiError(503, "service_unavailable", "Saving is unavailable right now. Try again later.");
  }
  const user = authConfigured() ? await currentUser() : null;
  if (authConfigured() && !user) return signInRequired();
  const db = getDb();
  const live = await liveDataset(db);
  if (!live.ok) return live.response;
  const snapshot = await readSaveRequest(request, live.value);
  if (!snapshot.ok) return snapshot.response;

  const { id, editToken } = await createProject(db, snapshot.value, live.value, user?.id ?? null);
  const stored = await findProject(db, id);
  if (!stored) throw new Error("saved project could not be read back");
  const body: CreatedProject = {
    ...toSavedProject(stored, {
      liveDatasetVersion: live.value.version,
      disclaimer: live.value.data.climate.meta.disclaimer,
      viewerId: user?.id ?? null,
    }),
    editToken,
  };
  return ok(body, { status: 201, headers: { Location: `/api/v1/projects/${id}` } });
});

const LIST_SIGN_IN_MESSAGE = "Sign in to see your projects.";
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE = 1000;

function positiveInt(raw: string | null, fallback: number, max: number): number | null {
  if (raw === null) return fallback;
  if (!/^[1-9][0-9]{0,5}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= max ? n : null;
}

/**
 * GET /api/v1/projects (ticket 14): one page of the signed-in user's own
 * projects with each one's newest result. Signed out: 401. Anonymous projects
 * and other users' projects are never listed.
 *
 * Query: `sort` = assessed (newest first, default) | name | priority (highest
 * first); `page` from 1; `pageSize` 1–50 (default 20). Anything else: 400.
 */
export const GET = withErrorHandling(async (request: Request) => {
  const user = await currentUser();
  if (!user) return signInRequired(LIST_SIGN_IN_MESSAGE);

  const params = new URL(request.url).searchParams;
  const unknown = [...params.keys()].find((k) => !["sort", "page", "pageSize"].includes(k));
  if (unknown) return apiError(400, "bad_request", `Unknown query parameter: ${unknown.slice(0, 40)}.`);
  const sort = params.get("sort") ?? "assessed";
  if (!(PROJECT_SORTS as readonly string[]).includes(sort)) {
    return apiError(400, "bad_request", `sort must be one of: ${PROJECT_SORTS.join(", ")}.`);
  }
  const page = positiveInt(params.get("page"), 1, MAX_PAGE);
  if (page === null) return apiError(400, "bad_request", `page must be a whole number from 1 to ${MAX_PAGE}.`);
  const pageSize = positiveInt(params.get("pageSize"), DEFAULT_PAGE_SIZE, PROJECT_LIST_MAX_PAGE_SIZE);
  if (pageSize === null) {
    return apiError(400, "bad_request", `pageSize must be a whole number from 1 to ${PROJECT_LIST_MAX_PAGE_SIZE}.`);
  }

  const db = getDb();
  const [{ items, total }, live] = await Promise.all([
    listProjects(db, user.id, { sort: sort as ProjectSort, page, pageSize }),
    getLiveVersionInfo(db),
  ]);
  const body: ProjectList = { items, page, pageSize, total, liveDatasetVersion: live?.version ?? null };
  return ok(body, { headers: { "Cache-Control": "private, no-store" } });
});
