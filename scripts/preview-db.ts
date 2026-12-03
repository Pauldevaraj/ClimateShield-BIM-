/**
 * Decides what the Vercel build does to the database (ticket 21). Pure, so the
 * rules are unit-tested (tests/scripts/preview-db.test.ts); the side effects
 * live in scripts/vercel-build.ts.
 *
 * Rule: a preview build migrates the database branch its own DATABASE_URL
 * points at, before `next build`, so the deployment never takes traffic on an
 * unmigrated schema. It never touches the production branch: production is
 * migrated only by the approval-gated "Migrate production database" workflow.
 */

export interface NeonEndpoint {
  host: string;
  branch_id: string;
}

export interface NeonBranch {
  id: string;
  name: string;
  default?: boolean;
  primary?: boolean;
  protected?: boolean;
}

export type BuildPlan =
  | { action: "skip"; reason: string }
  | { action: "migrate"; branch: NeonBranch; databaseName: string }
  | { action: "fail"; reason: string };

/** Host of a Postgres URL without Neon's "-pooler" suffix, so it matches the endpoint host. */
export function endpointHostOf(databaseUrl: string): string | null {
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return null;
    const [first, ...rest] = url.hostname.split(".");
    return [first.replace(/-pooler$/, ""), ...rest].join(".");
  } catch {
    return null;
  }
}

/** Database name from a Postgres URL (the path), default "neondb". */
export function databaseNameOf(databaseUrl: string): string {
  try {
    return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, "")) || "neondb";
  } catch {
    return "neondb";
  }
}

export interface PlanInput {
  vercelEnv: string | undefined;
  gitRef: string | undefined;
  hasNeonApiKey: boolean;
  databaseUrl: string | undefined;
}

/** First step, before any Neon API call: is there anything to do? */
export function initialPlan({ vercelEnv, gitRef, hasNeonApiKey, databaseUrl }: PlanInput):
  | { action: "skip"; reason: string }
  | { action: "lookup"; host: string; databaseName: string }
  | { action: "fail"; reason: string } {
  if (gitRef === "demo") {
    return { action: "skip", reason: "the demo branch never touches a database (architecture §16.2)" };
  }
  if (vercelEnv !== "preview") {
    return {
      action: "skip",
      reason: `VERCEL_ENV is "${vercelEnv ?? "unset"}"; only preview builds migrate. Production is migrated by the "Migrate production database" workflow (docs/operations.md).`,
    };
  }
  if (!hasNeonApiKey) {
    return {
      action: "skip",
      reason: "NEON_API_KEY is not set for Preview builds in Vercel, so this preview runs on the schema its database already has (docs/operations.md, setup).",
    };
  }
  if (!databaseUrl) return { action: "fail", reason: "DATABASE_URL is not set for this preview." };
  const host = endpointHostOf(databaseUrl);
  if (!host) return { action: "fail", reason: "DATABASE_URL is not a postgres:// connection string." };
  return { action: "lookup", host, databaseName: databaseNameOf(databaseUrl) };
}

/** Second step, with the project's endpoints and branches from the Neon API. */
export function branchPlan(
  host: string,
  databaseName: string,
  gitRef: string | undefined,
  endpoints: readonly NeonEndpoint[],
  branches: readonly NeonBranch[],
): BuildPlan {
  const endpoint = endpoints.find((e) => e.host === host);
  if (!endpoint) {
    return { action: "fail", reason: "DATABASE_URL does not point at an endpoint in this Neon project (check NEON_PROJECT_ID)." };
  }
  const branch = branches.find((b) => b.id === endpoint.branch_id);
  if (!branch) return { action: "fail", reason: `Neon branch ${endpoint.branch_id} was not found.` };

  if (branch.default || branch.primary || branch.protected || branch.name === "production") {
    return {
      action: "fail",
      reason: `This preview's DATABASE_URL points at the "${branch.name}" branch. A preview must never use or migrate production; fix the Preview DATABASE_URL.`,
    };
  }
  if (branch.name.startsWith("preview/")) return { action: "migrate", branch, databaseName };
  if (branch.name === "development") {
    // Shared branch (before the Neon integration gives each preview its own):
    // only main may change it, so unmerged pull requests cannot.
    return gitRef === "main"
      ? { action: "migrate", branch, databaseName }
      : {
          action: "skip",
          reason: `this preview shares the "development" branch, which only main migrates. Install the Neon integration so each preview gets its own branch (docs/operations.md, setup).`,
        };
  }
  return {
    action: "fail",
    reason: `This preview's DATABASE_URL points at the unexpected branch "${branch.name}". Previews use "preview/<git branch>" or "development".`,
  };
}
