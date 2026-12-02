/**
 * Shared helpers for the dataset scripts (db-import.ts, db-promote.ts).
 */
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * Connects with DATABASE_URL: the app role (climateshield_app) has the data
 * rights an import needs, so the owner role is not required. node-postgres,
 * not the Neon HTTP driver, so the import runs in one transaction.
 */
export async function withDatabase<T>(run: (db: NodePgDatabase, role: string) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is missing. Use the connection string for the target branch (docs/database.md#datasets).",
    );
  }
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const { rows } = await pool.query<{ role: string; database: string }>(
      "select current_user as role, current_database() as database",
    );
    console.log(`Connected to "${rows[0]?.database}" as "${rows[0]?.role}".`);
    return await run(drizzle({ client: pool }), rows[0]?.role ?? "unknown");
  } finally {
    await pool.end();
  }
}

/** Prints the message only: never a connection string. */
export function exitWith(prefix: string, error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`${prefix} ${message.replace(/postgres(ql)?:\/\/\S+/g, "<connection string>")}`);
  process.exit(1);
}
