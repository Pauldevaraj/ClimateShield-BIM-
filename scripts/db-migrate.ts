/**
 * Applies pending migrations from db/migrations.
 *
 *   DATABASE_MIGRATION_URL=postgresql://neondb_owner:...@HOST/neondb npm run db:migrate
 *
 * Runs as the database OWNER role (never the app's climateshield_app role), over
 * TCP with node-postgres so all pending migrations apply in one transaction:
 * either every one is applied or none is. Applied migrations are recorded in
 * drizzle.__drizzle_migrations.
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

    const { rows } = await pool.query<{ hash: string; created_at: string }>(
      "select hash, created_at from drizzle.__drizzle_migrations order by created_at",
    );
    console.log(`Done. ${rows.length} migration(s) recorded.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Message only: never print the connection string.
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
