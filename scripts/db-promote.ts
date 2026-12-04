/**
 * Makes one imported dataset version live (ticket 04).
 *
 *   npm run db:promote -- <version>   # e.g. npm run db:promote -- 0.2.0
 *   npm run db:promote                # list versions and recent promotions (no change)
 *
 * New saves and the reference-data API use the live version; saved
 * assessments keep the version they were calculated with. Every promotion is
 * recorded in dataset_promotions with PROMOTED_BY (or the operating-system
 * user) and the database role. To roll data back, promote the earlier version.
 */
import { userInfo } from "node:os";
import { listDatasetPromotions, listDatasetVersions, promoteDataset } from "@/lib/server/datasets";
import { exitWith, withDatabase } from "./db-dataset-cli";

function operator(): string {
  const fromEnv = process.env.PROMOTED_BY?.trim();
  if (fromEnv) return fromEnv.slice(0, 200);
  try {
    return userInfo().username || "unknown";
  } catch {
    return "unknown";
  }
}

async function main() {
  const version = process.argv[2]?.trim();

  await withDatabase(async (db) => {
    if (!version) {
      const versions = await listDatasetVersions(db);
      console.log("Nothing promoted: no version given. Usage: npm run db:promote -- <version>\n\nDataset versions:");
      if (versions.length === 0) console.log("  (none; run npm run db:import)");
      for (const v of versions) {
        console.log(
          `  ${v.isLive ? "*" : " "} ${v.version.padEnd(10)} imported ${v.importedAt.toISOString()}` +
            `  checksum ${v.checksum.slice(0, 12)}${v.isLive ? "  LIVE" : ""}`,
        );
      }
      const promotions = await listDatasetPromotions(db);
      if (promotions.length > 0) {
        console.log("\nRecent promotions:");
        for (const p of promotions) {
          console.log(`  ${p.promotedAt.toISOString()}  ${p.version.padEnd(10)} by ${p.promotedBy} (${p.databaseRole})`);
        }
      }
      return;
    }

    const result = await promoteDataset(db, version, operator());
    if (result.status === "already-live") {
      console.log(`Dataset version ${version} is already live. Nothing changed.`);
    } else {
      console.log(
        `Promoted dataset version ${version} to live (was ${result.previousVersion ?? "none"}). Recorded in dataset_promotions.`,
      );
    }
  });
}

main().catch((error: unknown) => exitWith("Promotion failed:", error));
