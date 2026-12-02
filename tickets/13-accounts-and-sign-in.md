# Ticket 13: [Feature] Accounts and sign-in

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#15](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/15)  
**Labels:** new-feature, design, frontend, backend, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs approval before work starts. The January 2027 demo must keep working throughout.

## Summary
Let users create an account and sign in so projects belong to someone.

## Design (new screens needed)
- Sign in, sign up, forgot password, and signed-in header (account menu, sign out).
- Decide whether the demo stays usable without signing in (recommended: yes).
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- Sign-in pages and account menu; protect save/load actions; keep the demo public.

## Backend
- Authentication via a managed provider (e.g. Neon Auth, Auth.js or Clerk); `users` table linked to `projects.owner`.
- Every project/assessment endpoint checks ownership.

## Acceptance criteria
- [ ] A user can sign up, sign in, sign out and reset their password.
- [ ] A user can only see and change their own projects (tested).
- [ ] The demo flow still works signed out.
- [ ] No passwords or tokens are stored in the app database in plain text.

## Depends on
#5, #9
