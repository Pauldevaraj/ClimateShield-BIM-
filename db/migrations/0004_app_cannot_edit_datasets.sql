-- Dataset versions are kept, never changed or removed, so saved assessments stay
-- traceable to the data they used (ticket 04, D13). The app role gets
-- SELECT/INSERT/UPDATE/DELETE on every table through default privileges; take
-- away what the dataset tables do not need:
--   - db:import only adds rows, so no UPDATE, DELETE or TRUNCATE anywhere;
--   - db:promote only switches dataset_versions.is_live and sets promoted_at,
--     so UPDATE on those two columns and nothing else.
-- dataset_promotions was already made add-only by migration 0003.
-- Safe for the previous app version too (expand/contract): it does no more than
-- this. Skipped on a branch without the app role.
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'climateshield_app') THEN
    FOREACH t IN ARRAY ARRAY[
      'dataset_versions', 'hazards', 'horizons', 'locations', 'exposure_values',
      'severity_values', 'characteristics', 'characteristic_options',
      'hazard_characteristics', 'building_types', 'intervention_rules', 'risk_bands'
    ] LOOP
      EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %I FROM climateshield_app', t);
    END LOOP;
    GRANT UPDATE (is_live, promoted_at) ON "dataset_versions" TO climateshield_app;
  END IF;
END
$$;
