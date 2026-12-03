/**
 * Typed server configuration loaded from environment variables.
 *
 * Server-only: never import this from a client component. Values are read
 * once and validated together, so a misconfigured deployment reports every
 * problem at once and refuses to start (see `instrumentation.ts`).
 *
 * To add a variable: add it to `ServerConfig`, read it in `loadConfig`, and
 * document it in `.env.example` and README.md.
 */

export const APP_ENVS = ["development", "preview", "production", "test"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export interface ServerConfig {
  /** Which deployment this is. Required so a missing setup fails loudly. */
  appEnv: AppEnv;
  /**
   * Postgres connection string for the least-privilege application role
   * (`climateshield_app`). Secret: never log or return it.
   */
  databaseUrl: string;
  /** Git commit of the deployment, set automatically by Vercel. Optional. */
  commitSha: string | null;
}

export class ConfigError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(
      [
        "Invalid server configuration. Fix these environment variables and restart:",
        ...problems.map((p) => `  - ${p}`),
        "See .env.example and the README section \"Environment variables\".",
      ].join("\n"),
    );
    this.name = "ConfigError";
    this.problems = problems;
  }
}

type Env = Readonly<Record<string, string | undefined>>;

function readString(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

/** Pure: validates `env` and returns the config, or throws `ConfigError` listing every problem. */
export function loadConfig(env: Env): ServerConfig {
  const problems: string[] = [];

  const rawAppEnv = readString(env, "APP_ENV");
  let appEnv: AppEnv | undefined;
  if (rawAppEnv === undefined) {
    problems.push(`APP_ENV is missing (one of: ${APP_ENVS.join(", ")})`);
  } else if (!(APP_ENVS as readonly string[]).includes(rawAppEnv)) {
    problems.push(`APP_ENV is "${rawAppEnv}" but must be one of: ${APP_ENVS.join(", ")}`);
  } else {
    appEnv = rawAppEnv as AppEnv;
  }

  const databaseUrl = readString(env, "DATABASE_URL");
  if (databaseUrl === undefined) {
    problems.push("DATABASE_URL is missing (Postgres connection string for the application role)");
  } else if (!/^postgres(ql)?:\/\/[^\s]+$/.test(databaseUrl)) {
    // Never echo the value: it contains a password.
    problems.push("DATABASE_URL is not a postgres:// or postgresql:// connection string");
  }

  if (problems.length > 0 || appEnv === undefined || databaseUrl === undefined) {
    throw new ConfigError(problems);
  }

  return {
    appEnv,
    databaseUrl,
    commitSha: readString(env, "VERCEL_GIT_COMMIT_SHA") ?? null,
  };
}

let cached: ServerConfig | undefined;

/** The process-wide config, validated on first use. */
export function getConfig(): ServerConfig {
  cached ??= loadConfig(process.env);
  return cached;
}
