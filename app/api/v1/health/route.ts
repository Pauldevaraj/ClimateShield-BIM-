import { ok, withErrorHandling } from "@/lib/server/api-response";
import { APP_VERSION, liveDatasetVersion } from "@/lib/server/app-info";
import { getConfig } from "@/lib/server/config";
import { checkDatabase, type DatabaseHealth } from "@/lib/server/db";

// Always run on request: health must reflect the running server, never a build-time copy.
export const dynamic = "force-dynamic";

export interface HealthResponse {
  /** "ok" when every dependency answers; "degraded" (HTTP 503) otherwise. */
  status: "ok" | "degraded";
  appVersion: string;
  environment: string;
  commit: string | null;
  dataset: { version: string; source: "bundled" };
  database: DatabaseHealth;
  time: string;
}

export const GET = withErrorHandling(async () => {
  const config = getConfig();
  const database = await checkDatabase();
  const healthy = database.status === "ok";
  const body: HealthResponse = {
    status: healthy ? "ok" : "degraded",
    appVersion: APP_VERSION,
    environment: config.appEnv,
    commit: config.commitSha,
    dataset: liveDatasetVersion(),
    database,
    time: new Date().toISOString(),
  };
  // 503 lets uptime checks (ticket 21) alert on a database outage.
  return ok(body, { status: healthy ? 200 : 503 });
});
