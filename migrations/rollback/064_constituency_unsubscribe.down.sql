-- Rollback for migrations/064_constituency_unsubscribe.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 064, and only
-- after restoring any removals you want undone (see
-- reports/unsubscribe-register/rollback-membership-removals.sql). Dropping
-- membership_removals loses the saved previous state. Take a backup first.
BEGIN;
DROP TABLE IF EXISTS mail_unsubscribe_register;
DROP TABLE IF EXISTS membership_removals;
DELETE FROM schema_migrations WHERE name = '064_constituency_unsubscribe.sql';
COMMIT;
