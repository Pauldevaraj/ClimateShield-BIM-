import { defineConfig } from "drizzle-kit";

// Used by `npm run db:generate` (no database needed) and `npm run db:studio`.
// Migrations are applied by scripts/db-migrate.ts, not drizzle-kit.
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/server/schema.ts",
  out: "./db/migrations",
  dbCredentials: { url: process.env.DATABASE_MIGRATION_URL ?? "" },
  strict: true,
  verbose: true,
});
