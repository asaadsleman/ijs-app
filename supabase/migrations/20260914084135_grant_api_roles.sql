-- Fix for: DECISIONS §3 disables "Auto-expose new tables", which means
-- new tables in public get zero grants to the API roles by default.
-- The service_role bypasses RLS but still needs table-level grants.
-- The authenticated role is gated per-row by the RLS policies from
-- the initial migration; anon stays with no access (invite-only app).

-- 1. Explicit grants for the tables that already exist.
GRANT ALL ON ALL TABLES     IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES  IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES    IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT                  ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE                        ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- 2. Defaults so future migrations don't have to remember.
--    (Runs as the migration role, which owns the objects it creates.)
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES     TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES  TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES     TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT                  ON SEQUENCES  TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE                        ON FUNCTIONS  TO authenticated;