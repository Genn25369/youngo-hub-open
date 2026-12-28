-- Rollback for migrations/062_feedback_conversations.sql.
-- This directory is not read by scripts/database/migrate.js (it only applies
-- top-level migrations/*.sql), so this file never runs on its own.
--
-- Run only after the release has been pointed back to a build without 062,
-- and only if the schema itself must go. It deletes the reporter-facing
-- message threads. Take a backup first.
--
--   bin/pg-run postgres/opt/bin/psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -f release/migrations/rollback/062_feedback_conversations.down.sql
BEGIN;

UPDATE feedback_tickets
SET status = 'triaged',
  updated_at = now()
WHERE status = 'needs_info';

ALTER TABLE feedback_tickets DROP CONSTRAINT IF EXISTS feedback_tickets_status_check;

ALTER TABLE feedback_tickets
ADD CONSTRAINT feedback_tickets_status_check CHECK (
    status IN (
      'new',
      'triaged',
      'in_progress',
      'resolved',
      'declined'
    )
  );

DROP TABLE IF EXISTS feedback_ticket_messages;

ALTER TABLE feedback_tickets DROP COLUMN IF EXISTS reporter_token_version,
  DROP COLUMN IF EXISTS last_reporter_message_at,
  DROP COLUMN IF EXISTS last_staff_message_at;

DELETE FROM schema_migrations
WHERE name = '062_feedback_conversations.sql';

COMMIT;
