-- Rollback for migrations/069_taskforces.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 069. Dropping
-- these tables loses the record of who joined which taskforce via the Hub.
-- Back up first.
BEGIN;
DROP TABLE IF EXISTS taskforce_memberships;
DROP TABLE IF EXISTS taskforces;
DROP TABLE IF EXISTS taskforce_campaigns;
DELETE FROM schema_migrations WHERE name = '069_taskforces.sql';
COMMIT;
