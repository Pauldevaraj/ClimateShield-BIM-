// Fails if lib/server/schema.ts has changes that are not in a migration in db/migrations.
// Needs no database: drizzle-kit compares the schema with db/migrations/meta.
// Usage: npm run db:check
import { execFileSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const FOLDER = "db/migrations";
const listSql = () => readdirSync(FOLDER).filter((f) => f.endsWith(".sql")).sort();
const run = (args) => execFileSync("npx", ["drizzle-kit", ...args], { encoding: "utf8" });

run(["check"]); // migration history is consistent

const before = new Set(listSql());
run(["generate", "--name", "uncommitted_schema_change"]);
const added = listSql().filter((f) => !before.has(f));

if (added.length > 0) {
  // Leave the tree as it was; the developer should generate with a real name.
  execFileSync("git", ["checkout", "--", join(FOLDER, "meta")]);
  for (const f of added) rmSync(join(FOLDER, f));
  rmSync(join(FOLDER, "meta", added[0].replace(/_.*$/, "_snapshot.json")), { force: true });
  console.error(
    "✗ lib/server/schema.ts has changes with no migration. Run `npm run db:generate -- --name <what_changed>`, review the SQL and commit it.",
  );
  process.exit(1);
}
console.log(`✓ schema and migrations are in sync (${before.size} migration(s))`);
