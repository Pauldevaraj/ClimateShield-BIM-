/**
 * Who is signed in, for the API routes (ticket 13).
 *
 * Server-only. A single place the routes ask, so tests can replace it. Returns
 * null when nobody is signed in, when accounts are not configured, or when
 * Neon Auth can't be reached (the error is logged, never shown).
 */
import { authConfigured, getAuth } from "@/lib/auth/server";
import { describeError, log } from "@/lib/server/log";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

export async function currentUser(): Promise<SessionUser | null> {
  if (!authConfigured()) return null;
  try {
    const { data } = await (await getAuth()).getSession();
    const user = data?.user;
    return user ? { id: String(user.id), name: user.name ?? "", email: user.email ?? "" } : null;
  } catch (error) {
    log("warn", "session lookup failed", describeError(error));
    return null;
  }
}
