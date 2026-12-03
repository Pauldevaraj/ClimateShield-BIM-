# Ticket 23: [Operations] Go live: production database, launch settings and open checks

**GitHub issue:** to be created  
**Labels:** operations, backend, security, post-mvp

> **Post-MVP.** Part of the backlog approved in architecture §16.1. Nothing here touches the `demo` branch or the January 2027 demonstration (§16.2). Steps marked **owner** need Paul's go-ahead at the time, because they change production and cannot simply be undone.

## Summary
Everything needed to move the backend from previews to production after the January 2027 demonstration, and to close the checks that earlier tickets left open. Added by the ticket-versus-architecture review on 3 December 2026.

## Production database
- **Owner:** run the *Migrate production database* workflow on the empty Neon `production` branch, then import and promote the dataset version that `main` bundles (`npm run db:import`, `npm run db:promote`). Check `/api/v1/health` reports the database and the live version.
- Revisit the 6-hour point-in-time restore window before accounts store real user data (§16.3 says to revisit it then). Record the decision in §16.3.

## Switching production
- **Owner:** after the demonstration, change the Vercel production branch from `demo` to `main` and update the *Ignored Build Step* to match (§16.2). Keep the `demo` deployment reachable until the switch has been checked.
- Production environment variables set in Vercel (database URL, Neon Auth, Blob token), none in the repository.
- Apply the Firewall rate-limit rules to production (`npm run firewall:apply`) and check a 429.
- **Owner:** turn on GitHub branch protection for `main` requiring the `check` and `migrations` checks.

## Scheduled jobs
- One scheduling method for all background work. **Proposed, owner to confirm (§16.4):** Vercel Cron Jobs (part of the approved Vercel platform) calling protected routes under `/api/v1/jobs/*`, authorised by a secret (`CRON_SECRET`) and refused otherwise (404).
- Jobs: retry failed or stalled IFC jobs (#17), delete IFC files 24 hours after parsing (#17), delete anonymous projects untouched for 12 months (#15), delete a deleted account's data within 30 days (#15). Each job is idempotent, logs counts without personal data, and has a test.

## Launch dependencies
- Next.js 16 on `main` for Neon Auth's supported package (approved 3 December 2026); `demo` stays on 15.5.
- Resend as Neon Auth's SMTP sender before accounts launch (§16.3).
- IFC malware scan: the owner chooses a scanner before uploads are open to the public (§16.4). Until then, IFC upload stays off in production.
- The privacy notice approved by the owner (PDPA, cross-border transfer to Singapore).

## Monitoring still to do (§12.3)
- An alert on a spike in 5xx or 429 responses.
- A basic dashboard: request rate, error rate, save latency, database connections.

## Open acceptance criteria on closed issues
These issues are closed but their ticket files still have unticked criteria. For each one, tick it with evidence (a link to a test, run or preview) or reopen the issue.
- #4 (ticket 02): local development against `development`, and a deployment reaching `production`.
- #5 (ticket 03): all five criteria (the schema is built; the boxes were never ticked).
- #6 (ticket 04): round-trip deep-equal, checksum no-op, promotion behaviour.
- #7 (ticket 05): 422 with per-field errors and nothing written.
- #8 (ticket 06): API tests on a database branch in CI and no branch left behind. These are skipped while CI has no Neon API key, so the owner decides whether to add one.
- #9–#14 (tickets 07–12): preview checks on desktop and at 390 px, accessibility, and the §12.2 walkthrough offline.
- #21 (ticket 19), #22 (ticket 20), #23 (ticket 21): all unticked criteria, including the 429 test, the security-headers grade, the rollback rehearsal and the health-check alert.

## Acceptance criteria
- [ ] The production database is migrated, the dataset is live, and `/api/v1/health` reports both.
- [ ] Production deploys from `main`; the demo deployment was kept until the switch was checked.
- [ ] Every scheduled job runs on Vercel Cron, refuses calls without the secret, and is tested.
- [ ] The 5xx/429 alert fires in a rehearsal.
- [ ] Every open criterion listed above is ticked with evidence or its issue is reopened.
- [ ] Architecture §0, §12.3 and §16 describe production as it now runs.

## Depends on
#15, #17 (for their jobs), the January 2027 demonstration (for the switch)
