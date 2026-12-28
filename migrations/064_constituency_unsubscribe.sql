-- One-click unsubscribe from YOUNGO constituency mailings, and reversible
-- membership removal for people who unsubscribe.
-- 1. membership_removals keeps the account fields and working-group rows as
--    they were before a removal, so a removal can be undone exactly.
-- 2. mail_unsubscribe_register records every unsubscribe event (when, how,
--    and what happened to the person's membership).
-- Additive only. Old code ignores both tables.

CREATE TABLE IF NOT EXISTS membership_removals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  reason text NOT NULL,
  source text NOT NULL,
  previous jsonb NOT NULL,
  wg_rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  assignment_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  removed_at timestamptz NOT NULL DEFAULT now(),
  removed_by uuid,
  restored_at timestamptz,
  restored_by uuid,
  restore_source text
);

CREATE UNIQUE INDEX IF NOT EXISTS membership_removals_open
  ON membership_removals (account_id)
  WHERE restored_at IS NULL;

COMMENT ON TABLE membership_removals IS
  'Reversible membership removals. previous holds the hub_accounts lifecycle fields before removal; wg_rows the deleted wg_workspace_progress rows; assignment_ids the working-group assignments set inactive. restored_at is set when undone.';

CREATE TABLE IF NOT EXISTS mail_unsubscribe_register (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  address_key text NOT NULL,
  account_id uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  source text NOT NULL CHECK (
    source IN ('one_click_header', 'unsubscribe_page', 'contact_inbox', 'skip_list', 'admin')
  ),
  method text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  membership_action text NOT NULL CHECK (
    membership_action IN (
      'removed', 'held_role_holder', 'no_hub_account', 'already_ended',
      'kept_at_request', 'restored_at_request'
    )
  ),
  removal_id uuid REFERENCES membership_removals(id) ON DELETE SET NULL,
  hold_reason text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS mail_unsubscribe_register_address
  ON mail_unsubscribe_register (address_key, requested_at DESC);
CREATE INDEX IF NOT EXISTS mail_unsubscribe_register_recent
  ON mail_unsubscribe_register (recorded_at DESC);

COMMENT ON TABLE mail_unsubscribe_register IS
  'Every unsubscribe from YOUNGO constituency mailings: address, source (one_click_header = mail app button via RFC 8058, unsubscribe_page = link in the email, contact_inbox = email to contact@, skip_list = imported from the canonical skip list), and the membership outcome.';
