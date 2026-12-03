// Rate limits (ticket 20) are Vercel Firewall rules, applied with
// `npm run firewall:apply`; the Firewall enforces them, not the app. This test
// (ticket 06) pins the rules file to the limits in architecture §16.3 and
// docs/security.md, so a change to either is deliberate.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface Rule {
  name: string;
  active: boolean;
  conditionGroup: { conditions: { type: string; op: string; value: string | string[] }[] }[];
  action: { mitigate: { action: string; rateLimit: { window: number; limit: number; keys: string[]; action: string } } };
}

const { rules } = JSON.parse(readFileSync(join(__dirname, "..", "..", "security", "firewall-rules.json"), "utf8")) as {
  rules: Rule[];
};
const rule = (name: string) => rules.find((r) => r.name === name)!;

describe("Firewall rate-limit rules", () => {
  it("limits writes to /api/v1 to 10 per minute per IP, then 429", () => {
    const r = rule("api-v1-writes-per-ip");
    expect(r.active).toBe(true);
    expect(r.conditionGroup[0].conditions).toEqual(
      expect.arrayContaining([
        { type: "path", op: "pre", value: "/api/v1/" },
        { type: "method", op: "inc", value: ["POST", "PUT", "PATCH", "DELETE"] },
      ]),
    );
    expect(r.action.mitigate.action).toBe("rate_limit");
    expect(r.action.mitigate.rateLimit).toMatchObject({ window: 60, limit: 10, keys: ["ip"], action: "rate_limit" });
  });

  it("limits all /api/v1 requests to 120 per minute per IP, then 429", () => {
    const r = rule("api-v1-reads-per-ip");
    expect(r.active).toBe(true);
    expect(r.conditionGroup[0].conditions).toEqual([{ type: "path", op: "pre", value: "/api/v1/" }]);
    expect(r.action.mitigate.rateLimit).toMatchObject({ window: 60, limit: 120, keys: ["ip"], action: "rate_limit" });
  });

  it("limits sign-in attempts to 5 per 5 minutes per IP (ticket 13), then 429", () => {
    const r = rule("auth-sign-in-per-ip");
    expect(r.active).toBe(true);
    expect(r.conditionGroup[0].conditions).toEqual([
      { type: "path", op: "pre", value: "/api/auth/sign-in" },
      { type: "method", op: "inc", value: ["POST"] },
    ]);
    expect(r.action.mitigate.rateLimit).toMatchObject({ window: 300, limit: 5, keys: ["ip"], action: "rate_limit" });
  });

  it("limits other account writes to 20 per 5 minutes per IP (ticket 13), then 429", () => {
    const r = rule("auth-writes-per-ip");
    expect(r.conditionGroup[0].conditions).toEqual([
      { type: "path", op: "pre", value: "/api/auth/" },
      { type: "method", op: "inc", value: ["POST"] },
    ]);
    expect(r.action.mitigate.rateLimit).toMatchObject({ window: 300, limit: 20, keys: ["ip"], action: "rate_limit" });
  });

  it("limits PDF reports (ticket 16) to 20 per minute per IP", () => {
    const r = rule("report-pdf-per-ip");
    expect(r.conditionGroup[0].conditions).toEqual([
      { type: "path", op: "pre", value: "/api/v1/assessments/" },
      { type: "path", op: "suf", value: "/report.pdf" },
    ]);
    expect(r.action.mitigate.rateLimit).toMatchObject({ window: 60, limit: 20, keys: ["ip"], action: "rate_limit" });
  });

  it("has no other rules", () => {
    expect(rules.map((r) => r.name).sort()).toEqual([
      "api-v1-reads-per-ip",
      "api-v1-writes-per-ip",
      "auth-sign-in-per-ip",
      "auth-writes-per-ip",
      "report-pdf-per-ip",
    ]);
  });
});
