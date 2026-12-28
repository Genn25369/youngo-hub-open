-- Section feedback: every page and section of the Hub can raise an improvement
-- ticket. This extends the existing feedback_tickets queue (migration 021)
-- instead of adding a second table, so older reports stay in the same list.
--
-- Additive only. Code from before this migration keeps working against the new
-- schema: it ignores the new columns, and ticket_number fills itself in. That is
-- why the release rollback never needs to undo this migration.
--
-- Status values are unchanged. In the interface `resolved` reads "Done" and
-- `declined` reads "Won't do".
--
-- Manual undo, only if ever needed (loses section tickets and notes):
--   DROP TABLE feedback_ticket_notes;
--   DELETE FROM feedback_tickets WHERE kind IN ('improvement','outdated','missing_content');
--   ALTER TABLE feedback_tickets DROP COLUMN ticket_number, DROP COLUMN page_id, ...;
--   (then restore feedback_tickets_kind_check to the six original kinds)
ALTER TABLE feedback_tickets DROP CONSTRAINT IF EXISTS feedback_tickets_kind_check;

ALTER TABLE feedback_tickets
ADD CONSTRAINT feedback_tickets_kind_check CHECK (
    kind IN (
      'bug',
      'ui_ux',
      'feature',
      'blocker',
      'content',
      'other',
      'improvement',
      'outdated',
      'missing_content'
    )
  );

-- Human-friendly ticket number (FB-0001). Existing rows are numbered on add.
ALTER TABLE feedback_tickets
ADD COLUMN IF NOT EXISTS ticket_number bigint GENERATED ALWAYS AS IDENTITY;

CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_tickets_number ON feedback_tickets (ticket_number);

ALTER TABLE feedback_tickets
ADD COLUMN IF NOT EXISTS page_id text,
  ADD COLUMN IF NOT EXISTS page_title text,
  ADD COLUMN IF NOT EXISTS section_id text,
  ADD COLUMN IF NOT EXISTS section_title text,
  ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS contact_consent boolean NOT NULL DEFAULT false,
  -- 'member' = signed in; 'public' = a signed-out visitor, who must leave an email.
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS submitter_name text,
  ADD COLUMN IF NOT EXISTS submitter_email text,
  ADD COLUMN IF NOT EXISTS assignee_account_id uuid REFERENCES hub_accounts (id) ON DELETE
SET NULL;

ALTER TABLE feedback_tickets DROP CONSTRAINT IF EXISTS feedback_tickets_source_check;

ALTER TABLE feedback_tickets
ADD CONSTRAINT feedback_tickets_source_check CHECK (source IN ('member', 'public'));

CREATE INDEX IF NOT EXISTS idx_feedback_tickets_page ON feedback_tickets (page_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_tickets_assignee ON feedback_tickets (assignee_account_id)
WHERE assignee_account_id IS NOT NULL;

-- Internal notes: an append-only thread visible to the team only.
CREATE TABLE IF NOT EXISTS feedback_ticket_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES feedback_tickets (id) ON DELETE CASCADE,
  author_account_id uuid REFERENCES hub_accounts (id) ON DELETE
  SET NULL,
    body text NOT NULL CHECK (
      length(body) BETWEEN 1 AND 2000
    ),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_ticket_notes_ticket ON feedback_ticket_notes (ticket_id, created_at);
