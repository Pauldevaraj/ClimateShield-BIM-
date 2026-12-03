/**
 * Shared JSON envelope for every `/api/v1` response.
 *
 *   success: { data: T }
 *   failure: { error: { code, message, fields? } }
 *
 * Errors never carry stack traces, SQL or internal ids: unexpected exceptions
 * are logged on the server and the client gets a generic 500.
 */
import { describeError, log, pathOf, requestIdFor, runWithRequestId } from "@/lib/server/log";

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "method_not_allowed"
  | "payload_too_large"
  | "unsupported_media_type"
  | "validation_failed"
  | "payload_too_large"
  | "unsupported_media_type"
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

/** Same response with the request id header added (headers of some responses are read-only). */
function withRequestId(res: Response, requestId: string): Response {
  const headers = new Headers(res.headers);
  headers.set("X-Request-Id", requestId);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/**
 * Wraps a route handler:
 * - gives the request an id (Vercel's `x-vercel-id`, or a new UUID), returned
 *   as `X-Request-Id` and added to every `log()` line written while handling it;
 * - writes one structured log line per request (method, path without query,
 *   status, duration);
 * - turns any thrown error into a generic 500 envelope. The real error is
 *   logged server-side with the request id (Vercel logs) and never sent to the client.
 */
export function withErrorHandling<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (...args: Args) => {
    // Next.js passes the Request as the first argument even when the handler ignores it.
    const request = args[0] instanceof Request ? args[0] : undefined;
    const requestId = requestIdFor(request);
    const started = performance.now();
    const base = { requestId, method: request?.method, path: pathOf(request?.url) };

    let res: Response;
    try {
      res = await runWithRequestId(requestId, () => handler(...args));
    } catch (error) {
      log("error", "api unhandled error", { ...base, ...describeError(error) });
      res = apiError(500, "internal_error", "Something went wrong on the server.");
    }

    log(res.status >= 500 ? "error" : "info", "api request", {
      ...base,
      status: res.status,
      durationMs: Math.round(performance.now() - started),
    });
    return withRequestId(res, requestId);
  };
}
