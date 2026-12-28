-- Feedback conversations: the team can answer the person who sent a ticket,
-- ask them for more information and tell them when it is done.
--
-- * `needs_info` joins the ticket statuses ("Needs info" in the interface).
-- * feedback_ticket_messages is the reporter-facing thread. It is separate from
--   feedback_ticket_notes (migration 057), which stays internal to the team.
-- * reporter_token_version lets the team revoke the emailed link that signed-out
--   reporters use to read and answer their ticket. The link itself is an HMAC of
--   the ticket id and this version, so no token is stored.
--
-- Additive except for the widened status check. Nothing here sends anything:
-- messages are only created when a staff member presses a button.
--
-- Rollback SQL: migrations/rollback/062_feedback_conversations.down.sql
ALTER TABLE feedback_tickets DROP CONSTRAINT IF EXISTS feedback_tickets_status_check;

ALTER TABLE feedback_tickets
ADD CONSTRAINT feedback_tickets_status_check CHECK (
    status IN (
      'new',
      'triaged',
      'in_progress',
      'needs_info',
      'resolved',
      'declined'
    )
  );

ALTER TABLE feedback_tickets
ADD COLUMN IF NOT EXISTS reporter_token_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_reporter_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_staff_message_at timestamptz;

CREATE TABLE IF NOT EXISTS feedback_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES feedback_tickets (id) ON DELETE CASCADE,
  -- staff: written by the team to the reporter; reporter: written by the reporter.
  author_role text NOT NULL CHECK (author_role IN ('staff', 'reporter')),
  -- reply: a plain message; question: a clarification request (ticket -> needs_info);
  -- answer: the reporter answering a question (ticket -> triaged);
  -- resolution: the "what changed" note sent with Done; decline: the Won't do note.
  kind text NOT NULL CHECK (
    kind IN ('reply', 'question', 'answer', 'resolution', 'decline')
  ),
  author_account_id uuid REFERENCES hub_accounts (id) ON DELETE
  SET NULL,
    body text NOT NULL CHECK (
      length(body) BETWEEN 1 AND 4000
    ),
    link_url text CHECK (
      link_url IS NULL
      OR length(link_url) <= 500
    ),
    -- Delivery to the reporter, recorded when a staff message is created.
    delivered_in_app boolean NOT NULL DEFAULT false,
    email_status text NOT NULL DEFAULT 'not_sent' CHECK (
      email_status IN ('not_sent', 'sent', 'failed', 'skipped')
    ),
    email_error text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_ticket_messages_ticket ON feedback_ticket_messages (ticket_id, created_at);
