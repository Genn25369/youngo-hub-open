-- Personal agent keys for the YOUNGO connector. Browser sessions stay separate.
ALTER TABLE hub_accounts
  ADD COLUMN IF NOT EXISTS credential_epoch integer NOT NULL DEFAULT 1;

ALTER TABLE governance_audit
  ADD COLUMN IF NOT EXISTS agent_key_id uuid;

CREATE TABLE IF NOT EXISTS agent_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  credential_epoch integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason text
);
CREATE INDEX IF NOT EXISTS agent_keys_account_active
  ON agent_keys (account_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS agent_idempotency (
  agent_key_id uuid NOT NULL REFERENCES agent_keys(id) ON DELETE CASCADE,
  tool text NOT NULL,
  idempotency_key text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agent_key_id, tool, idempotency_key)
);

COMMENT ON TABLE agent_keys IS 'Retain revoked rows for 180 days, then delete the row. governance_audit.agent_key_id becomes null if the row is removed; do not cascade audit deletes.';
