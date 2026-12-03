import { notFound, withErrorHandling } from "@/lib/server/api-response";
import { getConfig } from "@/lib/server/config";

/**
 * Forced server error, for checking monitoring (ticket 21, docs/operations.md).
 *
 * Only on preview and development deployments: anywhere else it is an ordinary
 * 404. It throws an error whose message contains fake personal data, so a check
 * of the Vercel log line proves both that the error arrives with its request id
 * and that the personal data was removed.
 */
export const dynamic = "force-dynamic";

const ENABLED_IN = new Set(["preview", "development"]);

class ForcedDiagnosticError extends Error {
  constructor() {
    super(
      "Forced diagnostic error (ticket 21 monitoring check). " +
        "Fake personal data that must not reach the logs: jane.doe@example.com 203.0.113.7",
    );
    this.name = "ForcedDiagnosticError";
  }
}

export const GET = withErrorHandling(async () => {
  if (!ENABLED_IN.has(getConfig().appEnv)) return notFound();
  throw new ForcedDiagnosticError();
});
