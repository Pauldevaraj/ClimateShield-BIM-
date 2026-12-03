# Ticket 02: [Database] Provision hosted Postgres database

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#4](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/4)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Create the hosted Postgres database the backend will use, with separate development and production environments.

## Scope
- Neon Postgres 18 project in Singapore (AWS `ap-southeast-1`), already created (architecture §16.3).
- A `production` branch and a `development` branch; each Vercel preview deployment gets its own database branch from development.
- Connection strings stored as Vercel environment variables and local `.env.local` (gitignored); never committed.
- A database API key stored as a **GitHub Actions secret** so CI can create and delete throwaway test branches (used by #8).
- A least-privilege application role separate from the owner role.
- Point-in-time restore on production: the current plan's 6-hour window is accepted for now; document it and revisit before real user data is stored.
- Install **Drizzle ORM** with the Neon serverless driver (decided, §16.3) and add a connection helper.
- Note the cold-start behaviour of a serverless database (first request after idle); this is why live results stay in the browser (#20).

## Acceptance criteria
- [ ] Production and development databases exist and are reachable from local dev and a Vercel preview.
  - *Checked 3 Dec 2026: both branches exist; the Vercel preview reaches `development` (health 200, database ok). Not yet shown: a local `npm run dev` against `development`, and any deployment reaching `production` (not wired to Vercel until the backend ships).*
- [x] No credentials appear in the repository or CI logs.
- [x] `GET /api/v1/health` reports database connectivity.
- [x] README explains how a developer gets a development database connection.
- [x] Restore from backup has been tried once on development and the steps are written down.

## Depends on
#3
