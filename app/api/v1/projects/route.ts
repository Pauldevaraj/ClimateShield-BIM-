import { ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { liveDataset } from "@/lib/server/project-input";
import { createProject, findProject, toSavedProject } from "@/lib/server/projects";
import { readSaveRequest } from "@/lib/server/save-request";
import type { CreatedProject } from "@/lib/project-api";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/projects: save a new project (ticket 07).
 *
 * Validates the input against the live dataset (readProjectInput, via
 * readSaveRequest), calculates the result on the server with that dataset and
 * stores both. Returns the project with its edit token, once.
 *
 * There is deliberately no GET here: anonymous projects are never listed.
 */
export const POST = withErrorHandling(async (request: Request) => {
  const db = getDb();
  const live = await liveDataset(db);
  if (!live.ok) return live.response;
  const snapshot = await readSaveRequest(request, live.value);
  if (!snapshot.ok) return snapshot.response;

  const { id, editToken } = await createProject(db, snapshot.value, live.value);
  const stored = await findProject(db, id);
  if (!stored) throw new Error("saved project could not be read back");
  const body: CreatedProject = {
    ...toSavedProject(stored, {
      liveDatasetVersion: live.value.version,
      disclaimer: live.value.data.climate.meta.disclaimer,
    }),
    editToken,
  };
  return ok(body, { status: 201, headers: { Location: `/api/v1/projects/${id}` } });
});
