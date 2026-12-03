import type { Database } from "@/lib/server/db";
import { findDatasetVersion, loadDatasetVersion } from "@/lib/server/datasets";

/** The disclaimer of the dataset version a saved result was calculated with. Server-only. */
export async function disclaimerFor(db: Database, version: string): Promise<string> {
  const info = await findDatasetVersion(db, version);
  const loaded = info ? await loadDatasetVersion(db, info.id) : null;
  if (!loaded) throw new Error(`dataset version ${version} of a saved project is missing`);
  return loaded.data.climate.meta.disclaimer;
}
