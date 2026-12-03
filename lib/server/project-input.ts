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
 *   const input = await readProjectInput(request, rules.value, {
 *     pick: (body) => body.input,
 *     allowedFields: ["input", "appliedHazards"],
 *   });
 *   if (!input.ok) return input.response;
 *   // input.value is a valid ProjectInput, checked against the live dataset;
 *   // input.body is the whole (size-checked) JSON body.
 *
 * The body goes through `readJsonBody` (ticket 20): at most
 * MAX_JSON_BODY_BYTES (413), application/json only (415), a JSON object (400),
 * no unknown top-level fields (400) and no unknown input fields (422).
 */
import { validateProjectInput } from "@/lib/schema";
import { apiError } from "@/lib/server/api-response";
import { readJsonBody, type Checked, type ReadJsonBodyOptions } from "@/lib/server/json-body";
import { getLiveDataset, type DatasetDb, type LoadedDataset } from "@/lib/server/datasets";
import { getDb } from "@/lib/server/db";
import type { ProjectInput, VulnerabilityRules } from "@/lib/types";

export type { Checked };

export const VALIDATION_FAILED_MESSAGE = "Some fields need attention.";

/** 422 with the per-field messages, in the shared error envelope. */
export function validationFailed(fields: Record<string, string>): Response {
  return apiError(422, "validation_failed", VALIDATION_FAILED_MESSAGE, fields);
}

export interface ReadProjectInputOptions extends ReadJsonBodyOptions {
  /** Selects the input from the body (default: the whole body). */
  pick?: (body: Record<string, unknown>) => unknown;
}

export type ProjectInputRead =
  | { ok: true; value: ProjectInput; body: Record<string, unknown> }
  | { ok: false; response: Response };

/**
 * Reads the JSON body (size-limited, see `readJsonBody`) and validates the
 * project input in it against `rules`, rejecting unknown fields.
 * 413/415/400 for a body that is too large, not JSON or not an object;
 * 422 with per-field errors if the input is invalid.
 */
export async function readProjectInput(
  request: Request,
  rules: VulnerabilityRules,
  { pick = (body) => body, ...bodyOptions }: ReadProjectInputOptions = {},
): Promise<ProjectInputRead> {
  const body = await readJsonBody(request, bodyOptions);
  if (!body.ok) return body;

  const result = validateProjectInput(pick(body.value), rules, { unknownFields: "reject" });
  if (!result.ok) return { ok: false, response: validationFailed(result.errors as Record<string, string>) };
  return { ok: true, value: result.value, body: body.value };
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
