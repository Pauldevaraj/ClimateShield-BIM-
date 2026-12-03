import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import { MAX_CLIENT_ERROR_BYTES, parseClientErrorReport } from "@/lib/server/client-errors";
import { log } from "@/lib/server/log";

// Browser error reports (ticket 21). Logged to Vercel's runtime logs; nothing is stored.
export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request: Request) => {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return apiError(415, "unsupported_media_type", "Send the report as application/json.");
  }
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_CLIENT_ERROR_BYTES) {
    return apiError(413, "payload_too_large", `Reports are limited to ${MAX_CLIENT_ERROR_BYTES} bytes.`);
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_CLIENT_ERROR_BYTES) {
    return apiError(413, "payload_too_large", `Reports are limited to ${MAX_CLIENT_ERROR_BYTES} bytes.`);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return apiError(400, "bad_request", "The body is not valid JSON.");
  }

  const parsed = parseClientErrorReport(body);
  if (!parsed.ok) {
    return apiError(422, "validation_failed", "The error report is incomplete.", parsed.fields);
  }

  const { kind, message, page, source, line, column } = parsed.report;
  log("warn", "browser error", { kind, message, page, source, line, column });
  return ok({ received: true }, { status: 202 });
});
