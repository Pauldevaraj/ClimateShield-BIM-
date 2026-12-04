// Test-only database driver (ticket 06), loaded by vitest.config.mts when
// TEST_DB_DRIVER=pg. The app talks to Neon over HTTP (lib/server/db.ts), which
// a plain Postgres cannot answer, so this swaps getDb() for node-postgres. It
// lets CI's "database" job run the API integration tests on every pull
// request against its own Postgres service, with no Neon secrets.
//
// Neon's batch() runs its queries in one transaction; here they run in order
// on one client inside BEGIN/COMMIT, which is the same for these tests.
// The real Neon driver is still exercised by the "migrations" job.
import { vi } from "vitest";

vi.mock("@/lib/server/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/db")>();
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  type Database = import("@/lib/server/db").Database;

  let db: Database | undefined;
  const getDb = (): Database => {
    if (!db) {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      const pg = drizzle({ client: pool });
      const batch = async (queries: readonly PromiseLike<unknown>[]) => {
        const results: unknown[] = [];
        // Queries are lazy until awaited; await them in order, as Neon would run them.
        for (const query of queries) results.push(await query);
        return results;
      };
      db = Object.assign(pg, { batch }) as unknown as Database;
    }
    return db;
  };
  return {
    ...actual,
    getDb,
    checkDatabase: (client?: Parameters<typeof actual.checkDatabase>[0], timeoutMs?: number) =>
      actual.checkDatabase(client ?? getDb(), timeoutMs),
  };
});
