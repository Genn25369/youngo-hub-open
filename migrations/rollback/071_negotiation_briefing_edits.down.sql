-- Rollback for migrations/071_negotiation_briefing_edits.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 071. It deletes
-- reviewer edit history and structured briefing text. Take a backup first.
BEGIN;
ALTER TABLE collective_briefings DROP COLUMN IF EXISTS briefing;
DROP TABLE IF EXISTS collective_candidate_edits;
ALTER TABLE collective_candidates
  DROP COLUMN IF EXISTS draft_briefing,
  DROP COLUMN IF EXISTS draft_revision,
  DROP COLUMN IF EXISTS draft_edited_by,
  DROP COLUMN IF EXISTS draft_edited_at;
DELETE FROM schema_migrations WHERE name = '071_negotiation_briefing_edits.sql';
COMMIT;
