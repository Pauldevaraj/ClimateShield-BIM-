# Ticket 13: [Feature] Accounts and sign-in

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#15](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/15)  
**Labels:** new-feature, design, frontend, backend, security, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Let users create an account and sign in so projects belong to someone.

## Design (approved mockups)
- Screens: [12 · Sign in](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/sign-in.html), [13 · Sign up](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/sign-up.html), [14 · Forgot or reset password](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/reset-password.html), [15 · Account menu and account page](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/account.html), [16 · Privacy notice](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/mockup/privacy.html).
- Same style as the demo: Inter, navy header, the synthetic-data notice on every page. Each screen has a desktop and a 390 px layout.
- The screening stays usable without signing in ("Continue without signing in"); only saving needs an account.

## Frontend
- Pages `/sign-in`, `/sign-up`, `/reset-password` (both steps, plus the expired-link state), `/account` and `/privacy`, built from screens 12–16.
- Sign in: one message for a wrong email or password that never reveals whether an account exists; after 5 failed attempts, "Too many attempts. Wait a few minutes and try again."
- Sign up: full name, work email, password of at least 12 characters, the privacy summary (name and email only, stored in Singapore, deletion within 30 days, projects deleted after 12 months untouched) and a required consent box. A project this browser saved anonymously is added to the new account automatically.
- Reset password: the step 1 confirmation reads the same whether or not the email has an account; links work for 1 hour and once.
- Header account menu (avatar → My projects, Account, Sign out). Account page: edit name, send a reset link, "Delete my account" with "type DELETE to confirm".
- Save requires sign-in once this ships; the Save bar (ticket 07) says so and links to sign in.

## Backend
- Authentication with **Neon Auth** (decided, §16.3); users live in the project database and link to `projects.owner`.
- Every project/assessment endpoint checks ownership; CSRF protection for cookie sessions.
- **Malaysia PDPA 2010:** privacy notice shown at sign-up, collect only name and email, a written retention period, account and data deletion on request, and the privacy notice states that data is hosted in Singapore (cross-border transfer). The project owner handles PDPA and KKR/JKR acceptance and sets the retention period before this ships.
- Scheduled deletion jobs (§16.3 retention): anonymous projects untouched for 12 months; a deleted account's data within 30 days.
- Password reset email: Neon Auth's shared sender in development and preview; Resend as its SMTP sender before launch (§16.3).

## Status (3 December 2026)

Built in PRs #62 and #63. Still open:
- **Run the full flow on a preview:** sign up, sign in, sign out, reset the password, delete the account. The build environment can't reach the preview, so this needs a person or the go-live checks (ticket 23).
- **Screens 12–16 at desktop and 390 px:** check against the mockups on the preview.
- **Schedule:** the deletion job runs on Vercel Cron, which only runs on the production deployment. It starts when production deploys from `main` (ticket 23).
- **Approvals:** the owner approves the privacy notice wording. The sign-in rate limits in `security/firewall-rules.json` are applied with `npm run firewall:apply`.

## Acceptance criteria
- [ ] Sign in, sign up, reset password, account and privacy pages match mockup screens 12–16 on desktop and at 390 px.
- [ ] The deletion jobs run on a schedule and are tested: anonymous projects untouched for 12 months, and a deleted account's data within 30 days.
- [ ] A user can sign up, sign in, sign out, reset their password and delete their account and projects.
- [x] A user can only see and change their own projects (tested).
- [ ] The privacy notice is approved and linked from sign-up and the footer.
- [x] No passwords or tokens are stored in plain text.
- [x] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#5, #9, #22
