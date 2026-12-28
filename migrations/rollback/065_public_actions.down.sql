-- Rollback for migrations/065_public_actions.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 065. Dropping
-- the table loses pilot submissions and their review history; back up first.
BEGIN;
DROP TABLE IF EXISTS public_actions;
DELETE FROM schema_migrations WHERE name = '065_public_actions.sql';
COMMIT;
