/**
 * Reads a save request (POST and PUT /api/v1/projects): `{ input, appliedHazards }`,
 * validated against the live dataset (ticket 07). Server-only.
 */
import { parseAppliedHazards } from "@/lib/project-api";
import type { InputSnapshot } from "@/lib/snapshot";
import type { LoadedDataset } from "@/lib/server/datasets";
import { readProjectInput, validationFailed, type Checked } from "@/lib/server/project-input";

export async function readSaveRequest(request: Request, live: LoadedDataset): Promise<Checked<InputSnapshot>> {
  const input = await readProjectInput(request, live.data.vulnerability, {
    pick: (body) => body.input,
    allowedFields: ["input", "appliedHazards"],
  });
  if (!input.ok) return input;
  const applied = parseAppliedHazards(input.body.appliedHazards);
  if (!applied.ok) return { ok: false, response: validationFailed({ appliedHazards: applied.message }) };
  return { ok: true, value: { input: input.value, appliedHazards: applied.value } };
}
