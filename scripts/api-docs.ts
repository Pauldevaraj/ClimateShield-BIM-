/**
 * Writes docs/openapi.json from lib/server/api-contract.ts (ticket 06).
 *
 *   npm run api:docs
 *
 * tests/api/contract.test.ts fails when the committed file is out of date.
 */
import { writeFileSync } from "node:fs";
import { buildOpenApi } from "@/lib/server/api-contract";

const target = new URL("../docs/openapi.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
console.log("Wrote docs/openapi.json");
