-- Rollback for migrations/067_wg_contact_admin_access.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 067. Dropping
-- the table loses the admin access requests and their decisions; the audit
-- trail keeps a record of each one. Back up first.
BEGIN;
DROP TABLE IF EXISTS wg_contact_access_requests;
DELETE FROM schema_migrations WHERE name = '067_wg_contact_admin_access.sql';
COMMIT;
