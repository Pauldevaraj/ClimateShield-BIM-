/**
 * Vercel build command for `main` and pull-request previews (vercel.json, ticket 21):
 *
 *   1. On a preview, migrate the Neon branch this deployment's DATABASE_URL
 *      points at (owner role, fetched from the Neon API, never printed), then
 *      import and promote the bundled dataset version on it.
 *   2. `next build`.
 *
 * If step 1 fails, the build fails, so a preview never takes traffic on an
 * unmigrated database. Rules: scripts/preview-db.ts. Not used by the `demo`
 * branch, which has no vercel.json and no backend.
 *
 * Needs, in Vercel's Preview environment: NEON_API_KEY (secret) and optionally
 * NEON_PROJECT_ID. Without NEON_API_KEY it only builds.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { branchPlan, initialPlan, type NeonBranch, type NeonEndpoint } from "./preview-db";

const NEON_API = "https://console.neon.tech/api/v2";
const DEFAULT_PROJECT_ID = "cold-pond-62414664";
const OWNER_ROLE = "neondb_owner";

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    console.error(`✗ ${command} ${args.join(" ")} failed (exit ${result.status ?? result.signal}).`);
    process.exit(1);
  }
}

async function neon<T>(path: string, apiKey: string): Promise<T> {
  const res = await fetch(`${NEON_API}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Neon API ${path.split("?")[0]} answered ${res.status}`);
  return (await res.json()) as T;
}

async function migratePreviewDatabase(): Promise<void> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  const projectId = process.env.NEON_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const gitRef = process.env.VERCEL_GIT_COMMIT_REF;

  const first = initialPlan({
    vercelEnv: process.env.VERCEL_ENV,
    gitRef,
    hasNeonApiKey: Boolean(apiKey),
    databaseUrl: process.env.DATABASE_URL?.trim(),
  });
  if (first.action === "skip") {
    console.log(`Database step skipped: ${first.reason}`);
    return;
  }
  if (first.action === "fail") throw new Error(first.reason);

  const [{ endpoints }, { branches }] = await Promise.all([
    neon<{ endpoints: NeonEndpoint[] }>(`/projects/${projectId}/endpoints`, apiKey!),
    neon<{ branches: NeonBranch[] }>(`/projects/${projectId}/branches`, apiKey!),
  ]);
  const plan = branchPlan(first.host, first.databaseName, gitRef, endpoints, branches);
  if (plan.action === "skip") {
    console.log(`Database step skipped: ${plan.reason}`);
    return;
  }
  if (plan.action === "fail") throw new Error(plan.reason);

  console.log(`Migrating Neon branch "${plan.branch.name}" (${plan.branch.id}) before the build...`);
  const query = new URLSearchParams({
    branch_id: plan.branch.id,
    database_name: plan.databaseName,
    role_name: OWNER_ROLE,
  });
  const { uri } = await neon<{ uri: string }>(`/projects/${projectId}/connection_uri?${query}`, apiKey!);

  // The owner URL only reaches db:migrate; import and promote use the app role (DATABASE_URL).
  run("npm", ["run", "db:migrate"], { ...process.env, DATABASE_MIGRATION_URL: uri });
  run("npm", ["run", "db:import"]);
  const version = JSON.parse(readFileSync("data/climate-scenarios.json", "utf8")).meta.version as string;
  run("npm", ["run", "db:promote", "--", version], {
    ...process.env,
    PROMOTED_BY: `vercel preview build (${gitRef ?? "unknown branch"})`,
  });
  console.log(`✓ Branch "${plan.branch.name}" migrated; dataset ${version} live.`);
}

async function main() {
  try {
    await migratePreviewDatabase();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`✗ Database step failed: ${message.replace(/postgres(ql)?:\/\/\S+/g, "<connection string>")}`);
    process.exit(1);
  }
  run("npx", ["next", "build"]);
}

void main();
