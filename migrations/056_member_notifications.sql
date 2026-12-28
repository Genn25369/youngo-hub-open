-- Unified member notification inbox, Web Push outbox, and expanded categories
-- (action_point, policy_news) across email and push preferences.

ALTER TABLE notification_preferences
  DROP CONSTRAINT IF EXISTS notification_preferences_category_check;
ALTER TABLE notification_preferences
  ADD CONSTRAINT notification_preferences_category_check
  CHECK (
    category IN (
      'digest',
      'deadline',
      'announcement',
      'group_mail',
      'action_point',
      'policy_news'
    )
  );

ALTER TABLE notification_outbox
  DROP CONSTRAINT IF EXISTS notification_outbox_category_check;
ALTER TABLE notification_outbox
  ADD CONSTRAINT notification_outbox_category_check
  CHECK (
    category IN (
      'digest',
      'deadline',
      'announcement',
      'group_mail',
      'action_point',
      'policy_news'
    )
  );

CREATE TABLE IF NOT EXISTS member_notifications (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  category          text NOT NULL CHECK (
    category IN (
      'action_point',
      'deadline',
      'announcement',
      'policy_news',
      'group_mail'
    )
  ),
  kind              text NOT NULL CHECK (char_length(kind) BETWEEN 2 AND 80),
  priority          text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  title             text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  body              text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  scope_label       text CHECK (scope_label IS NULL OR char_length(scope_label) <= 80),
  action_url        text NOT NULL DEFAULT '/' CHECK (char_length(action_url) BETWEEN 1 AND 500),
  action_label      text CHECK (action_label IS NULL OR char_length(action_label) <= 80),
  source_type       text CHECK (source_type IS NULL OR char_length(source_type) <= 80),
  source_id         text CHECK (source_id IS NULL OR char_length(source_id) <= 160),
  deduplication_key text NOT NULL UNIQUE,
  actor_id          uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  read_at           timestamptz,
  archived_at       timestamptz,
  expires_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_notifications_inbox
  ON member_notifications (account_id, created_at DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_member_notifications_unread
  ON member_notifications (account_id, priority)
  WHERE read_at IS NULL AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_member_notifications_archived
  ON member_notifications (account_id, archived_at DESC)
  WHERE archived_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS push_outbox (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  notification_id   uuid REFERENCES member_notifications(id) ON DELETE SET NULL,
  category          text NOT NULL CHECK (
    category IN (
      'action_point',
      'deadline',
      'announcement',
      'policy_news',
      'group_mail'
    )
  ),
  deduplication_key text NOT NULL UNIQUE,
  payload           jsonb NOT NULL DEFAULT '{}'::jsonb,
  status            text NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'sending', 'sent', 'retry', 'failed', 'suppressed', 'cancelled')
  ),
  attempts          integer NOT NULL DEFAULT 0,
  available_at      timestamptz NOT NULL DEFAULT now(),
  lease_until       timestamptz,
  last_error_code   text,
  last_error_at     timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  sent_at           timestamptz
);

CREATE INDEX IF NOT EXISTS idx_push_outbox_due
  ON push_outbox (available_at, created_at)
  WHERE status IN ('queued', 'retry');

CREATE INDEX IF NOT EXISTS idx_push_outbox_account_active
  ON push_outbox (account_id, available_at, created_at)
  WHERE status IN ('queued', 'retry', 'sending');

COMMENT ON TABLE member_notifications IS
  'In-app member notification ledger for news, deadlines, and action points. No PII or credentials stored.';
COMMENT ON TABLE push_outbox IS
  'Asynchronous Web Push delivery queue keyed to Hub accounts; device endpoints are resolved at send time.';
