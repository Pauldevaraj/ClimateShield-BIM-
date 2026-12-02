/**
 * Shared JSON envelope for every `/api/v1` response.
 *
 *   success: { data: T }
 *   failure: { error: { code, message, fields? } }
 *
 * Errors never carry stack traces, SQL or internal ids: unexpected exceptions
 * are logged on the server and the client gets a generic 500.
 */

export type ApiErrorCode =
  | "bad_request"
  | "forbidden"
  | "not_found"
  | "method_not_allowed"
  | "payload_too_large"
  | "unsupported_media_type"
  | "validation_failed"
  | "internal_error"
  | "service_unavailable";

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  /** Per-field messages, e.g. for 422 validation errors. */
  fields?: Record<string, string>;
}

export interface ApiSuccess<T> {
  data: T;
}

export interface ApiFailure {
  error: ApiErrorBody;
}

const BASE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function withBaseHeaders(init?: ResponseInit): ResponseInit {
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(BASE_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return { ...init, headers };
}

export function ok<T>(data: T, init?: ResponseInit): Response {
  const body: ApiSuccess<T> = { data };
  return Response.json(body, withBaseHeaders({ status: 200, ...init }));
}

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  fields?: Record<string, string>,
  init?: ResponseInit,
): Response {
  const body: ApiFailure = { error: fields ? { code, message, fields } : { code, message } };
  return Response.json(body, withBaseHeaders({ ...init, status }));
}

export function notFound(message = "No such API endpoint."): Response {
  return apiError(404, "not_found", message);
}

type Handler<Args extends unknown[]> = (...args: Args) => Response | Promise<Response>;

/**
 * Wraps a route handler so any thrown error becomes a generic 500 envelope.
 * The real error is logged server-side (Vercel logs) and never sent to the client.
 */
export function withErrorHandling<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error("[api] unhandled error", error);
      return apiError(500, "internal_error", "Something went wrong on the server.");
    }
  };
}
