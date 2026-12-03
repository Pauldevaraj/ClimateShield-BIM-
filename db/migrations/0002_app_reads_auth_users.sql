-- Ticket 13: the app role may read Neon Auth's user ids, so the daily
-- retention job can find projects whose account was deleted. Read-only, user
-- table only (no sessions, accounts or password hashes). Skipped on a branch
-- without Neon Auth or without the app role.
DO $$
BEGIN
  IF to_regclass('neon_auth.user') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'climateshield_app') THEN
    GRANT USAGE ON SCHEMA neon_auth TO climateshield_app;
    GRANT SELECT (id) ON neon_auth."user" TO climateshield_app;
  END IF;
END
$$;
