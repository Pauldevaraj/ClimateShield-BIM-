import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { getLiveVersionInfo } from "@/lib/server/datasets";
import { disclaimerFor } from "@/lib/server/project-disclaimer";
import { canView, parseProjectId, PROJECT_NOT_FOUND_MESSAGE, requireChangeRight } from "@/lib/server/project-access";
import { liveDataset, validationFailed } from "@/lib/server/project-input";
import { readJsonBody } from "@/lib/server/json-body";
import { PROJECT_NAME_MAX_LENGTH, VALIDATION_MESSAGES } from "@/lib/schema";
import {
  deleteProject,
  findProject,
  renameProject,
  toSavedProject,
  updateProject,
  type StoredProject,
} from "@/lib/server/projects";
import { readSaveRequest } from "@/lib/server/save-request";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface Context {
  params: Promise<{ id: string }>;
}

const notFound = () => apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE);

interface Found {
  id: string;
  stored: StoredProject;
  viewerId: string | null;
}

/** The project, if the viewer may see it; someone else's project is a 404 like an unknown id. */
async function load(context: Context): Promise<Found | Response> {
  const id = parseProjectId((await context.params).id);
  if (!id.ok) return id.response;
  const stored = await findProject(getDb(), id.value);
  if (!stored) return notFound();
  const viewerId = stored.project.ownerId === null ? null : ((await currentUser())?.id ?? null);
  return canView(stored.project, viewerId) ? { id: id.value, stored, viewerId } : notFound();
}

/**
 * GET /api/v1/projects/{id}: a saved project and its stored result. Anonymous
 * projects: anyone with the link. Owned projects: their owner only.
 */
export const GET = withErrorHandling(async (_request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const live = await getLiveVersionInfo(getDb());
  return ok(
    toSavedProject(found.stored, {
      liveDatasetVersion: live?.version ?? null,
      disclaimer: await disclaimerFor(getDb(), found.stored.datasetVersion),
      viewerId: found.viewerId,
    }),
  );
});

/** PUT /api/v1/projects/{id}: save changes (owner, or the edit token of an anonymous project). Recalculates with the live dataset. */
export const PUT = withErrorHandling(async (request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const allowed = requireChangeRight(request, found.stored.project, found.viewerId);
  if (!allowed.ok) return allowed.response;

  const db = getDb();
  const live = await liveDataset(db);
  if (!live.ok) return live.response;
  const snapshot = await readSaveRequest(request, live.value);
  if (!snapshot.ok) return snapshot.response;

  await updateProject(db, found.id, snapshot.value, live.value);
  const stored = await findProject(db, found.id);
  if (!stored) return notFound();
  return ok(
    toSavedProject(stored, {
      liveDatasetVersion: live.value.version,
      disclaimer: live.value.data.climate.meta.disclaimer,
      viewerId: found.viewerId,
    }),
  );
});

/** DELETE /api/v1/projects/{id}: delete (owner, or the edit token of an anonymous project). */
export const DELETE = withErrorHandling(async (request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const allowed = requireChangeRight(request, found.stored.project, found.viewerId);
  if (!allowed.ok) return allowed.response;
  await deleteProject(getDb(), found.id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});

/**
 * PATCH /api/v1/projects/{id} (ticket 14): rename, with `{ "name": "…" }` and
 * nothing else. Same rights as PUT. Only the name changes: the stored result
 * is not recalculated and "last assessed" stays as it was. The name follows
 * the form's rule (trimmed, 1–100 characters); a bad one gets 422.
 */
export const PATCH = withErrorHandling(async (request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const allowed = requireChangeRight(request, found.stored.project, found.viewerId);
  if (!allowed.ok) return allowed.response;

  const body = await readJsonBody(request, { maxBytes: 1024, allowedFields: ["name"] });
  if (!body.ok) return body.response;
  const name = typeof body.value.name === "string" ? body.value.name.trim() : "";
  const problem =
    name === ""
      ? VALIDATION_MESSAGES.projectNameMissing
      : name.length > PROJECT_NAME_MAX_LENGTH
        ? VALIDATION_MESSAGES.projectNameTooLong
        : null;
  if (problem) {
    return validationFailed({ name: problem });
  }

  const db = getDb();
  await renameProject(db, found.id, name);
  const stored = await findProject(db, found.id);
  if (!stored) return notFound();
  const live = await getLiveVersionInfo(db);
  return ok(
    toSavedProject(stored, {
      liveDatasetVersion: live?.version ?? null,
      disclaimer: await disclaimerFor(db, stored.datasetVersion),
      viewerId: found.viewerId,
    }),
  );
});
