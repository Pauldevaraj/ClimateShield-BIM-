/**
 * Runs once when a Next.js server instance starts. Validating configuration
 * here means a deployment with missing or invalid environment variables
 * refuses to start with a clear message, instead of failing on first request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertConfigAtStartup } = await import("@/lib/server/startup");
  assertConfigAtStartup();
}
