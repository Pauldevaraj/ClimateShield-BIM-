/**
 * Reads project input from an API request (ticket 05).
 *
 * Server-only. Every endpoint that accepts project input must use
 * `readProjectInput` before doing anything else, so invalid input is answered
 * with 422 and the same per-field messages the form shows, and nothing is
 * written. A test (tests/api/project-input.test.ts) fails if a POST, PUT or
 * PATCH route does not.
 *
 *   const rules = await liveVulnerabilityRules();
 *   if (!rules.ok) return rules.response;
 *   const input = await readProjectInput(request, rules.value, (body) => body.input);
 *   if (!input.ok) return input.response;
 *   // input.value is a valid ProjectInput, checked against the live dataset.
 */
import { validateProjectInput } from "@/lib/schema";
import { apiError } from "@/lib/server/api-response";
import { getLiveDataset, type DatasetDb, type LoadedDataset } from "@/lib/server/datasets";
import { getDb } from "@/lib/server/db";
import type { ProjectInput, VulnerabilityRules } from "@/lib/types";

export type Checked<T> = { ok: true; value: T } | { ok: false; response: Response };

export const VALIDATION_FAILED_MESSAGE = "Some fields need attention.";

/** 422 with the per-field messages, in the shared error envelope. */
export function validationFailed(fields: Record<string, string>): Response {
  return apiError(422, "validation_failed", VALIDATION_FAILED_MESSAGE, fields);
}

/**
 * Parses the JSON body and validates the project input in it against
 * `rules`. `pick` selects the input from the body (default: the whole body).
 * 400 if the body is not JSON; 422 with per-field errors if the input is invalid.
 */
export async function readProjectInput(
  request: Request,
  rules: VulnerabilityRules,
  pick: (body: Record<string, unknown>) => unknown = (body) => body,
): Promise<Checked<ProjectInput>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: apiError(400, "bad_request", "The request body must be JSON.") };
  }
  const raw = typeof body === "object" && body !== null && !Array.isArray(body) ? pick(body as Record<string, unknown>) : body;

  const result = validateProjectInput(raw, rules);
  if (!result.ok) return { ok: false, response: validationFailed(result.errors as Record<string, string>) };
  return { ok: true, value: result.value };
}

/**
 * The live dataset version, whose rules the server checks input against.
 * 503 if no version has been promoted (see docs/database.md#datasets).
 */
export async function liveDataset(db: DatasetDb = getDb()): Promise<Checked<LoadedDataset>> {
  const live = await getLiveDataset(db);
  if (!live) {
    console.error("[api] no live dataset version; run npm run db:import and npm run db:promote");
    return {
      ok: false,
      response: apiError(503, "service_unavailable", "Reference data is not available. Try again later."),
    };
  }
  return { ok: true, value: live };
}

/** The live dataset's vulnerability rules (characteristic options). */
export async function liveVulnerabilityRules(db?: DatasetDb): Promise<Checked<VulnerabilityRules>> {
  const live = await liveDataset(db);
  return live.ok ? { ok: true, value: live.value.data.vulnerability } : live;
}
