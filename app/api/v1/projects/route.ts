import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { getConfig } from "@/lib/server/config";
import { log } from "@/lib/server/log";
import { getDb } from "@/lib/server/db";
import { liveDataset } from "@/lib/server/project-input";
import { authConfigured } from "@/lib/auth/server";
import { signInRequired } from "@/lib/server/project-access";
import { createProject, findProject, toSavedProject } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";
import { readSaveRequest } from "@/lib/server/save-request";
import type { CreatedProject } from "@/lib/project-api";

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
 *
 * There is deliberately no GET here: projects are never listed (the owner's
 * list is ticket 14).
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
