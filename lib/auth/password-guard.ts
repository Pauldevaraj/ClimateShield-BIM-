/**
 * Server-only: the 12-character password rule for requests to the Neon Auth
 * proxy (app/api/auth/[...path]/route.ts), whatever sent them.
 */
import { passwordProblem } from "@/lib/auth/password";
import { apiError } from "@/lib/server/api-response";

/** The routes that set a password, and the body field that carries it. */
const PASSWORD_FIELDS: Record<string, string> = {
  "sign-up/email": "password",
  "reset-password": "newPassword",
  "change-password": "newPassword",
};

/** The request to forward, or a 422 if it sets a password that breaks the rule. */
export async function checkPassword(request: Request, path: string[]): Promise<Request | Response> {
  const field = request.method === "POST" ? PASSWORD_FIELDS[path.join("/")] : undefined;
  if (!field) return request;
  const text = await request.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const password = body && typeof body === "object" ? (body as Record<string, unknown>)[field] : undefined;
  const problem = typeof password === "string" ? passwordProblem(password) : "Enter a password.";
  if (problem) return apiError(422, "validation_failed", problem, { password: problem });
  return new Request(request, { body: text });
}

