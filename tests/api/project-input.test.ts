// The shared project-input schema as API endpoints use it (ticket 05):
// same answers as the form, 422 with per-field errors, nothing written.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { vulnerabilityRules } from "@/lib/data";
import { validateProjectInput } from "@/lib/schema";
import type { LoadedDataset } from "@/lib/server/datasets";
import { INVALID_CASES, VALID_CASES } from "../fixtures/validation-cases";

vi.mock("@/lib/server/db", () => ({ getDb: vi.fn(() => ({})) }));
const getLiveDataset = vi.fn<() => Promise<LoadedDataset | null>>();
vi.mock("@/lib/server/datasets", () => ({ getLiveDataset: () => getLiveDataset() }));

const { liveVulnerabilityRules, readProjectInput } = await import("@/lib/server/project-input");

const post = (body: unknown) =>
  new Request("http://localhost/api/v1/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

afterEach(() => getLiveDataset.mockReset());

// The form drops unknown fields; the API rejects them (ticket 20).
const DROPPED_BY_FORM = "unknown extra fields (dropped)";

describe("readProjectInput (server use)", () => {
  it.each(VALID_CASES.filter((c) => c.name !== DROPPED_BY_FORM))("accepts $name", async ({ raw, value }) => {
    expect(await readProjectInput(post(raw), vulnerabilityRules)).toEqual({ ok: true, value, body: raw });
  });

  it("rejects unknown fields that the form would drop, with 422 and nothing else read", async () => {
    const { raw } = VALID_CASES.find((c) => c.name === DROPPED_BY_FORM)!;
    const result = await readProjectInput(post(raw), vulnerabilityRules);
    if (result.ok) throw new Error("expected 422");
    expect(result.response.status).toBe(422);
    expect((await result.response.json()).error.fields).toEqual({
      input: "Remove unknown field: admin.",
      characteristics: "Remove unknown field: colour.",
    });
  });

  it.each(INVALID_CASES)("answers $name with 422 and the form's messages", async ({ raw, errors }) => {
    const result = await readProjectInput(post(raw), vulnerabilityRules);
    if (result.ok) throw new Error("expected 422");
    expect(result.response.status).toBe(422);
    expect(await result.response.json()).toEqual({
      error: { code: "validation_failed", message: "Some fields need attention.", fields: errors },
    });
    // The same rules, the same messages, as the form.
    expect(validateProjectInput(raw, vulnerabilityRules)).toEqual({ ok: false, errors });
  });

  it("answers a body that is not JSON with 400", async () => {
    const result = await readProjectInput(post("{not json"), vulnerabilityRules);
    if (result.ok) throw new Error("expected 400");
    expect(result.response.status).toBe(400);
    expect((await result.response.json()).error.code).toBe("bad_request");
  });

  it("answers a JSON body that is not an object with 400", async () => {
    const result = await readProjectInput(post([1, 2]), vulnerabilityRules);
    if (result.ok) throw new Error("expected 400");
    expect(result.response.status).toBe(400);
  });

  it("answers an oversized body with 413", async () => {
    const { raw } = VALID_CASES[0];
    const result = await readProjectInput(post({ ...(raw as object), projectName: "x".repeat(20_000) }), vulnerabilityRules);
    if (result.ok) throw new Error("expected 413");
    expect(result.response.status).toBe(413);
  });

  it("can read the input from part of the body and returns the whole body", async () => {
    const { raw, value } = VALID_CASES[0];
    const body = { input: raw, appliedHazards: [] };
    const result = await readProjectInput(post(body), vulnerabilityRules, {
      pick: (b) => b.input,
      allowedFields: ["input", "appliedHazards"],
    });
    expect(result).toEqual({ ok: true, value, body });
  });

  it("rejects an unknown top-level field next to the input with 400", async () => {
    const { raw } = VALID_CASES[0];
    const result = await readProjectInput(post({ input: raw, isAdmin: true }), vulnerabilityRules, {
      pick: (b) => b.input,
      allowedFields: ["input", "appliedHazards"],
    });
    if (result.ok) throw new Error("expected 400");
    expect(result.response.status).toBe(400);
  });
});

describe("liveVulnerabilityRules", () => {
  it("returns the live dataset's rules", async () => {
    getLiveDataset.mockResolvedValue({ data: { vulnerability: vulnerabilityRules } } as LoadedDataset);
    expect(await liveVulnerabilityRules()).toEqual({ ok: true, value: vulnerabilityRules });
  });

  it("answers 503 when no dataset version is live", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getLiveDataset.mockResolvedValue(null);
    const result = await liveVulnerabilityRules();
    if (result.ok) throw new Error("expected 503");
    expect(result.response.status).toBe(503);
    expect((await result.response.json()).error.code).toBe("service_unavailable");
  });
});

describe("every endpoint that accepts input uses the shared schema", () => {
  function routeFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? routeFiles(path) : name === "route.ts" ? [path] : [];
    });
  }

  // Routes whose body is not project input (e.g. sign-in, #15). Adding one is a reviewed decision.
  const notProjectInput = [
    "app/api/[...path]/route.ts", // the JSON 404 for unknown paths
    "app/api/v1/client-errors/route.ts", // browser error reports, validated by parseClientErrorReport (#23)
    "app/api/auth/[...path]/route.ts", // Neon Auth's API; passwords checked by checkPassword (#15)
    "app/api/v1/projects/[id]/claim/route.ts", // no body: the edit token in the header (#15)
    "app/api/v1/projects/[id]/duplicate/route.ts", // no body (#16)
  ];

  // readSaveRequest (saving, ticket 07) wraps readProjectInput; the next test checks it still does.
  const VALIDATORS = /\b(readProjectInput|readSaveRequest)\b/;

  it("readSaveRequest validates with readProjectInput", () => {
    expect(readFileSync("lib/server/save-request.ts", "utf8")).toMatch(/await readProjectInput\(/);
  });

  it("POST, PUT and PATCH handlers call readProjectInput", () => {
    const files = routeFiles("app/api");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      if (notProjectInput.includes(file)) continue;
      const source = readFileSync(file, "utf8");
      if (/export\s+(const|async function|function)\s+(POST|PUT|PATCH)\b/.test(source)) {
        expect(source, `${file} must validate with readProjectInput`).toMatch(VALIDATORS);
      }
    }
  });
});
