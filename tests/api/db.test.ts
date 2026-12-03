import { describe, expect, it, vi } from "vitest";
import { checkDatabase } from "@/lib/server/db";

describe("checkDatabase", () => {
  it("reports ok when the query succeeds", async () => {
    const db = { execute: vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] }) };
    const result = await checkDatabase(db as never);
    expect(result.status).toBe("ok");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(db.execute).toHaveBeenCalledOnce();
  });

  it("reports unreachable, without throwing, when the query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { execute: vi.fn().mockRejectedValue(new Error("password authentication failed")) };
    expect((await checkDatabase(db as never)).status).toBe("unreachable");
    log.mockRestore();
  });

  it("reports unreachable, without throwing, when DATABASE_URL is missing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("DATABASE_URL", "");
    try {
      expect((await checkDatabase()).status).toBe("unreachable");
    } finally {
      vi.unstubAllEnvs();
      log.mockRestore();
    }
  });

  it("reports unreachable when the database does not answer in time", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { execute: vi.fn(() => new Promise(() => {})) };
    expect((await checkDatabase(db as never, 20)).status).toBe("unreachable");
    log.mockRestore();
  });
});
