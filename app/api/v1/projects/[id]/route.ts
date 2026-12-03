import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { findDatasetVersion, getLiveVersionInfo, loadDatasetVersion } from "@/lib/server/datasets";
import { parseProjectId, PROJECT_NOT_FOUND_MESSAGE, requireEditToken } from "@/lib/server/project-access";
import { liveDataset } from "@/lib/server/project-input";
import { deleteProject, findProject, toSavedProject, updateProject, type StoredProject } from "@/lib/server/projects";
import { readSaveRequest } from "@/lib/server/save-request";

export const dynamic = "force-dynamic";

interface Context {
  params: Promise<{ id: string }>;
}

const notFound = () => apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE);

async function load(context: Context): Promise<{ id: string; stored: StoredProject } | Response> {
  const id = parseProjectId((await context.params).id);
  if (!id.ok) return id.response;
  const stored = await findProject(getDb(), id.value);
  return stored ? { id: id.value, stored } : notFound();
}

/** The disclaimer of the dataset version the result was calculated with. */
async function disclaimerFor(version: string): Promise<string> {
  const db = getDb();
  const info = await findDatasetVersion(db, version);
  const loaded = info ? await loadDatasetVersion(db, info.id) : null;
  if (!loaded) throw new Error(`dataset version ${version} of a saved project is missing`);
  return loaded.data.climate.meta.disclaimer;
}

/** GET /api/v1/projects/{id}: anyone with the link can view a saved project and its stored result. */
export const GET = withErrorHandling(async (_request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const live = await getLiveVersionInfo(getDb());
  return ok(
    toSavedProject(found.stored, {
      liveDatasetVersion: live?.version ?? null,
      disclaimer: await disclaimerFor(found.stored.datasetVersion),
    }),
  );
});

/** PUT /api/v1/projects/{id}: save changes with the project's edit token. Recalculates with the live dataset. */
export const PUT = withErrorHandling(async (request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const allowed = requireEditToken(request, found.stored.project);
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
    toSavedProject(stored, { liveDatasetVersion: live.value.version, disclaimer: live.value.data.climate.meta.disclaimer }),
  );
});

/** DELETE /api/v1/projects/{id}: delete with the project's edit token. */
export const DELETE = withErrorHandling(async (request: Request, context: Context) => {
  const found = await load(context);
  if (found instanceof Response) return found;
  const allowed = requireEditToken(request, found.stored.project);
  if (!allowed.ok) return allowed.response;
  await deleteProject(getDb(), found.id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
