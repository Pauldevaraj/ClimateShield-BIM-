/**
 * Database client: Drizzle ORM over the Neon serverless HTTP driver.
 *
 * Server-only. Each query is one HTTPS request to Neon (Singapore), so there is
 * no connection pool to manage in serverless functions. Connects as the
 * least-privilege `climateshield_app` role from DATABASE_URL, which can read
 * and write data but cannot create or alter tables (migrations use the owner
 * role, ticket 03).
 *
 * Cold start: Neon suspends an idle compute (5 minutes on the current plan).
 * The first query after that waits while it resumes, typically well under a
 * second, occasionally a few seconds. This is one reason live results stay in
 * the browser (architecture D12) and only saving touches the database.
 */
import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { getConfig } from "@/lib/server/config";
import { describeError, log } from "@/lib/server/log";

export type Database = NeonHttpDatabase;

let cached: Database | undefined;

/** The process-wide Drizzle client, created on first use. */
export function getDb(): Database {
  cached ??= drizzle({ client: neon(getConfig().databaseUrl) });
  return cached;
}

export type DatabaseHealth =
  | { status: "ok"; latencyMs: number }
  | { status: "unreachable"; latencyMs: number };

/** Long enough to cover a cold start, short enough for a health check. */
export const DATABASE_HEALTH_TIMEOUT_MS = 10_000;

/**
 * Runs `select 1` with a timeout. Never throws and never exposes the error to
 * callers; the reason is logged server-side only.
 */
export async function checkDatabase(
  db?: Pick<Database, "execute">,
  timeoutMs = DATABASE_HEALTH_TIMEOUT_MS,
): Promise<DatabaseHealth> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Inside the try: a bad DATABASE_URL must report "unreachable", not throw.
    const client = db ?? getDb();
    await Promise.race([
      client.execute(sql`select 1`),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
    return { status: "ok", latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    log("error", "database health check failed", describeError(error));
    return { status: "unreachable", latencyMs: Math.round(performance.now() - started) };
  } finally {
    clearTimeout(timer);
  }
}
