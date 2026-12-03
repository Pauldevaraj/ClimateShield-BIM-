/**
 * Applies pending migrations from db/migrations.
 *
 *   DATABASE_MIGRATION_URL=postgresql://neondb_owner:...@HOST/neondb npm run db:migrate
 *
 * Runs as the database OWNER role (never the app's climateshield_app role), over
 * TCP with node-postgres so all pending migrations apply in one transaction:
 * either every one is applied or none is. Applied migrations are recorded in
 * drizzle.__drizzle_migrations.
 *
 * Afterwards it re-applies the app role's read grant on Neon Auth's user ids
 * (migration 0002). That migration does nothing on a branch where Neon Auth is
 * not set up yet, and is never re-run once recorded, so without this the grant
 * would stay missing after Neon Auth is added. GRANT is idempotent.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const MIGRATIONS_FOLDER = "db/migrations";

async function main() {
  const url = process.env.DATABASE_MIGRATION_URL?.trim();
  if (!url) {
    console.error(
      "DATABASE_MIGRATION_URL is missing. Use the owner role's connection string for the target branch (docs/database.md).",
    );
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const db = drizzle({ client: pool });
    const { rows: who } = await pool.query<{ role: string; database: string }>(
      "select current_user as role, current_database() as database",
    );
    if (who[0]?.role === "climateshield_app") {
      throw new Error("Refusing to migrate as climateshield_app; use the owner role.");
    }
    console.log(`Migrating database "${who[0]?.database}" as "${who[0]?.role}"...`);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    console.log(await ensureAppReadsAuthUsers(pool));

    const { rows } = await pool.query<{ hash: string; created_at: string }>(
      "select hash, created_at from drizzle.__drizzle_migrations order by created_at",
    );
    console.log(`Done. ${rows.length} migration(s) recorded.`);
  } finally {
    await pool.end();
  }
}

/** Same grant as db/migrations/0002_app_reads_auth_users.sql, safe to run any number of times. */
async function ensureAppReadsAuthUsers(pool: Pool): Promise<string> {
  const { rows } = await pool.query<{ auth: boolean; app: boolean }>(
    `select to_regclass('neon_auth.user') is not null as auth,
            exists (select 1 from pg_roles where rolname = 'climateshield_app') as app`,
  );
  if (!rows[0]?.app) return "App role climateshield_app not found: Neon Auth read grant skipped.";
  if (!rows[0]?.auth) return "Neon Auth is not set up on this branch: its read grant is skipped until it is.";
  await pool.query("grant usage on schema neon_auth to climateshield_app");
  await pool.query('grant select (id) on neon_auth."user" to climateshield_app');
  // A GRANT the owner may not give only warns, so check that it took effect.
  const { rows: check } = await pool.query<{ ok: boolean }>(
    `select has_column_privilege('climateshield_app', 'neon_auth."user"', 'id', 'SELECT') as ok`,
  );
  if (!check[0]?.ok) throw new Error("The app role still cannot read Neon Auth user ids after the grant.");
  return "App role can read Neon Auth user ids.";
}

main().catch((error: unknown) => {
  // Message only: never print the connection string.
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
