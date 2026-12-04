/**
 * Imports the three JSON datasets as a new dataset version (ticket 04).
 *
 *   npm run db:import                  # data/ into DATABASE_URL
 *   npm run db:import -- --dry-run     # validate and print the checksum; no database
 *   npm run db:import -- --dir <path>  # read the files from another folder
 *
 * The lib/data.ts validators run first: invalid data is rejected and nothing
 * is written. Unchanged data (same checksum) is not imported again. The new
 * version is not live until `npm run db:promote <version>`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { DataValidationError } from "@/lib/data";
import { DATASET_FILES, importDataset, prepareDataset, type RawDatasetFiles } from "@/lib/server/datasets";
import { exitWith, withDatabase } from "./db-dataset-cli";

function readFiles(dir: string): RawDatasetFiles {
  const read = (file: string) => {
    const path = join(dir, file);
    try {
      return JSON.parse(readFileSync(path, "utf8")) as unknown;
    } catch (error) {
      throw new DataValidationError(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  return {
    climate: read(DATASET_FILES.climate),
    vulnerability: read(DATASET_FILES.vulnerability),
    interventions: read(DATASET_FILES.interventions),
  };
}

async function main() {
  const { values } = parseArgs({
    options: { "dry-run": { type: "boolean", default: false }, dir: { type: "string", default: "data" } },
  });
  const files = readFiles(values.dir!);

  if (values["dry-run"]) {
    const { rows, checksum } = prepareDataset(files);
    console.log(`Valid. Dataset version ${rows.version.version}, checksum ${checksum}.`);
    console.log(
      `  ${rows.locations.length} locations, ${rows.hazards.length} hazards, ${rows.horizons.length} horizons, ` +
        `${rows.severityValues.filter((r) => r.severity === null).length} unavailable severity values, ` +
        `${rows.exposureValues.filter((r) => r.exposure === null).length} unavailable exposure values.`,
    );
    console.log("Dry run: nothing was written.");
    return;
  }

  // Validate before connecting; importDataset validates again before writing.
  prepareDataset(files);
  const result = await withDatabase((db) => importDataset(db, files));
  if (result.status === "unchanged") {
    console.log(
      `Unchanged: this data is already version ${result.version}${result.isLive ? " (live)" : ""}. Nothing was written.`,
    );
    if (!result.isLive) {
      console.log(`Version ${result.version} is not the live version. To make it live: npm run db:promote ${result.version}`);
    }
  } else {
    console.log(`Imported dataset version ${result.version} (${result.id}), checksum ${result.checksum}.`);
    console.log(`It is not live yet. To make it live: npm run db:promote ${result.version}`);
  }
}

main().catch((error: unknown) => {
  exitWith(error instanceof DataValidationError ? "Rejected, nothing was written:" : "Import failed:", error);
});
