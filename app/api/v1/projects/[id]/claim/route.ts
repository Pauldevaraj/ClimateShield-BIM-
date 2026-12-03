import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { getLiveVersionInfo } from "@/lib/server/datasets";
import { disclaimerFor } from "@/lib/server/project-disclaimer";
import { parseProjectId, PROJECT_NOT_FOUND_MESSAGE, requireEditToken, signInRequired } from "@/lib/server/project-access";
import { claimProject, findProject, toSavedProject } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const notFound = () => apiError(404, "not_found", PROJECT_NOT_FOUND_MESSAGE);

/**
 * POST /api/v1/projects/{id}/claim (ticket 13): after signing in or up, the
 * browser moves each project it saved anonymously into the account, proving
 * it with that project's edit token. The token stops working afterwards.
 *
 * Signed out: 401. Wrong or missing token: 403. Someone else's project, or an
 * unknown id: 404. Claiming your own project again is a no-op (200).
 */
export const POST = withErrorHandling(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const user = await currentUser();
  if (!user) return signInRequired();
  const id = parseProjectId((await context.params).id);
  if (!id.ok) return id.response;

  const db = getDb();
  const stored = await findProject(db, id.value);
  if (!stored) return notFound();
  if (stored.project.ownerId !== null && stored.project.ownerId !== user.id) return notFound();
  if (stored.project.ownerId === null) {
    const allowed = requireEditToken(request, stored.project);
    if (!allowed.ok) return allowed.response;
    await claimProject(db, id.value, user.id);
  }

  const claimed = await findProject(db, id.value);
  if (!claimed || claimed.project.ownerId !== user.id) return notFound();
  const live = await getLiveVersionInfo(db);
  return ok(
    toSavedProject(claimed, {
      liveDatasetVersion: live?.version ?? null,
      disclaimer: await disclaimerFor(db, claimed.datasetVersion),
      viewerId: user.id,
    }),
  );
});
