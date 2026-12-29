-- Add camp_code to camps: stable per-cohort identity for the bulk importer.
--
-- Nullable so future manually-created camps can exist without a code.
-- Uniqueness is enforced only for active rows with a non-null code, so a
-- soft-deleted row does not block a re-import with the same code (the
-- importer treats that as reactivation, not a duplicate).

ALTER TABLE camps
  ADD COLUMN camp_code text;

CREATE UNIQUE INDEX camps_cohort_code_unique
  ON camps (cohort_year, camp_code)
  WHERE camp_code IS NOT NULL AND deleted_at IS NULL;

COMMENT ON COLUMN camps.camp_code IS
  'Stable per-cohort identity used by the bulk importer. Human-readable (e.g. "2026-09-01"). Treat as immutable — the display name can change, but the code is the identity used for upsert matching. Changing a code creates a new conceptual camp and orphans dependent data.';