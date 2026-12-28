-- Admin access to working-group contact messages.
--
-- Platform admins may read these messages, except messages of mandate
-- holders: a message is protected when its sender, or a Contact Point/Lead of
-- its group, holds a YOUNGO mandate beyond the working-group Contact Point
-- role (Focal Point, Operational Team liaison, coordinator, council
-- representative, GCT member). To read a protected message an admin asks the
-- mandate holder(s) involved, who grant or deny in the Hub.
--
-- A grant covers one message for the one admin who asked, lasts 7 days, and
-- the mandate holder can revoke it. Nothing here sends email or push.
--
-- Additive only. Rollback: migrations/rollback/067_wg_contact_admin_access.down.sql
CREATE TABLE IF NOT EXISTS wg_contact_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_request_id uuid NOT NULL REFERENCES wg_contact_requests (id) ON DELETE CASCADE,
  admin_account_id uuid NOT NULL REFERENCES hub_accounts (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 500),
  -- The mandate holders asked, fixed when the request is made.
  approver_account_ids uuid[] NOT NULL CHECK (cardinality(approver_account_ids) BETWEEN 1 AND 20),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'granted', 'denied', 'revoked')
  ),
  decided_by uuid REFERENCES hub_accounts (id) ON DELETE SET NULL,
  decided_at timestamptz,
  grant_expires_at timestamptz,
  revoked_by uuid REFERENCES hub_accounts (id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wg_contact_access_message
  ON wg_contact_access_requests (contact_request_id, admin_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wg_contact_access_approvers
  ON wg_contact_access_requests USING gin (approver_account_ids);

COMMENT ON TABLE wg_contact_access_requests IS
  'Admin requests to read a protected working-group contact message, decided by the mandate holders involved. No message text is stored here.';
