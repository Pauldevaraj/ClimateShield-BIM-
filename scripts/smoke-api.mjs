// Smoke test for the built server (run after `npm run build`):
//   1. `next start` without APP_ENV and DATABASE_URL must exit non-zero with a clear message.
//   2. `next start` with config must serve GET /api/v1/health.
//      - With SMOKE_DATABASE_URL set (a real database): expects 200, database ok.
//      - Without it: points at an unresolvable host and expects a clean 503
//        "degraded" envelope, proving the database check fails safely.
// Usage: npm run smoke:api
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const NEXT_BIN = "node_modules/next/dist/bin/next";

const realDatabaseUrl = process.env.SMOKE_DATABASE_URL?.trim() || undefined;
const UNREACHABLE_DATABASE_URL = "postgresql://smoke:smoke@db.invalid/smoke";

const children = new Set();

function start(port, extraEnv, { unsetConfig = false } = {}) {
  const env = { ...process.env, ...extraEnv };
  if (unsetConfig) {
    // Empty, not deleted: Next.js would otherwise fill them from .env.local.
    // An empty value counts as missing (lib/server/config.ts).
    env.APP_ENV = "";
    env.DATABASE_URL = "";
  }
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port)], { env });
  children.add(child);
  child.on("exit", () => children.delete(child));
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const exited = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  return { child, exited, output: () => output };
}

function fail(message, output) {
  console.error(`✗ ${message}`);
  if (output) console.error(output);
  for (const child of children) child.kill(); // never leave a server holding the port
  process.exit(1);
}

// 1. Missing configuration stops the server.
{
  const server = start(3911, {}, { unsetConfig: true });
  const code = await Promise.race([server.exited, delay(20_000).then(() => "timeout")]);
  if (code === "timeout") {
    server.child.kill();
    fail("server kept running without configuration", server.output());
  }
  if (code === 0) fail("server exited with code 0 without configuration", server.output());
  for (const expected of ["APP_ENV is missing", "DATABASE_URL is missing"]) {
    if (!server.output().includes(expected)) {
      fail(`server exited without the message "${expected}"`, server.output());
    }
  }
  console.log(`✓ server refuses to start without APP_ENV and DATABASE_URL (exit ${code})`);
}

// 2. Health endpoint responds when configured.
{
  const port = 3912;
  const server = start(port, {
    APP_ENV: "test",
    DATABASE_URL: realDatabaseUrl ?? UNREACHABLE_DATABASE_URL,
  });
  try {
    let res;
    for (let i = 0; i < 40 && !res; i++) {
      await delay(250);
      res = await fetch(`http://127.0.0.1:${port}/api/v1/health`).catch(() => undefined);
    }
    if (!res) fail("health endpoint never answered", server.output());
    const body = await res.json();
    const [wantStatus, wantHealth, wantDb] = realDatabaseUrl
      ? [200, "ok", "ok"]
      : [503, "degraded", "unreachable"];
    if (
      res.status !== wantStatus ||
      body?.data?.status !== wantHealth ||
      body?.data?.database?.status !== wantDb
    ) {
      fail(`unexpected health response ${res.status}: ${JSON.stringify(body)}`, server.output());
    }
    console.log(`✓ GET /api/v1/health → ${res.status} ${JSON.stringify(body.data)}`);

    const missing = await fetch(`http://127.0.0.1:${port}/api/v1/does-not-exist`);
    const missingBody = await missing.json();
    if (missing.status !== 404 || missingBody?.error?.code !== "not_found") {
      fail(`unknown API path gave ${missing.status}: ${JSON.stringify(missingBody)}`);
    }
    console.log("✓ unknown API path → 404 JSON envelope");
  } finally {
    server.child.kill();
  }
}
