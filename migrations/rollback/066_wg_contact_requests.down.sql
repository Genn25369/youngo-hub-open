-- Rollback for migrations/066_wg_contact_requests.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 066. Dropping
-- the table loses member messages to Contact Points; back up first.
BEGIN;
DROP TABLE IF EXISTS wg_contact_requests;
DELETE FROM schema_migrations WHERE name = '066_wg_contact_requests.sql';
COMMIT;
