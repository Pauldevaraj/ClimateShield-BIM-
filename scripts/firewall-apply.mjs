#!/usr/bin/env node
/**
 * Applies security/firewall-rules.json to the Vercel project's Firewall
 * (ticket 20). Rules are matched by name: existing ones are updated, new ones
 * inserted, and rules not in the file are left alone.
 *
 *   VERCEL_TOKEN=... VERCEL_PROJECT_ID=prj_... VERCEL_TEAM_ID=team_... npm run firewall:apply
 *   npm run firewall:apply -- --dry-run     # prints the changes, sends nothing
 *
 * The Firewall is project-wide: these rules also cover the production (demo)
 * deployment, which has no /api routes, so they never match there.
 */
import { readFileSync } from "node:fs";

const API = "https://api.vercel.com";
const dryRun = process.argv.includes("--dry-run");
const { rules } = JSON.parse(readFileSync(new URL("../security/firewall-rules.json", import.meta.url), "utf8"));

for (const rule of rules) {
  if (!rule.name || !rule.conditionGroup?.length || !rule.action?.mitigate?.action) {
    throw new Error(`Invalid rule: ${JSON.stringify(rule)}`);
  }
}

const { VERCEL_TOKEN, VERCEL_PROJECT_ID, VERCEL_TEAM_ID } = process.env;
if (dryRun && !VERCEL_TOKEN) {
  for (const rule of rules) console.log(`would upsert: ${rule.name} — ${rule.description}`);
  process.exit(0);
}
if (!VERCEL_TOKEN || !VERCEL_PROJECT_ID) {
  console.error("Set VERCEL_TOKEN and VERCEL_PROJECT_ID (and VERCEL_TEAM_ID for a team project).");
  process.exit(1);
}

const query = new URLSearchParams({ projectId: VERCEL_PROJECT_ID, ...(VERCEL_TEAM_ID ? { teamId: VERCEL_TEAM_ID } : {}) });
async function call(method, path, body) {
  const response = await fetch(`${API}${path}?${query}`, {
    method,
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const active = await call("GET", "/v1/security/firewall/config/active").catch((error) => {
  if (String(error.message).includes(" 404 ")) return { rules: [] };
  throw error;
});
const existing = new Map((active?.rules ?? []).map((r) => [r.name, r.id]));

for (const rule of rules) {
  const id = existing.get(rule.name);
  const change = id ? { action: "rules.update", id, value: rule } : { action: "rules.insert", id: null, value: rule };
  if (dryRun) {
    console.log(`would ${id ? "update" : "insert"}: ${rule.name}`);
    continue;
  }
  await call("PATCH", "/v1/security/firewall/config", change);
  console.log(`${id ? "updated" : "inserted"}: ${rule.name}`);
}
