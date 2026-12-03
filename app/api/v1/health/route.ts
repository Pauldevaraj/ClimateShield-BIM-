import { ok, withErrorHandling } from "@/lib/server/api-response";
import { APP_VERSION, liveDatasetVersion } from "@/lib/server/app-info";
import { getConfig } from "@/lib/server/config";

// Always run on request: health must reflect the running server, never a build-time copy.
export const dynamic = "force-dynamic";

export interface HealthResponse {
  status: "ok";
  appVersion: string;
  environment: string;
  commit: string | null;
  dataset: { version: string; source: "bundled" };
  time: string;
}

export const GET = withErrorHandling(() => {
  const config = getConfig();
  const body: HealthResponse = {
    status: "ok",
    appVersion: APP_VERSION,
    environment: config.appEnv,
    commit: config.commitSha,
    dataset: liveDatasetVersion(),
    time: new Date().toISOString(),
  };
  return ok(body);
});
