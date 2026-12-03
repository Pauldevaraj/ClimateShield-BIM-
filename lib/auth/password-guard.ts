/**
 * Server-only: the 12-character password rule for requests to the Neon Auth
 * proxy (app/api/auth/[...path]/route.ts), whatever sent them.
 */
import { passwordProblem } from "@/lib/auth/password";
import { apiError } from "@/lib/server/api-response";
import { readJsonBody } from "@/lib/server/json-body";

/** Sign-up and reset bodies are a few hundred bytes; anything far larger is refused. */
const MAX_BODY_BYTES = 10_000;

/** The routes that set a password, and the body field that carries it. */
const PASSWORD_FIELDS: Record<string, string> = {
  "sign-up/email": "password",
  "reset-password": "newPassword",
  "change-password": "newPassword",
};

/** The request to forward, or a 422 if it sets a password that breaks the rule. */
export async function checkPassword(request: Request, path: string[]): Promise<Request | Response> {
  const field = request.method === "POST" ? PASSWORD_FIELDS[path.join("/").toLowerCase()] : undefined;
  if (!field) return request;
  // Read a copy through the shared body reader (ticket 20): stream-limited (413),
  // application/json only (415), a JSON object (400). The original body is
  // forwarded to Neon Auth byte for byte.
  const body = await readJsonBody(request.clone(), { maxBytes: MAX_BODY_BYTES });
  if (!body.ok) return body.response;
  const password = body.value[field];
  const problem = typeof password === "string" ? passwordProblem(password) : "Enter a password.";
  if (problem) return apiError(422, "validation_failed", problem, { password: problem });
  return request;
}

