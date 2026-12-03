// Contract check for any API response (ticket 06): its status must be in the
// endpoint's contract (or the common ones), and its body must match that
// status's schema. Reads a clone, so the caller can still read the response.
import { expect } from "vitest";
import { COMMON_RESPONSES, ENDPOINTS, type HttpMethod } from "@/lib/server/api-contract";

export async function expectMatchesContract(res: Response, method: HttpMethod, path: string): Promise<Response> {
  const endpoint = ENDPOINTS.find((e) => e.method === method && e.path === path);
  expect(endpoint, `${method} ${path} is not in the contract`).toBeDefined();
  const contract = endpoint!.responses[res.status] ?? COMMON_RESPONSES[res.status];
  expect(contract, `${method} ${path}: status ${res.status} is not in the contract`).toBeDefined();
  const copy = res.clone();
  if (contract.body === null) {
    expect(await copy.text(), `${method} ${path} ${res.status} must have no body`).toBe("");
    return res;
  }
  expect(copy.headers.get("content-type")).toMatch(/^application\/json/);
  const parsed = contract.body.safeParse(await copy.json());
  expect(
    parsed.success,
    parsed.success ? "" : `${method} ${path} ${res.status}: ${JSON.stringify(parsed.error.issues, null, 2)}`,
  ).toBe(true);
  return res;
}
