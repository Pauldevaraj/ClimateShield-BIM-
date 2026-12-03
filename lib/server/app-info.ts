import packageJson from "@/package.json";
import { climateDataset } from "@/lib/data";

/** Application version from package.json. */
export const APP_VERSION: string = packageJson.version;

export interface DatasetVersionInfo {
  version: string;
  /**
   * Where the version comes from. Until datasets are imported into the
   * database (ticket 04), the live dataset is the JSON bundled with the app.
   */
  source: "bundled";
}

export function liveDatasetVersion(): DatasetVersionInfo {
  return { version: climateDataset.meta.version, source: "bundled" };
}
