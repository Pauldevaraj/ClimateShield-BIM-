# Ticket 02: [Database] Provision hosted Postgres database

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#4](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/4)  
**Labels:** backend, database, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Create the hosted Postgres database the backend will use, with separate development and production environments.

## Scope
- Create a hosted Postgres project (Neon recommended: serverless, works with Vercel, cheap branching).
- A `production` branch and a `development` branch; Vercel preview deployments use development (or a per-preview branch).
- Store connection strings as Vercel environment variables / local `.env.local` (gitignored); never commit them.
- A least-privilege application role separate from the owner role.
- Enable point-in-time restore / backups on production and document the retention period.
- Choose and install the database client / ORM used by later tickets (e.g. Drizzle or Prisma) and add a connection helper.

## Acceptance criteria
- [ ] Production and development databases exist and are reachable from local dev and a Vercel preview.
- [ ] No credentials appear in the repository or CI logs.
- [ ] `GET /api/v1/health` reports database connectivity.
- [ ] README explains how a developer gets a development database connection.
- [ ] Backup / restore procedure is written down and has been tried once on development.

## Depends on
#3
