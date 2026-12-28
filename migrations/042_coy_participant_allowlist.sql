-- Explicit COY participant allowlist managed by COY organizers.
CREATE TABLE IF NOT EXISTS coy_participant_allowlist (
  account_id uuid PRIMARY KEY REFERENCES hub_accounts(id) ON DELETE CASCADE,
  email text NOT NULL,
  added_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coy_participant_allowlist_email
  ON coy_participant_allowlist (lower(email));

CREATE INDEX IF NOT EXISTS idx_coy_participant_allowlist_created
  ON coy_participant_allowlist (created_at DESC);
