# Ticket 01: [Backend] API scaffold

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#3](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/3)  
**Labels:** backend, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Set up the server side of the existing Next.js app so later tickets have somewhere to put API endpoints.

## Scope
- Next.js route handlers under `app/api/` with a versioned prefix (`/api/v1`).
- Shared JSON response and error envelope (`{ data }` / `{ error: { code, message, fields? } }`); never return stack traces.
- Typed configuration loaded from environment variables, failing fast when one is missing.
- `GET /api/v1/health` returning status, app version and live dataset version.
- Extend CI (`.github/workflows/ci.yml`) so `npm run check` covers the API code.
- The page itself stays statically prerendered; only `/api/*` runs on the server (architecture §10.3 as amended in #20).

## Acceptance criteria
- [x] `GET /api/v1/health` returns 200 locally and on a Vercel preview deployment.
- [x] Missing required environment variables stop the server from starting with a clear message.
- [x] Existing 48 unit tests and `npm run check` still pass.
- [x] README documents the new environment variables and how to run the API locally.

## Depends on
#20

## References
- [architecture.md §10.3 Server and client split](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#103-server-and-client-split)
- [architecture.md §12 Build and deployment](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#12-build-deployment-and-operation)
