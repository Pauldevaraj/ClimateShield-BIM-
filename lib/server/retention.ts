/**
 * Scheduled deletion (ticket 13, architecture §16.3 retention).
 *
 * Server-only. Two rules, both run by the daily job:
 *
 *   - Projects saved without an account (owner_id NULL) are deleted after
 *     12 months without changes (projects.updated_at).
 *   - A deleted account's projects are removed within 30 days. Deleting an
 *     account already deletes its projects at once; this is the backstop for
 *     any project whose owner no longer exists in Neon Auth's user table.
 *
 * Assessments go with their project (ON DELETE CASCADE). Nothing here ever
 * touches a project whose owner still exists.
 */
import { and, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/server/db";
import { projects } from "@/lib/server/schema";

export const ANONYMOUS_RETENTION_MONTHS = 12;

/** The cut-off for anonymous projects: the same day and time 12 months before `now` (UTC). */
export function anonymousCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - ANONYMOUS_RETENTION_MONTHS);
  return cutoff;
}

export interface RetentionResult {
  anonymousDeleted: number;
  orphanedDeleted: number;
  /** False when Neon Auth's user table is missing (e.g. a branch without Neon Auth): the orphan rule was skipped. */
  ownerCheckRan: boolean;
}

/** Runs both retention rules once. Safe to run any number of times. */
export async function runRetention(db: Database, now: Date = new Date()): Promise<RetentionResult> {
  const anonymous = await db
    .delete(projects)
    .where(and(isNull(projects.ownerId), lt(projects.updatedAt, anonymousCutoff(now))))
    .returning({ id: projects.id });

  const [{ exists }] = (
    await db.execute<{ exists: boolean }>(sql`select to_regclass('neon_auth.user') is not null as exists`)
  ).rows;
  if (!exists) return { anonymousDeleted: anonymous.length, orphanedDeleted: 0, ownerCheckRan: false };

  const orphaned = await db
    .delete(projects)
    .where(
      sql`${projects.ownerId} is not null and not exists (select 1 from neon_auth."user" u where u.id::text = ${projects.ownerId})`,
    )
    .returning({ id: projects.id });

  return { anonymousDeleted: anonymous.length, orphanedDeleted: orphaned.length, ownerCheckRan: true };
}
