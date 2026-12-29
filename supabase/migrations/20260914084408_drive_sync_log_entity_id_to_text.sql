-- drive_sync_log.entity_id must accept non-UUID keys:
--   - cohort ops key by int year ("2026")
--   - camp_subject_folder ops key by "<campId>:<subject>"
-- UUIDs still round-trip as text, so nothing else needs to change.
ALTER TABLE drive_sync_log
  ALTER COLUMN entity_id TYPE text USING entity_id::text;