-- Rollback for migrations/070_ngo_request_inbox.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 070. Staff
-- replies and the dates requests were sent are lost. Back up first.
BEGIN;
DROP INDEX IF EXISTS idx_ngo_requests_inbox;
ALTER TABLE ngo_requests
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS handled_by,
  DROP COLUMN IF EXISTS staff_note,
  DROP COLUMN IF EXISTS submitted_at;
DELETE FROM schema_migrations WHERE name = '070_ngo_request_inbox.sql';
COMMIT;
