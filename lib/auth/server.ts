/**
 * Neon Auth on the server (ticket 13, architecture §16.3).
 *
 * Server-only. Created on first use, so pages and tests that never touch
 * accounts don't need the variables. Needs:
 *   NEON_AUTH_BASE_URL       the Auth URL of the branch this deployment uses
 *   NEON_AUTH_COOKIE_SECRET  32+ random characters (openssl rand -base64 32)
 *
 * Passwords and sessions live in Neon Auth (neon_auth schema); this app never
 * sees or stores a password. The session cookie is HTTP-only and SameSite=strict.
 */
import type { createNeonAuth } from "@neon/auth/next/server";

type NeonAuth = ReturnType<typeof createNeonAuth>;

let cached: Promise<NeonAuth> | undefined;

/** True when this deployment has accounts turned on. */
export function authConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL?.trim() && (process.env.NEON_AUTH_COOKIE_SECRET?.trim().length ?? 0) >= 32);
}

/**
 * The Neon Auth server instance. Throws if accounts are not configured. The
 * SDK is loaded on first use, so routes that never touch accounts don't load it.
 */
export function getAuth(): Promise<NeonAuth> {
  if (!authConfigured()) {
    throw new Error("Accounts are not configured: set NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET (32+ characters).");
  }
  cached ??= import("@neon/auth/next/server").then(({ createNeonAuth }) =>
    createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!.trim(),
      cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET!.trim() },
    }),
  );
  return cached;
}
