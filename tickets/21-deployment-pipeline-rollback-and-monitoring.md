# Ticket 21: [Operations] Deployment pipeline, rollback and monitoring

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#23](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/23)  
**Labels:** backend, operations, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Update the build and deploy pipeline (architecture §12) for a system with a database, and add monitoring.

## Deployment and rollback
- Migrations run automatically in the deploy pipeline before the new version takes traffic; previews migrate their own database branch.
- Expand/contract migrations (#5) so promoting a previous Vercel deployment is still a safe rollback.
- Rollback runbook: app rollback (promote previous deployment), dataset rollback (promote previous dataset version, #6), database restore (point-in-time, #4).
- Replace §12 'data and code are versioned together, so every deployment is self-consistent' with the new rule.

## Monitoring
- Structured server logs with a request id; Vercel log drain or equivalent.
- Error monitoring with **Vercel's built-in logs and observability** only (no third-party service, §16.3): server errors logged with a request id, browser errors sent to a small logging endpoint, personal data left out.
- Scheduled check of `/api/v1/health` (e.g. a GitHub Actions cron); alert to the team on failure or a spike in 5xx/429.
- Basic dashboard: request rate, error rate, latency of save, database connections.

## Acceptance criteria
- [ ] A preview deployment migrates its own database branch automatically.
- [ ] The rollback runbook is in the repo and has been rehearsed once on a preview.
- [x] A forced error appears in Vercel logs within a minute, without personal data.
- [ ] The health-check alert fires when the API is down.

## Depends on
#3, #4, #5
