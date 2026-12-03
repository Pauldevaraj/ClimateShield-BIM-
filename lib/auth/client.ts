"use client";

/**
 * Neon Auth in the browser (ticket 13). Calls go to this app's own
 * /api/auth/* proxy, so the session cookie is first-party.
 */
import { createAuthClient } from "@neon/auth/next";

export const authClient = createAuthClient();
