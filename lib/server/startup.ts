import { ConfigError, getConfig } from "@/lib/server/config";

/**
 * Called from `instrumentation.ts` when a Node.js server instance starts.
 * Next.js only logs errors thrown from the instrumentation hook and keeps
 * serving, so a configuration error exits the process explicitly.
 */
export function assertConfigAtStartup(): void {
  try {
    getConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}
