-- Working-group contact requests: a verified member sends a message or a
-- request to the Contact Points (and Leads) of one working group through the
-- Hub. The message is stored here and the Contact Points get an in-app
-- notification only: nothing is emailed and no email address is shared.
--
-- Readers: the requester (their own rows) and the group's active Contact
-- Points/Leads. Platform admins are not given a reading view. Audit entries
-- record ids, kind and status, never the message text.
--
-- Additive only. Rollback SQL: migrations/rollback/066_wg_contact_requests.down.sql
CREATE TABLE IF NOT EXISTS wg_contact_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL CHECK (char_length(wg_slug) BETWEEN 1 AND 80),
  requester_account_id uuid NOT NULL REFERENCES hub_accounts (id) ON DELETE CASCADE,
  -- message: a question or note; request: asks the Contact Points to do something.
  kind text NOT NULL CHECK (kind IN ('message', 'request')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 2000),
  -- Lets a retried or double-clicked submit return the first row instead of a duplicate.
  client_request_id text CHECK (
    client_request_id IS NULL OR char_length(client_request_id) BETWEEN 8 AND 64
  ),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  reply_body text CHECK (reply_body IS NULL OR char_length(reply_body) BETWEEN 1 AND 2000),
  replied_by uuid REFERENCES hub_accounts (id) ON DELETE SET NULL,
  replied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wg_contact_requests_client
  ON wg_contact_requests (requester_account_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wg_contact_requests_group
  ON wg_contact_requests (wg_slug, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wg_contact_requests_requester
  ON wg_contact_requests (requester_account_id, created_at DESC);

COMMENT ON TABLE wg_contact_requests IS
  'Member-to-Contact-Point messages and requests. Private: requester and the group Contact Points only. Never indexed by Intelligence.';
