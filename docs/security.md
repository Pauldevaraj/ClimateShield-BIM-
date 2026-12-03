# API protection

Ticket 20 ([#22](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/22)), architecture §12.3 and D14. What protects `/api/v1`, where it lives and how to check it.

| Protection | Where | Answer |
| --- | --- | --- |
| Rate limit per IP | Vercel Firewall, [`security/firewall-rules.json`](../security/firewall-rules.json) | `429` (from the Firewall, not the app) |
| Body size (16 KB) | [`lib/server/json-body.ts`](../lib/server/json-body.ts) | `413 payload_too_large` |
| JSON only | same | `415 unsupported_media_type` |
| Strict JSON, object only, no unknown top-level fields | same | `400 bad_request` |
| No unknown input fields | [`lib/schema.ts`](../lib/schema.ts) (`unknownFields: "reject"`) | `422 validation_failed` |
| Same-origin writes | [`proxy.ts`](../proxy.ts) | `403 forbidden` |
| Random, unlisted project ids; edit token | [`lib/server/project-access.ts`](../lib/server/project-access.ts) | `404 not_found` / `403 forbidden` |
| Security headers | [`lib/security-headers.ts`](../lib/security-headers.ts) via `next.config.ts` | — |
| No internals in errors | [`lib/server/api-response.ts`](../lib/server/api-response.ts) (`withErrorHandling`) | `500 internal_error` |
| Dependency audit | CI `npm run audit:prod`; [`.github/dependabot.yml`](../.github/dependabot.yml) | CI fails |

Every check runs before anything is written: endpoints with a body must call `readProjectInput` (a test enforces it), which calls `readJsonBody`.

## Rate limits (Vercel Firewall)

Decided in §16.3. Two custom rules, matched on the path prefix `/api/v1/` and counted per client IP in a fixed 60-second window:

| Rule | Matches | Limit |
| --- | --- | --- |
| `api-v1-writes-per-ip` | `POST`, `PUT`, `PATCH`, `DELETE` | 10 per minute |
| `api-v1-reads-per-ip` | every method | 120 per minute |

Accounts (ticket 13) add two rules on `/api/auth/` (Neon Auth's proxy), counted per IP in a fixed 5-minute window:

| Rule | Matches | Limit |
| --- | --- | --- |
| `auth-sign-in-per-ip` | `POST /api/auth/sign-in…` | 5 per 5 minutes (the sign-in page then says "Too many attempts. Wait a few minutes and try again.") |
| `auth-writes-per-ip` | `POST /api/auth/…` (sign-up, password reset, sign-out) | 20 per 5 minutes |

PDF reports (ticket 16) are drawn on the server, so they have their own rule, `report-pdf-per-ip`: `GET /api/v1/assessments/…/report.pdf`, 20 per minute per IP.

Neon Auth also limits attempts on its side. The 12-character password minimum is enforced by the proxy (`lib/auth/password-guard.ts`) for sign-up and reset; Neon Auth's own minimum is 8, and its settings have no option to raise it, so a request sent straight to the Neon Auth URL (not through this app) is checked only against 8. Neon Auth accepts browser requests only from trusted origins.

A normal visit makes one reference-data request; a save is one write. The limits are generous for people and tight for scripts. Over the limit the Firewall answers `429` before the function runs, so a flood costs no function time or database queries.

The rules are code: edit `security/firewall-rules.json`, then apply it. Rules are matched by name, so re-applying updates them in place; rules not in the file are left alone.

```bash
npm run firewall:apply -- --dry-run
```

```bash
VERCEL_TOKEN=... VERCEL_PROJECT_ID=prj_syWfJG2efSmkJBfit2NOIo5aK2e7 VERCEL_TEAM_ID=team_AaSr90VCSLG693d26iNMwz0R npm run firewall:apply
```

The Firewall is per project, so the rules also apply to the production (demo) deployment. That deployment has no `/api` routes, so they never match there and the demo is unaffected.

Rate limiting cannot be tested locally (the Firewall only runs on Vercel). The automated check belongs to the API tests in ticket 06 ([#8](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/8)): send 11 writes in a minute to a preview deployment and expect the 11th to get `429`.

## Request bodies

`readJsonBody(request, { maxBytes, allowedFields })`:

- `Content-Length` over the limit gets `413` before anything is read. A body without `Content-Length` (chunked) is read only up to the limit and then dropped.
- `Content-Type` must be `application/json`. This also stops cross-site HTML forms, which can only send `text/plain`, `multipart/form-data` or `application/x-www-form-urlencoded` without a CORS preflight.
- The body must be valid UTF-8 and valid JSON, and a JSON object.
- With `allowedFields`, any other top-level field gets `400`.

`readProjectInput` validates the input with `unknownFields: "reject"`. The form keeps the default `"drop"`, because its state may hold more than the input. An unknown field gets `422`, with the message under `input` (top level) or `characteristics`:

```json
{ "error": { "code": "validation_failed", "message": "Some fields need attention.",
  "fields": { "input": "Remove unknown field: admin." } } }
```

## Same-origin only

No response sends CORS headers, so another site's scripts cannot read the API. `proxy.ts` (runs only on `/api/*`) also refuses `POST`, `PUT`, `PATCH` and `DELETE` with `403` when the browser says the request came from another origin (`Sec-Fetch-Site` other than `same-origin`/`none`, or a foreign `Origin`, including `null`). Requests with neither header are not browser requests and pass. A Vercel preview URL is a different origin from production, so each deployment only accepts writes from its own page.

## Anonymous projects (D14)

For the saving endpoints in ticket 07 ([#9](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/9)):

- Ids are random UUIDs from the database (`gen_random_uuid()`), never sequential. `parseProjectId` answers a malformed id exactly like an unknown one (`404`).
- `GET /api/v1/projects` (ticket 14) lists only the signed-in user's own projects. Anonymous projects are never listed; a test checks the query filters by owner.
- An anonymous save calls `createEditToken()`, stores only `hash` in `projects.edit_token_hash` and returns `token` to the creator once.
- Reading a project needs only its id. Every change calls `requireEditToken(request, project)`, which wants `Authorization: Bearer <token>` and compares hashes in constant time. A missing and a wrong token get the same `403`. A project with no token hash (owned by an account, #15) cannot be changed with a token.

## Security headers

Set for every path in `next.config.ts` from `lib/security-headers.ts`:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` (page) | `default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src 'self'`; `connect-src 'self'`; `frame-src 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` |
| `Content-Security-Policy` (`/api/*`) | `default-src 'none'; frame-ancestors 'none'` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | camera, microphone, geolocation, payment, USB off |
| `Cross-Origin-Opener-Policy` | `same-origin` |

`X-Powered-By` is turned off.

**Why `'unsafe-inline'` for scripts.** The page is statically prerendered (§10.3). A CSP nonce needs a per-request render, which would make the page dynamic and slower, and would no longer work as the offline-capable static page the demo relies on. Next.js puts small inline bootstrap scripts in the HTML, so they need `'unsafe-inline'`. Everything else is limited to this origin: no third-party scripts, `connect-src 'self'`, no plugins, no framing. The page shows no user-supplied HTML (React escapes all text). Revisit if pages become dynamic (accounts, #15).

On preview deployments only (`VERCEL_ENV=preview`), the CSP also allows `https://vercel.live` and its assets so the Vercel toolbar works. `next dev` also allows `'unsafe-eval'`.

**Check on a preview:** open the preview URL in [securityheaders.com](https://securityheaders.com) (expect A or better; previews behind Vercel Authentication need a protection-bypass link), and with `curl -sI <preview>/` and `curl -sI <preview>/api/v1/health`.

## Dependencies and secrets

- CI runs `npm run audit:prod` (`npm audit --omit=dev --audit-level=high`) before the build. A high or critical advisory in a production dependency fails the build. Fix it with an upgrade, or with an `overrides` entry in `package.json` if the fix is only in a nested dependency. Example: `next` 15 pins `postcss` 8.4.31, which has advisories; `overrides.next.postcss` lifts it to `^8.5.34` until Next is upgraded.
- Advisories in dev-only tools (`vitest`, `drizzle-kit`) need major upgrades. They do not ship, and Dependabot raises them as pull requests.
- **Owner, in GitHub Settings → Advanced Security:** turn on Dependabot alerts, Dependabot security updates, Secret scanning and Push protection. These are repository settings, not files.
