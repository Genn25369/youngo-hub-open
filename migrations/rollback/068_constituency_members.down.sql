-- Rollback for migrations/068_constituency_members.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 068. Dropping
-- the table loses the verified membership list held in the Hub and the record
-- of who was taken off it; the source files on the server are not touched.
-- Back up first.
BEGIN;
DROP TABLE IF EXISTS constituency_members;
DELETE FROM schema_migrations WHERE name = '068_constituency_members.sql';
COMMIT;
