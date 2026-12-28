-- Rollback for migrations/063_negotiation_digest.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 063. It deletes
-- digest candidates (service-proposed), their sources, the digest cache and
-- the six seeded tracks. Take a backup first.
--
--   bin/pg-run postgres/opt/bin/psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -f release/migrations/rollback/063_negotiation_digest.down.sql
BEGIN;
DELETE FROM collective_candidates WHERE proposer_account_id IS NULL;
DELETE FROM collective_sources WHERE owner_account_id IS NULL;
DROP INDEX IF EXISTS collective_candidates_service_idempotency;
ALTER TABLE collective_candidates DROP CONSTRAINT IF EXISTS collective_candidates_proposer;
ALTER TABLE collective_candidates DROP COLUMN IF EXISTS proposer_service;
ALTER TABLE collective_candidates ALTER COLUMN proposer_account_id SET NOT NULL;
ALTER TABLE collective_source_versions DROP CONSTRAINT IF EXISTS collective_source_versions_creator;
ALTER TABLE collective_source_versions DROP COLUMN IF EXISTS created_by_service;
ALTER TABLE collective_source_versions ALTER COLUMN created_by SET NOT NULL;
ALTER TABLE collective_sources DROP CONSTRAINT IF EXISTS collective_sources_owner_or_service;
ALTER TABLE collective_sources DROP COLUMN IF EXISTS service_name;
ALTER TABLE collective_sources ALTER COLUMN owner_account_id SET NOT NULL;
DROP TABLE IF EXISTS negotiation_digest_runs;
DROP TABLE IF EXISTS negotiation_digest_documents;
DELETE FROM negotiation_tracks
 WHERE slug IN ('ace','adaptation','finance','just-transition','agriculture-food-security','technology')
   AND publication_status = 'draft';
ALTER TABLE negotiation_tracks DROP COLUMN IF EXISTS source_tracks;
DELETE FROM schema_migrations WHERE name = '063_negotiation_digest.sql';
COMMIT;
