-- Verified YOUNGO membership list (the constituency list), kept in the Hub.
--
-- the owner, 16 Dec 2026: the verified list is the 7,031-address constituency list;
-- people who unsubscribed are taken off it, and the up-to-date list lives in
-- the Hub, visible only to the Membership Team and admins.
--
-- One row per address ever on the verified list. A row is on the current list
-- while removed_at IS NULL. Removed rows stay, with why and when, so the
-- Membership Team can see who was taken down. Nothing is deleted.
--
-- Rows are loaded by scripts/admin/import-verified-members.mjs from a file
-- kept on the server; no addresses are stored in the repository.
--
-- Additive only. Old code ignores this table.
-- Rollback: migrations/rollback/068_constituency_members.down.sql
CREATE TABLE IF NOT EXISTS constituency_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Lowercased address, as constituencyAddressKey() produces it.
  address_key text NOT NULL UNIQUE CHECK (address_key = lower(address_key) AND position('@' IN address_key) > 1),
  email text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  -- Where the address came from on the original list, e.g. constituency_list.
  list_source text NOT NULL DEFAULT '',
  import_batch text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  -- unsubscribed: asked to stop constituency mailings.
  -- leaving_request: asked to leave YOUNGO / be removed from the database.
  -- admin: taken off by an admin for another recorded reason.
  removal_kind text CHECK (removal_kind IN ('unsubscribed', 'leaving_request', 'admin')),
  removal_reason text NOT NULL DEFAULT '',
  -- Where the request was seen: contact_inbox, one_click_header, skip_list...
  removal_source text NOT NULL DEFAULT '',
  removal_requested_at timestamptz,
  removal_batch text NOT NULL DEFAULT '',
  CONSTRAINT constituency_members_removal_complete
    CHECK ((removed_at IS NULL) = (removal_kind IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_constituency_members_current
  ON constituency_members (address_key) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_constituency_members_removed
  ON constituency_members (removed_at DESC) WHERE removed_at IS NOT NULL;

COMMENT ON TABLE constituency_members IS
  'Verified YOUNGO membership (constituency) list. Current list = removed_at IS NULL. Removed rows keep why and when. Readable in the Hub by admins and the Membership Team only.';
