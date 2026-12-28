-- Collective brain P1. Briefing foreign keys are added after both tables exist.

CREATE TABLE IF NOT EXISTS collective_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  title text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('public', 'wg')),
  owner_account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collective_source_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES collective_sources(id) ON DELETE CASCADE,
  wg_slug text NOT NULL,
  content_hash text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  created_by uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collective_source_versions_source_hash UNIQUE (source_id, content_hash)
);

CREATE TABLE IF NOT EXISTS collective_passages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_version_id uuid NOT NULL REFERENCES collective_source_versions(id) ON DELETE CASCADE,
  locator text NOT NULL,
  excerpt text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collective_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  base_version_id uuid,
  proposer_account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  agent_key_id uuid REFERENCES agent_keys(id) ON DELETE SET NULL,
  idempotency_key text,
  payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'proposed' CHECK (
    state IN ('proposed', 'accepted', 'rejected', 'applied', 'stale')
  ),
  reviewed_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  applied_briefing_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS collective_candidates_proposer_idempotency
  ON collective_candidates (proposer_account_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS collective_briefings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  version_number integer NOT NULL,
  reporting_period text NOT NULL,
  candidate_id uuid REFERENCES collective_candidates(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wg_slug, version_number)
);

ALTER TABLE collective_candidates
  DROP CONSTRAINT IF EXISTS collective_candidates_base_version_id_fkey;
ALTER TABLE collective_candidates
  ADD CONSTRAINT collective_candidates_base_version_id_fkey
  FOREIGN KEY (base_version_id) REFERENCES collective_briefings(id) ON DELETE SET NULL;

ALTER TABLE collective_candidates
  DROP CONSTRAINT IF EXISTS collective_candidates_applied_briefing_id_fkey;
ALTER TABLE collective_candidates
  ADD CONSTRAINT collective_candidates_applied_briefing_id_fkey
  FOREIGN KEY (applied_briefing_id) REFERENCES collective_briefings(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS collective_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  briefing_id uuid NOT NULL REFERENCES collective_briefings(id) ON DELETE CASCADE,
  field text NOT NULL CHECK (
    field IN ('priorities', 'progress', 'blockers', 'next_steps')
  ),
  claim_text text NOT NULL,
  passage_id uuid NOT NULL REFERENCES collective_passages(id) ON DELETE CASCADE,
  caveat text NOT NULL,
  position integer NOT NULL
);

CREATE TABLE IF NOT EXISTS collective_work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'done', 'rejected')),
  passage_id uuid REFERENCES collective_passages(id) ON DELETE SET NULL,
  briefing_id uuid REFERENCES collective_briefings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
