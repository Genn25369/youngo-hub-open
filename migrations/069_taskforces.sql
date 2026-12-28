-- Taskforces and "joined via Hub" tracking (generic, reusable by any card or
-- effort; first use: the pinned Reforms card's four workstreams).
--
-- A campaign groups taskforces and can be attached to a card (content key of a
-- pinned announcement). Each taskforce has a stable key, title, description,
-- sub-items (labelled links, e.g. Google Docs), an external join URL (e.g. a
-- WhatsApp invite) and an open/closed state.
--
-- taskforce_memberships records that a signed-in member tapped Join on the Hub.
-- The Hub cannot see WhatsApp, so a row means "joined via Hub", not confirmed
-- group membership. One row per member and taskforce: joining again is a no-op,
-- leaving sets left_at, rejoining clears it. Visible to the member themself and
-- to platform admins. Never indexed by Intelligence.
--
-- Additive only. Rollback SQL: migrations/rollback/069_taskforces.down.sql
CREATE TABLE IF NOT EXISTS taskforce_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(key) <= 80),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  -- Content key of the card/announcement that shows this campaign, if any.
  card_slug text CHECK (card_slug IS NULL OR char_length(card_slug) <= 160),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  -- Whether join counts may be shown to everyone on the card.
  show_counts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_taskforce_campaigns_card
  ON taskforce_campaigns (card_slug) WHERE card_slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS taskforces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES taskforce_campaigns (id) ON DELETE CASCADE,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(key) <= 80),
  -- Id of the matching workstream in the card's content (streams[].id), if any.
  source_stream_id text CHECK (source_stream_id IS NULL OR char_length(source_stream_id) <= 80),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  -- [{ "label": "...", "url": "https://..." }], shown under the taskforce.
  sub_items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sub_items) = 'array'),
  join_url text CHECK (join_url IS NULL OR join_url ~ '^https://'),
  join_label text CHECK (join_label IS NULL OR char_length(join_label) <= 80),
  icon text CHECK (icon IS NULL OR char_length(icon) <= 40),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_taskforces_campaign
  ON taskforces (campaign_id, position);

CREATE TABLE IF NOT EXISTS taskforce_memberships (
  taskforce_id uuid NOT NULL REFERENCES taskforces (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  -- hub_join: the member tapped Join on the Hub. hub_confirm: the member said
  -- they joined (e.g. after opening the link while signed out). admin: recorded
  -- by an admin.
  source text NOT NULL DEFAULT 'hub_join' CHECK (source IN ('hub_join', 'hub_confirm', 'admin')),
  left_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (taskforce_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_taskforce_memberships_account
  ON taskforce_memberships (account_id);

COMMENT ON TABLE taskforce_memberships IS
  'Joined via Hub: a member tapped Join (or confirmed) on the Hub. Not verified WhatsApp membership. Member themself and admins only.';
