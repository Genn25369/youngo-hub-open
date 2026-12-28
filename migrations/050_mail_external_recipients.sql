-- Targeted external recipients. Raw addresses live only in
-- mail_external_destinations. Queue rows store destination ids.
-- The account notification outbox stays account-addressed.

ALTER TABLE mail_drafts
  ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS external_recipients jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN mail_drafts.external_recipients IS
  'Canonical mailbox keys typed by the author. Author-only. Not an account directory and not a broadcast list.';

CREATE TABLE IF NOT EXISTS mail_external_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address_key text NOT NULL UNIQUE CHECK (
    char_length(address_key) BETWEEN 3 AND 254
    AND address_key !~ '[[:cntrl:]]'
    AND position('@' IN address_key) > 1
  ),
  address text NOT NULL,
  address_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  address_redacted_at timestamptz,
  CHECK (
    address_redacted_at IS NOT NULL
    OR (
      char_length(address) BETWEEN 3 AND 254
      AND address !~ '[[:cntrl:]]'
    )
  )
);

COMMENT ON TABLE mail_external_destinations IS
  'Protected store for raw external mailboxes. Other mail tables reference id. Raw address is cleared after MAIL_EXTERNAL_ADDRESS_RETENTION_DAYS once nothing is queued, retrying, or sending. address_key is kept so suppression still matches.';

CREATE TABLE IF NOT EXISTS mail_external_suppressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address_key text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('category', 'global')),
  category text,
  reason text NOT NULL,
  provider_event_id text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (
      scope = 'global'
      AND category IS NULL
      AND reason IN ('hard_bounce', 'complaint', 'manual')
    )
    OR (
      scope = 'category'
      AND category IN ('digest', 'deadline', 'announcement', 'group_mail')
      AND reason = 'opt_out'
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS mail_external_suppressions_global
  ON mail_external_suppressions (address_key)
  WHERE scope = 'global';
CREATE UNIQUE INDEX IF NOT EXISTS mail_external_suppressions_category
  ON mail_external_suppressions (address_key, category)
  WHERE scope = 'category';
CREATE UNIQUE INDEX IF NOT EXISTS mail_external_suppressions_event
  ON mail_external_suppressions (provider_event_id)
  WHERE provider_event_id IS NOT NULL;

COMMENT ON TABLE mail_external_suppressions IS
  'category is an opt-out from one mail category. global is a hard bounce, complaint, or manual block and applies to every author. A new draft cannot bypass a global row.';

CREATE TABLE IF NOT EXISTS mail_send_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES mail_drafts(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  author_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  title text NOT NULL,
  html text NOT NULL,
  plain text NOT NULL,
  action_url text,
  from_address text NOT NULL DEFAULT '',
  reply_to text,
  scope_type text NOT NULL,
  wg_slug text,
  category text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE mail_send_snapshots IS
  'Immutable authored content for one queue. Later draft edits do not change it. The shared message shell and the per-recipient unsubscribe link are applied at send.';

CREATE TABLE IF NOT EXISTS mail_snapshot_recipients (
  snapshot_id uuid NOT NULL REFERENCES mail_send_snapshots(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('account', 'external')),
  account_id uuid REFERENCES hub_accounts(id) ON DELETE RESTRICT,
  destination_id uuid REFERENCES mail_external_destinations(id) ON DELETE RESTRICT,
  deduplication_key text NOT NULL UNIQUE,
  PRIMARY KEY (snapshot_id, deduplication_key),
  CHECK (
    (
      kind = 'account'
      AND account_id IS NOT NULL
      AND destination_id IS NULL
    )
    OR (
      kind = 'external'
      AND destination_id IS NOT NULL
      AND account_id IS NULL
    )
  )
);

CREATE TABLE IF NOT EXISTS mail_draft_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES mail_drafts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  context_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS mail_draft_reviews_draft
  ON mail_draft_reviews (draft_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mail_external_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destination_id uuid NOT NULL REFERENCES mail_external_destinations(id) ON DELETE RESTRICT,
  snapshot_id uuid NOT NULL REFERENCES mail_send_snapshots(id) ON DELETE CASCADE,
  draft_id uuid NOT NULL REFERENCES mail_drafts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (
    category IN ('digest', 'deadline', 'announcement', 'group_mail')
  ),
  deduplication_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (
    status IN (
      'queued', 'sending', 'sent', 'retry', 'failed', 'suppressed', 'cancelled'
    )
  ),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  provider_message_id text,
  last_error_code text,
  last_error_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS mail_external_outbox_due
  ON mail_external_outbox (available_at, created_at)
  WHERE status IN ('queued', 'retry');
CREATE INDEX IF NOT EXISTS mail_external_outbox_destination_active
  ON mail_external_outbox (destination_id, available_at, created_at)
  WHERE status IN ('queued', 'retry', 'sending');
CREATE INDEX IF NOT EXISTS mail_external_outbox_sent
  ON mail_external_outbox (sent_at)
  WHERE status = 'sent';

COMMENT ON TABLE mail_external_outbox IS
  'External delivery intents. No raw address, recipient list, or message body. A stable message id is external-<id>@EMAIL_MESSAGE_DOMAIN. Acceptance is recorded after SMTP; a crash between acceptance and this update can send a duplicate and is not repaired automatically.';

CREATE TABLE IF NOT EXISTS mail_external_delivery_attempts (
  id bigserial PRIMARY KEY,
  outbox_id uuid NOT NULL REFERENCES mail_external_outbox(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  outcome text NOT NULL CHECK (
    outcome IN ('accepted', 'deferred', 'rejected', 'suppressed')
  ),
  provider_message_id text,
  response_code text,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outbox_id, attempt_number)
);

COMMENT ON TABLE mail_external_delivery_attempts IS
  'Operational outcomes without recipient addresses or message bodies.';
