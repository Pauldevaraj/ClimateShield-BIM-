import { apiError, withErrorHandling } from "@/lib/server/api-response";
import { getAuth } from "@/lib/auth/server";
import { getDb } from "@/lib/server/db";
import { describeError, log } from "@/lib/server/log";
import { signInRequired } from "@/lib/server/project-access";
import { deleteProjectsOf } from "@/lib/server/projects";
import { currentUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * Better Auth refuses to delete an account on a session that is too old: 401
 * or 403, or 400 with a SESSION_EXPIRED / fresh-session code. Those ask the
 * user to sign in again; anything else is a temporary failure.
 */
function needsFreshSignIn(error: { status?: number; code?: string | null }): boolean {
  if (error.status === 401 || error.status === 403) return true;
  return error.status === 400 && /session|fresh/i.test(error.code ?? "");
}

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
    return needsFreshSignIn(error)
      ? apiError(401, "unauthorized", "Sign in again, then delete your account.")
      : apiError(503, "service_unavailable", "Your account couldn't be deleted right now. Try again in a moment.");
  }

  try {
    const deleted = await deleteProjectsOf(getDb(), user.id);
    log("info", "account deleted", { projectsDeleted: deleted });
  } catch (err) {
    log("error", "account deleted; projects left for the retention job", describeError(err));
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
