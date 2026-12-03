// Retention rules (ticket 13): the cut-off date. The deletion itself runs
// against a real database in tests/db/retention.db.test.ts.
import { describe, expect, it } from "vitest";
import { anonymousCutoff } from "@/lib/server/retention";

describe("anonymous project retention", () => {
  it("is 12 months before now", () => {
    expect(anonymousCutoff(new Date("2027-12-03T09:00:00Z")).toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("crosses a year boundary", () => {
    expect(anonymousCutoff(new Date("2027-01-15T00:00:00Z")).toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });
});
