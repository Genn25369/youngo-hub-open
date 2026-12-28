-- Agent-submitted WG negotiation briefings.
--
-- AI agents research and write the four-section briefing, then submit it with
-- a scoped token (scope "briefing:submit"), issued per agent and revocable.
-- The Hub validates the submission and holds it as a review candidate; nothing
-- is published until WG reviewers accept and apply it. Additive only.

CREATE TABLE IF NOT EXISTS briefing_agent_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name text NOT NULL CHECK (agent_name ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  token_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  scopes text[] NOT NULL DEFAULT ARRAY['briefing:submit'],
  wg_slugs text[],
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text
);
CREATE INDEX IF NOT EXISTS briefing_agent_tokens_active
  ON briefing_agent_tokens (agent_name)
  WHERE revoked_at IS NULL;

-- Who submitted a candidate: the agent name and the token used.
ALTER TABLE collective_candidates
  ADD COLUMN IF NOT EXISTS submitted_by_agent text,
  ADD COLUMN IF NOT EXISTS briefing_agent_token_id uuid REFERENCES briefing_agent_tokens(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submission_period text,
  ADD COLUMN IF NOT EXISTS submission_hash text,
  ADD COLUMN IF NOT EXISTS superseded_by uuid REFERENCES collective_candidates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS withdrawn_reason text;

CREATE INDEX IF NOT EXISTS collective_candidates_agent_period
  ON collective_candidates (wg_slug, submission_period)
  WHERE submitted_by_agent IS NOT NULL;
