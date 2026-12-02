# Ticket 13: [Feature] Accounts and sign-in

**GitHub issue:** [Pauldevaraj/ClimateShield-BIM-#15](https://github.com/Pauldevaraj/ClimateShield-BIM-/issues/15)  
**Labels:** new-feature, design, frontend, backend, security, post-mvp

> **Post-MVP.** The MVP brief (§2, §10) and architecture decision D1 rule out a backend, database and accounts. This ticket is part of the post-MVP evolution path ([architecture §15](https://github.com/Pauldevaraj/ClimateShield-BIM-/blob/main/architecture.md#15-evolution-path-post-mvp-requires-approval)) and needs the approval recorded in #20 before work starts. The January 2027 demo must keep working throughout.

## Summary
Let users create an account and sign in so projects belong to someone.

## Design (new screens needed)
- Sign in, sign up, forgot password, signed-in header (account menu, sign out), privacy notice, and 'delete my account'.
- The demo stays usable without signing in.
- Add the screens to the ClimateShield BIM Screens canvas and `mockup/` in the existing style (Inter, navy header, synthetic-data notice) and get sign-off before building.

## Frontend
- Sign-in pages and account menu; save requires sign-in once this ships; a project saved anonymously can be claimed after signing in.

## Backend
- Authentication with **Neon Auth** (decided, §16.3); users live in the project database and link to `projects.owner`.
- Every project/assessment endpoint checks ownership; CSRF protection for cookie sessions.
- **Malaysia PDPA 2010:** privacy notice shown at sign-up, collect only name and email, a written retention period, account and data deletion on request, and the privacy notice states that data is hosted in Singapore (cross-border transfer). The project owner handles PDPA and KKR/JKR acceptance and sets the retention period before this ships.
- Retention job removes unclaimed anonymous projects after the agreed period.

## Acceptance criteria
- [ ] A user can sign up, sign in, sign out, reset their password and delete their account and projects.
- [ ] A user can only see and change their own projects (tested).
- [ ] The privacy notice is approved and linked from sign-up and the footer.
- [ ] No passwords or tokens are stored in plain text.
- [ ] Accessibility rules in architecture §10.2 still hold: labelled inputs, errors linked with `aria-describedby` and announced, bands never shown by colour alone, chart has a text/table equivalent.

## Depends on
#5, #9, #22
