-- COY organizer Hub notices for the on-the-ground pilot.
CREATE TABLE IF NOT EXISTS coy_notices (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  author_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  channels text[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_coy_notices_created
  ON coy_notices (created_at DESC);
