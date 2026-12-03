import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "@/lib/server/config";

const DB = "postgresql://climateshield_app:secret-password@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

function configError(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("expected ConfigError");
}

describe("loadConfig", () => {
  it("returns typed config when required variables are set", () => {
    expect(loadConfig({ APP_ENV: "preview", DATABASE_URL: DB, VERCEL_GIT_COMMIT_SHA: "abc123" })).toEqual({
      appEnv: "preview",
      databaseUrl: DB,
      commitSha: "abc123",
    });
  });

  it("treats the commit as optional", () => {
    expect(loadConfig({ APP_ENV: "development", DATABASE_URL: DB }).commitSha).toBeNull();
  });

  it("fails with a clear message when APP_ENV is missing or blank", () => {
    for (const env of [{ DATABASE_URL: DB }, { APP_ENV: "   ", DATABASE_URL: DB }]) {
      const error = configError(env);
      expect(error.message).toContain("APP_ENV is missing");
      expect(error.message).toContain(".env.example");
    }
  });

  it("rejects an unknown APP_ENV value", () => {
    expect(() => loadConfig({ APP_ENV: "staging", DATABASE_URL: DB })).toThrow(
      /APP_ENV is "staging" but must be one of/,
    );
  });

  it("fails when DATABASE_URL is missing", () => {
    expect(configError({ APP_ENV: "test" }).message).toContain("DATABASE_URL is missing");
  });

  it("rejects a non-Postgres DATABASE_URL without echoing its value", () => {
    const error = configError({ APP_ENV: "test", DATABASE_URL: "mysql://user:hunter2@host/db" });
    expect(error.message).toContain("DATABASE_URL is not a postgres");
    expect(error.message).not.toContain("hunter2");
  });

  it("reports every problem at once", () => {
    expect(configError({}).problems).toHaveLength(2);
  });
});
