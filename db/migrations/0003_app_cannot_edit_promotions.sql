-- dataset_promotions is an audit log: rows are added, never changed or removed.
-- The app role gets SELECT/INSERT/UPDATE/DELETE on every table through default
-- privileges, so take UPDATE and DELETE away on this one. The app only ever
-- inserts and reads promotions (lib/server/datasets.ts), so this is safe for the
-- previous app version too (expand/contract). Skipped on a branch without the
-- app role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'climateshield_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "dataset_promotions" FROM climateshield_app;
  END IF;
END
$$;
