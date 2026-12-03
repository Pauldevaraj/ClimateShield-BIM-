import { ok, withErrorHandling } from "@/lib/server/api-response";
import { MAX_CLIENT_ERROR_BYTES, parseClientErrorReport } from "@/lib/server/client-errors";
import { readJsonBody } from "@/lib/server/json-body";
import { log } from "@/lib/server/log";
import { validationFailed } from "@/lib/server/project-input";

// Browser error reports (ticket 21). Logged to Vercel's runtime logs; nothing is stored.
export const dynamic = "force-dynamic";

export const POST = withErrorHandling(async (request: Request) => {
  // The shared body reader (ticket 20): application/json only (415), at most
  // MAX_CLIENT_ERROR_BYTES whether or not Content-Length is sent (413), a JSON object (400).
  const body = await readJsonBody(request, { maxBytes: MAX_CLIENT_ERROR_BYTES });
  if (!body.ok) return body.response;

  const parsed = parseClientErrorReport(body.value);
  if (!parsed.ok) return validationFailed(parsed.fields);

  const { kind, message, page, source, line, column } = parsed.report;
  log("warn", "browser error", { kind, message, page, source, line, column });
  return ok({ received: true }, { status: 202 });
});
