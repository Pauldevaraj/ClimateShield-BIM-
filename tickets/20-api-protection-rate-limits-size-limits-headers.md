# Ticket 20: [Security] API protection: rate limits, size limits, headers

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#22](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/22)  
**Labels:** backend, security, foundation, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Protect the public API before anything can be saved, especially while saves are anonymous (before #15).

## Scope
- Rate limiting per IP on write endpoints and on reference data (e.g. Vercel Firewall rules or Upstash rate limiting); 429 with `Retry-After`.
- Request body size limits and strict JSON parsing; reject unknown fields.
- Project ids are random UUIDs; no listing of anonymous projects; ids never sequential.
- Anonymous saved projects are read-only by link; editing requires a secret edit token returned only to the creator (until accounts replace it).
- Same-origin only (no permissive CORS); security headers: Content-Security-Policy, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors.
- Errors never include stack traces, SQL or internal ids.
- `npm audit` / Dependabot in CI; secrets scanning enabled on the repository.

## Acceptance criteria
- [ ] Exceeding the rate limit returns 429; tested in #8.
- [ ] Oversized or malformed bodies are rejected with 413/400 and nothing is written.
- [ ] Editing an anonymous project without its edit token fails.
- [ ] Security headers verified on a preview deployment (e.g. securityheaders.com grade A).

## Depends on
#3
