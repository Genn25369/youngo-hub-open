-- Mandate and focal-point mail drafts. group_mail is opt-out for a working group.

ALTER TABLE notification_preferences DROP CONSTRAINT IF EXISTS notification_preferences_category_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_category_check
  CHECK (category IN ('digest', 'deadline', 'announcement', 'group_mail'));

ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_category_check;
ALTER TABLE notification_outbox ADD CONSTRAINT notification_outbox_category_check
  CHECK (category IN ('digest', 'deadline', 'announcement', 'group_mail'));

CREATE TABLE IF NOT EXISTS mail_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  action_url text,
  scope_type text NOT NULL CHECK (scope_type IN ('working_group', 'constituency')),
  wg_slug text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'queued', 'discarded')),
  campaign_id text,
  recipient_count integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  queued_at timestamptz
);
CREATE INDEX IF NOT EXISTS mail_drafts_author
  ON mail_drafts (author_id, updated_at DESC);
