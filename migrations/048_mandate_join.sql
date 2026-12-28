-- Checklist chosen from a public mandate registration link.
-- A row records which tasks the person was asked to finish. It does not
-- confirm a constituency role or grant workspace access.

CREATE TABLE IF NOT EXISTS mandate_join_entries (
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  cohort text NOT NULL,
  tasks jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, cohort)
);
