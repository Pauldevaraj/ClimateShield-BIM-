// Checks GET /api/v1/health on a deployment (ticket 21). Used by the scheduled
// "Health check" workflow (.github/workflows/health.yml).
//
//   node scripts/health-check.mjs https://climateshield-bim-mockups-git-main-paul-bd79.vercel.app
//
// Healthy means HTTP 200 and data.status "ok" (the database answered).
// Tries ATTEMPTS times, WAIT_MS apart, so one Neon cold start or a network blip
// does not raise an alert. Exit 0 = healthy, 1 = down. Prints one summary line
// per attempt; with GITHUB_OUTPUT set it also writes `summary=` for the alert.
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const ATTEMPTS = Number(process.env.HEALTH_ATTEMPTS ?? 3);
const WAIT_MS = Number(process.env.HEALTH_WAIT_MS ?? 20_000);
const TIMEOUT_MS = 15_000;

function healthUrl(base) {
  const url = new URL(base);
  if (!url.pathname.endsWith("/api/v1/health")) url.pathname = url.pathname.replace(/\/$/, "") + "/api/v1/health";
  return url.toString();
}

async function attempt(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "Cache-Control": "no-store" } });
    const ms = Date.now() - started;
    let body;
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
    const status = body?.data?.status;
    const database = body?.data?.database?.status;
    const requestId = res.headers.get("x-request-id") ?? res.headers.get("x-vercel-id") ?? "none";
    const healthy = res.status === 200 && status === "ok";
    return {
      healthy,
      line: `HTTP ${res.status}, status ${status ?? "n/a"}, database ${database ?? "n/a"}, ${ms} ms, request ${requestId}`,
    };
  } catch (error) {
    const reason = error?.name === "TimeoutError" ? `no answer within ${TIMEOUT_MS} ms` : error?.cause?.code ?? error?.message ?? String(error);
    return { healthy: false, line: `request failed: ${reason}` };
  }
}

const base = process.argv[2] ?? process.env.HEALTH_URL;
if (!base) {
  console.error("Usage: node scripts/health-check.mjs <deployment URL>");
  process.exit(2);
}
const url = healthUrl(base);

let last;
for (let i = 1; i <= ATTEMPTS; i++) {
  last = await attempt(url);
  console.log(`${last.healthy ? "✓" : "✗"} attempt ${i}/${ATTEMPTS}: ${url} → ${last.line}`);
  if (last.healthy) break;
  if (i < ATTEMPTS) await delay(WAIT_MS);
}

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `summary=${url} → ${last.line}\n`);
}
process.exit(last.healthy ? 0 : 1);
