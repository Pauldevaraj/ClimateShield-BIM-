// Retention rules (ticket 13): the cut-off date. The deletion itself runs
// against a real database in tests/db/retention.db.test.ts.
import { describe, expect, it } from "vitest";
import { anonymousCutoff, orphanDeletionLooksSafe } from "@/lib/server/retention";

describe("anonymous project retention", () => {
  it("is 12 months before now", () => {
    expect(anonymousCutoff(new Date("2027-12-03T09:00:00Z")).toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("crosses a year boundary", () => {
    expect(anonymousCutoff(new Date("2027-01-15T00:00:00Z")).toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });
});

describe("deleted-account backstop safety net", () => {
  it("deletes a few orphans", () => {
    expect(orphanDeletionLooksSafe({ owned: 6, orphans: 5, users: 3 })).toBe(true);
  });

  it("deletes orphans that are a small share of owned projects", () => {
    expect(orphanDeletionLooksSafe({ owned: 100, orphans: 20, users: 90 })).toBe(true);
  });

  it("refuses when Neon Auth has no users at all", () => {
    expect(orphanDeletionLooksSafe({ owned: 3, orphans: 3, users: 0 })).toBe(false);
  });

  it("refuses when most owned projects suddenly have no owner", () => {
    expect(orphanDeletionLooksSafe({ owned: 40, orphans: 30, users: 2 })).toBe(false);
  });
});
