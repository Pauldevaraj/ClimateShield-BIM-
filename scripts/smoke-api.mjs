// Smoke test for the built server (run after `npm run build`):
//   1. `next start` without APP_ENV must exit non-zero with a clear message.
//   2. `next start` with APP_ENV=test must serve GET /api/v1/health with 200.
// Usage: npm run smoke:api
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const NEXT_BIN = "node_modules/next/dist/bin/next";

function start(port, extraEnv, { unsetAppEnv = false } = {}) {
  const env = { ...process.env, ...extraEnv };
  if (unsetAppEnv) delete env.APP_ENV;
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port)], { env });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const exited = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  return { child, exited, output: () => output };
}

function fail(message, output) {
  console.error(`✗ ${message}`);
  if (output) console.error(output);
  process.exit(1);
}

// 1. Missing configuration stops the server.
{
  const server = start(3911, {}, { unsetAppEnv: true });
  const code = await Promise.race([server.exited, delay(20_000).then(() => "timeout")]);
  if (code === "timeout") {
    server.child.kill();
    fail("server kept running without APP_ENV", server.output());
  }
  if (code === 0) fail("server exited with code 0 without APP_ENV", server.output());
  if (!server.output().includes("APP_ENV is missing")) {
    fail("server exited without the expected configuration message", server.output());
  }
  console.log(`✓ server refuses to start without APP_ENV (exit ${code})`);
}

// 2. Health endpoint responds when configured.
{
  const port = 3912;
  const server = start(port, { APP_ENV: "test" });
  try {
    let res;
    for (let i = 0; i < 40 && !res; i++) {
      await delay(250);
      res = await fetch(`http://127.0.0.1:${port}/api/v1/health`).catch(() => undefined);
    }
    if (!res) fail("health endpoint never answered", server.output());
    const body = await res.json();
    if (res.status !== 200 || body?.data?.status !== "ok") {
      fail(`unexpected health response ${res.status}: ${JSON.stringify(body)}`, server.output());
    }
    console.log(`✓ GET /api/v1/health → 200 ${JSON.stringify(body.data)}`);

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
