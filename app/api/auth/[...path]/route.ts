import { notFound } from "@/lib/server/api-response";
import { authConfigured, getAuth } from "@/lib/auth/server";
import { checkPassword } from "@/lib/auth/password-guard";

/**
 * Neon Auth's API, proxied through this app so the session cookie is
 * first-party (ticket 13). Sign-up, sign-in, sign-out and password reset go
 * through here. Cross-origin writes are refused by proxy.ts before they
 * arrive. Without accounts configured this is a 404.
 *
 * Neon Auth itself accepts 8-character passwords; this proxy enforces the
 * approved 12-character minimum on sign-up and password reset, so the rule
 * holds even for requests that don't come from the forms.
 */
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const forward = (method: Method) => async (request: Request, ctx: Ctx) => {
  if (!authConfigured()) return notFound();
  const checked = await checkPassword(request, (await ctx.params).path);
  if (checked instanceof Response) return checked;
  return (await getAuth()).handler()[method](checked, ctx);
};

export const GET = forward("GET");
export const POST = forward("POST");
export const PUT = forward("PUT");
export const PATCH = forward("PATCH");
export const DELETE = forward("DELETE");
