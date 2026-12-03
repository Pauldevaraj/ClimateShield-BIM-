# ClimateShield BIM — house rules

Read this before every task. If a rule and a request disagree, stop and ask.

## Before you start

- Read [`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md) first, then [`architecture.md` §16](./architecture.md#16-post-mvp-approval-and-rollout) for what has been approved since the MVP.
- Check which branch you are on. `demo` and `main` have different rules (see "The demo freeze" below).

## The 8 rules

1. **Discuss first.** Explain the approach and wait for the owner's OK before writing code.
2. **Stay in scope.** Scope is the brief plus the post-MVP work approved in architecture §16 (decisions D12–D14, the tickets in [`tickets/`](./tickets/README.md)). Anything else stays out. When unsure, ask.
3. **Inputs are integers 1–5 and validated.** A missing or invalid value shows "unavailable", never 0.
4. **Overall priority = the highest hazard score**, never an average.
5. **Interventions change vulnerability only.** Hazard severity and exposure stay fixed. Offer an intervention only when it actually lowers vulnerability; otherwise explain why (see architecture §9).
6. **All data is labelled synthetic.** Never cite MetMalaysia, JPS/DID, NAHRIM or JKR as the source of values. They may be named only as *potential* validation sources. The demonstration notice is always visible.
7. **No new services, libraries or secrets without asking.**
   - Already approved (architecture §16.3), for use **on `main` only** and only within the ticket that needs them: Neon Postgres (Singapore, `ap-southeast-1`), Drizzle ORM with the Neon serverless driver, Neon Auth, Vercel Firewall rate limits, Vercel's built-in logs, `zod` for shared validation, and the development tools `drizzle-kit`, `pg` and `tsx`. Approved 3 December 2026 for their tickets: private Vercel Blob in Singapore and `web-ifc` (#17), `@react-pdf/renderer` (#18), Resend as Neon Auth's SMTP sender (#15). The map (#19) uses no outside service.
   - Anything else (another database, auth provider, paid API, monitoring service or npm package) needs the owner's OK first.
   - Secrets live in environment variables (Vercel or a local `.env` file that git ignores). Never commit them, print them or paste them into chat.
   - Open decisions in §16.3 and §16.4 are the owner's to make. Don't decide them in code.
8. **One ticket per branch.** Any scoring change comes with tests. Before committing, explain each change in plain English.

## The demo freeze (architecture §16.2)

The January 2027 demonstration runs from the **`demo`** branch, frozen at commit `70f2c01`.

- `demo` takes **demo-critical fixes only**, by pull request. Each one is also merged back to `main`.
- **Never** put backend code, a database, auth or new libraries on `demo`. The demo has no backend and must work offline after page load.
- Backend and post-MVP work goes to `main` by pull request. Each pull request gets a Vercel preview.
- Don't change the Vercel production branch (`demo`) or the *Ignored Build Step* safeguard without asking.
- Before the demonstration, the §12.2 walkthrough must pass on the demo deployment, including with the network off.

## How the work is done

- Branch from the right base: `demo` for a demo-critical fix, otherwise `main`. Name the branch after the ticket (for example `ticket-07-results-and-saving`).
- The risk engine in `lib/` is pure and shared by the browser and the server. Keep it that way: no database or network calls in `lib/risk-engine.ts` or `lib/recommendations.ts`.
- Live results stay in the browser. The server runs the same engine only when a project is saved.

## Commands

```bash
npm install
npm run dev        # local site
npm test           # unit tests (Vitest)
npm run check      # typecheck + lint + tests + build — run before every commit
```
