import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { getLiveVersionInfo } from "@/lib/server/datasets";
import { disclaimerFor } from "@/lib/server/project-disclaimer";
import { parseProjectId, PROJECT_NOT_FOUND_MESSAGE, signInRequired } from "@/lib/server/project-access";
import { duplicateProject, findProject, toSavedProject } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const notFound = () => apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE);

/**
 * POST /api/v1/projects/{id}/duplicate (ticket 14): copies one of your own
 * projects, with its newest stored result unchanged, as "Copy of …". No body.
 *
 * Signed out: 401. Anyone else's project, an anonymous project, or an unknown
 * id: 404 (an anonymous project is copied by opening it and saving a copy).
 * Answers 201 with the new project.
 */
export const POST = withErrorHandling(async (_request: Request, context: { params: Promise<{ id: string }> }) => {
  const user = await currentUser();
  if (!user) return signInRequired("Sign in to duplicate projects.");
  const id = parseProjectId((await context.params).id);
  if (!id.ok) return id.response;

  const db = getDb();
  const source = await findProject(db, id.value);
  if (!source || source.project.ownerId !== user.id) return notFound();

  const copyId = await duplicateProject(db, source, user.id);
  const copy = await findProject(db, copyId);
  if (!copy) throw new Error("duplicated project could not be read back");
  const live = await getLiveVersionInfo(db);
  return ok(
    toSavedProject(copy, {
      liveDatasetVersion: live?.version ?? null,
      disclaimer: await disclaimerFor(db, copy.datasetVersion),
      viewerId: user.id,
    }),
    { status: 201, headers: { Location: `/api/v1/projects/${copyId}` } },
  );
});
