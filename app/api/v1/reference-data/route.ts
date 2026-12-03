import { apiError, ok, withErrorHandling } from "@/lib/server/api-response";
import {
  findDatasetVersion,
  getLiveVersionInfo,
  loadDatasetVersion,
  type DatasetVersionInfo,
} from "@/lib/server/datasets";
import { getDb } from "@/lib/server/db";
import type { ReferenceData } from "@/lib/reference-data";

// Reads the database on request; never a build-time copy.
export const dynamic = "force-dynamic";

/** Live pointer: caches may keep it but must revalidate (cheap, by ETag). */
const LIVE_CACHE = "public, no-cache";
/** A named version never changes (the import refuses changed data under an existing version). */
const VERSION_CACHE = "public, max-age=31536000, immutable";

const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,49}$/;

const etagFor = (info: DatasetVersionInfo) => `"${info.checksum}"`;

function notModified(request: Request, etag: string): boolean {
  const header = request.headers.get("if-none-match");
  if (!header) return false;
  return header.split(",").some((tag) => {
    const t = tag.trim();
    return t === "*" || t === etag || t === `W/${etag}`;
  });
}

/**
 * GET /api/v1/reference-data              the live dataset version
 * GET /api/v1/reference-data?version=0.2.0 a specific version (saved projects)
 *
 * The whole dataset the browser needs: options, labels, coordinates, rules,
 * bands, climate values with nulls, provenance, assumptions, disclaimer and
 * validation sources. A few KB. ETag is the version's checksum.
 */
export const GET = withErrorHandling(async (request: Request) => {
  const requested = new URL(request.url).searchParams.get("version");
  if (requested !== null && !VERSION_PATTERN.test(requested)) {
    return apiError(400, "bad_request", "version must be a dataset version such as 0.2.0.");
  }

  const db = getDb();
  const info = requested === null ? await getLiveVersionInfo(db) : await findDatasetVersion(db, requested);
  if (!info) {
    if (requested !== null) return apiError(404, "not_found", `No dataset version ${requested}.`);
    console.error("[api] no live dataset version; run npm run db:import and npm run db:promote");
    return apiError(503, "service_unavailable", "Reference data is not available. Try again later.");
  }

  const etag = etagFor(info);
  const cacheControl = requested === null ? LIVE_CACHE : VERSION_CACHE;
  if (notModified(request, etag)) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": cacheControl } });
  }

  const loaded = await loadDatasetVersion(db, info.id);
  if (!loaded) throw new Error(`dataset version ${info.version} disappeared while loading`);

  const body: ReferenceData = {
    version: loaded.version,
    checksum: loaded.checksum,
    climate: loaded.data.climate,
    vulnerability: loaded.data.vulnerability,
    interventions: loaded.data.interventions,
  };
  return ok(body, { headers: { ETag: etag, "Cache-Control": cacheControl } });
});
