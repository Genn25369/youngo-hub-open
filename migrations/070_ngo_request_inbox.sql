-- Organisation requests that YOUNGO staff can see and answer.
--
-- Until now ngo_requests was visible only to the organisation that wrote it.
-- submitted_at records when an organisation sent a request to YOUNGO. Existing
-- rows stay NULL: they were written when nobody else could read them, so the
-- organisation decides whether to send each one. 'deadline' rows are the
-- organisation's own reminders and are never sent.
--
-- Additive only. Rollback SQL: migrations/rollback/070_ngo_request_inbox.down.sql
ALTER TABLE ngo_requests
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS staff_note text
    CHECK (staff_note IS NULL OR char_length(staff_note) <= 1000),
  ADD COLUMN IF NOT EXISTS handled_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_ngo_requests_inbox
  ON ngo_requests (status, submitted_at) WHERE submitted_at IS NOT NULL;
