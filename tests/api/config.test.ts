import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "@/lib/server/config";

describe("loadConfig", () => {
  it("returns typed config when required variables are set", () => {
    expect(loadConfig({ APP_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "abc123" })).toEqual({
      appEnv: "preview",
      commitSha: "abc123",
    });
  });

  it("treats the commit as optional", () => {
    expect(loadConfig({ APP_ENV: "development" }).commitSha).toBeNull();
  });

  it("fails with a clear message when APP_ENV is missing or blank", () => {
    for (const env of [{}, { APP_ENV: "   " }]) {
      let caught: unknown;
      try {
        loadConfig(env);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConfigError);
      expect((caught as ConfigError).message).toContain("APP_ENV is missing");
      expect((caught as ConfigError).message).toContain(".env.example");
    }
  });

  it("rejects an unknown APP_ENV value", () => {
    expect(() => loadConfig({ APP_ENV: "staging" })).toThrow(/APP_ENV is "staging" but must be one of/);
  });
});
