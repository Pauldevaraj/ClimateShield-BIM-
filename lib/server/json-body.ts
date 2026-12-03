/**
 * Reads a JSON request body with a size limit (ticket 20).
 *
 * Server-only. Every endpoint that accepts a body reads it through
 * `readJsonBody` (via `readProjectInput`), so:
 *
 *   - a body over `maxBytes` is answered with 413 without being read in full,
 *     whether or not the client sent Content-Length;
 *   - a Content-Type other than application/json gets 415;
 *   - an empty body, invalid UTF-8 or invalid JSON gets 400;
 *   - only a JSON object is accepted at the top level (400 otherwise), and
 *     with `allowedFields` any other top-level field is rejected (400).
 *
 * Nothing is written before this returns `ok`.
 */
import { apiError } from "@/lib/server/api-response";

export type Checked<T> = { ok: true; value: T } | { ok: false; response: Response };

/** Project input is well under 2 KB; 16 KB leaves room for the save wrapper. */
export const MAX_JSON_BODY_BYTES = 16 * 1024;

export interface ReadJsonBodyOptions {
  maxBytes?: number;
  /** If given, a top-level field not in this list is rejected with 400. */
  allowedFields?: readonly string[];
}

const fail = (response: Response): { ok: false; response: Response } => ({ ok: false, response });

export const tooLarge = (maxBytes: number) =>
  apiError(413, "payload_too_large", `The request body must be at most ${maxBytes} bytes.`);

function isJsonContentType(header: string | null): boolean {
  if (!header) return false;
  const type = header.split(";")[0].trim().toLowerCase();
  return type === "application/json";
}

/** Reads at most `maxBytes` bytes; `null` if the body is longer. */
async function readLimited(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        // Not awaited: on a cloned (teed) request, cancel() settles only once
        // the other copy is cancelled too, which would hang this request.
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJsonBody(
  request: Request,
  { maxBytes = MAX_JSON_BODY_BYTES, allowedFields }: ReadJsonBodyOptions = {},
): Promise<Checked<Record<string, unknown>>> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) return fail(tooLarge(maxBytes));

  if (!isJsonContentType(request.headers.get("content-type"))) {
    return fail(apiError(415, "unsupported_media_type", "The request body must be sent as application/json."));
  }

  if (!request.body) return fail(apiError(400, "bad_request", "The request body must be a JSON object."));
  const bytes = await readLimited(request.body, maxBytes);
  if (bytes === null) return fail(tooLarge(maxBytes));

  let body: unknown;
  try {
    // fatal: invalid UTF-8 is an error, not silently replaced.
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return fail(apiError(400, "bad_request", "The request body must be JSON."));
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(apiError(400, "bad_request", "The request body must be a JSON object."));
  }

  const record = body as Record<string, unknown>;
  if (allowedFields) {
    const unknown = Object.keys(record).filter((key) => !allowedFields.includes(key));
    if (unknown.length > 0) {
      return fail(apiError(400, "bad_request", `Unknown field in the request body: ${unknown.join(", ")}.`));
    }
  }
  return { ok: true, value: record };
}
