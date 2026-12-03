import { describe, expect, it } from "vitest";
import { branchPlan, databaseNameOf, endpointHostOf, initialPlan, type NeonBranch } from "@/scripts/preview-db";

const URL_POOLED = "postgresql://climateshield_app:pw@ep-cool-1234-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const HOST = "ep-cool-1234.ap-southeast-1.aws.neon.tech";

const branches: NeonBranch[] = [
  { id: "br-prod", name: "production", default: true, primary: true },
  { id: "br-dev", name: "development" },
  { id: "br-pr", name: "preview/ticket-21-deployment-pipeline" },
  { id: "br-odd", name: "something-else" },
];
const endpointFor = (branchId: string) => [{ host: HOST, branch_id: branchId }];

describe("connection string helpers", () => {
  it("strips -pooler so the host matches the Neon endpoint", () => {
    expect(endpointHostOf(URL_POOLED)).toBe(HOST);
    expect(endpointHostOf("mysql://x@y/z")).toBeNull();
    expect(endpointHostOf("not a url")).toBeNull();
    expect(databaseNameOf(URL_POOLED)).toBe("neondb");
  });
});

describe("initialPlan", () => {
  const base = { vercelEnv: "preview", gitRef: "ticket-21", hasNeonApiKey: true, databaseUrl: URL_POOLED };

  it("never touches a database on the demo branch, even as a preview", () => {
    expect(initialPlan({ ...base, gitRef: "demo" }).action).toBe("skip");
  });

  it("skips production builds (production is migrated by the gated workflow)", () => {
    const plan = initialPlan({ ...base, vercelEnv: "production", gitRef: "main" });
    expect(plan).toMatchObject({ action: "skip" });
    expect(plan.action === "skip" && plan.reason).toContain("Migrate production database");
  });

  it("skips previews without NEON_API_KEY, so previews keep building before setup", () => {
    expect(initialPlan({ ...base, hasNeonApiKey: false }).action).toBe("skip");
  });

  it("fails without a usable DATABASE_URL", () => {
    expect(initialPlan({ ...base, databaseUrl: undefined }).action).toBe("fail");
    expect(initialPlan({ ...base, databaseUrl: "nope" }).action).toBe("fail");
  });

  it("looks up the endpoint of the preview's own DATABASE_URL", () => {
    expect(initialPlan(base)).toEqual({ action: "lookup", host: HOST, databaseName: "neondb" });
  });
});

describe("branchPlan", () => {
  it("migrates a per-preview branch", () => {
    expect(branchPlan(HOST, "neondb", "ticket-21", endpointFor("br-pr"), branches)).toMatchObject({
      action: "migrate",
      branch: { name: "preview/ticket-21-deployment-pipeline" },
    });
  });

  it("refuses the production branch from any preview, including main", () => {
    for (const ref of ["main", "ticket-21"]) {
      expect(branchPlan(HOST, "neondb", ref, endpointFor("br-prod"), branches).action).toBe("fail");
    }
    const renamedDefault = [{ id: "br-x", name: "renamed", default: true }];
    expect(branchPlan(HOST, "neondb", "main", endpointFor("br-x"), renamedDefault).action).toBe("fail");
  });

  it("lets only main migrate the shared development branch", () => {
    expect(branchPlan(HOST, "neondb", "main", endpointFor("br-dev"), branches).action).toBe("migrate");
    expect(branchPlan(HOST, "neondb", "ticket-21", endpointFor("br-dev"), branches).action).toBe("skip");
  });

  it("fails on an unknown endpoint or an unexpected branch", () => {
    expect(branchPlan("other.host", "neondb", "main", endpointFor("br-pr"), branches).action).toBe("fail");
    expect(branchPlan(HOST, "neondb", "main", endpointFor("br-missing"), branches).action).toBe("fail");
    expect(branchPlan(HOST, "neondb", "main", endpointFor("br-odd"), branches).action).toBe("fail");
  });
});
