import { timingSafeEqual } from "node:crypto";
import { notFound, ok, withErrorHandling } from "@/lib/server/api-response";
import { getDb } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { runRetention } from "@/lib/server/retention";

/**
 * The daily deletion job (ticket 13), called by Vercel Cron (vercel.json).
 *
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET, or
 * with any other header, this is an ordinary 404, so the job can't be found or
 * triggered from outside.
 */
export const dynamic = "force-dynamic";

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 32) return false;
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(request.headers.get("authorization") ?? "", "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const GET = withErrorHandling(async (request: Request) => {
  if (!authorised(request)) return notFound();
  const result = await runRetention(getDb());
  log("info", "retention job", { ...result });
  return ok(result);
});
