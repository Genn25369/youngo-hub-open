-- Structured WG negotiation briefings (Introduction / Last session /
-- Next session / What the WG should do) and reviewer edits before acceptance.
-- Additive only.

-- A reviewer (WG contact, lead or Hub admin) can save an edited copy of a
-- proposed briefing. The generated payload is never overwritten, so the
-- original and the edit history stay auditable.
ALTER TABLE collective_candidates
  ADD COLUMN IF NOT EXISTS draft_briefing jsonb,
  ADD COLUMN IF NOT EXISTS draft_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS draft_edited_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS draft_edited_at timestamptz;

CREATE TABLE IF NOT EXISTS collective_candidate_edits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL REFERENCES collective_candidates(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  editor_account_id uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  briefing jsonb NOT NULL,
  changed_sections text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collective_candidate_edits_revision UNIQUE (candidate_id, revision)
);

-- The published briefing keeps the structured text that was accepted.
ALTER TABLE collective_briefings
  ADD COLUMN IF NOT EXISTS briefing jsonb;
