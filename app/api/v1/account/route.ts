import { apiError, withErrorHandling } from "@/lib/server/api-response";
import { getAuth } from "@/lib/auth/server";
import { getDb } from "@/lib/server/db";
import { describeError, log } from "@/lib/server/log";
import { signInRequired } from "@/lib/server/project-access";
import { deleteProjectsOf } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/v1/account (ticket 13, PDPA): deletes the signed-in user's
 * account in Neon Auth, then their projects. The account goes first so a
 * failure never leaves an account without its projects; if deleting the
 * projects fails after that, the daily retention job removes them (projects
 * whose owner no longer exists). The page asks the user to type DELETE first.
 */
export const DELETE = withErrorHandling(async () => {
  const user = await currentUser();
  if (!user) return signInRequired();

  const { error } = await (await getAuth()).deleteUser({});
  if (error) {
    log("warn", "account deletion refused by Neon Auth", { status: error.status, code: error.code });
    return apiError(
      error.status === 401 || error.status === 403 ? 401 : 503,
      error.status === 401 || error.status === 403 ? "unauthorized" : "service_unavailable",
      error.status === 401 || error.status === 403
        ? "Sign in again, then delete your account."
        : "Your account couldn't be deleted right now. Try again in a moment.",
    );
  }

  try {
    const deleted = await deleteProjectsOf(getDb(), user.id);
    log("info", "account deleted", { projectsDeleted: deleted });
  } catch (err) {
    log("error", "account deleted; projects left for the retention job", describeError(err));
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
