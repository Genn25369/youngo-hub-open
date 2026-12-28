-- Negotiations MCP weekly digest.
-- 1. Collective-brain rows may be created by a named service instead of an
--    account. A service can only propose: review and apply still need a
--    working-group contact or lead (or a Hub admin), and neither can be the
--    proposer, so nothing a service writes reaches members unreviewed.
-- 2. Seed six negotiation tracks (draft, not published) mapped to their
--    working groups and to the Negotiations MCP track names.
-- 3. A cache of MCP document versions (immutable, keyed by version id) and a
--    run ledger.

ALTER TABLE collective_sources ALTER COLUMN owner_account_id DROP NOT NULL;
ALTER TABLE collective_sources ADD COLUMN IF NOT EXISTS service_name text;
ALTER TABLE collective_sources DROP CONSTRAINT IF EXISTS collective_sources_owner_or_service;
ALTER TABLE collective_sources ADD CONSTRAINT collective_sources_owner_or_service
  CHECK (owner_account_id IS NOT NULL OR service_name IS NOT NULL);

ALTER TABLE collective_source_versions ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE collective_source_versions ADD COLUMN IF NOT EXISTS created_by_service text;
ALTER TABLE collective_source_versions DROP CONSTRAINT IF EXISTS collective_source_versions_creator;
ALTER TABLE collective_source_versions ADD CONSTRAINT collective_source_versions_creator
  CHECK (created_by IS NOT NULL OR created_by_service IS NOT NULL);

ALTER TABLE collective_candidates ALTER COLUMN proposer_account_id DROP NOT NULL;
ALTER TABLE collective_candidates ADD COLUMN IF NOT EXISTS proposer_service text;
ALTER TABLE collective_candidates DROP CONSTRAINT IF EXISTS collective_candidates_proposer;
ALTER TABLE collective_candidates ADD CONSTRAINT collective_candidates_proposer
  CHECK (proposer_account_id IS NOT NULL OR proposer_service IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS collective_candidates_service_idempotency
  ON collective_candidates (proposer_service, idempotency_key)
  WHERE proposer_service IS NOT NULL AND idempotency_key IS NOT NULL;

ALTER TABLE negotiation_tracks
  ADD COLUMN IF NOT EXISTS source_tracks text[] NOT NULL DEFAULT '{}';

INSERT INTO negotiation_tracks (slug, topic, summary, activity_status, publication_status, source_tracks)
VALUES
  ('ace', 'Action for Climate Empowerment (ACE)',
   'Glasgow work programme on ACE: education, training, public awareness, participation and access to information.',
   'watching', 'draft', ARRAY['ACE']),
  ('adaptation', 'Adaptation',
   'Global goal on adaptation, national adaptation plans, LDC matters and adaptation finance arrangements.',
   'watching', 'draft', ARRAY['Adaptation']),
  ('finance', 'Climate finance and Article 6',
   'Long-term finance, the climate finance work programme (Article 9.1), funds, Standing Committee on Finance and Article 6 markets.',
   'watching', 'draft', ARRAY['Finance', 'Article 6']),
  ('just-transition', 'Just transition',
   'United Arab Emirates just transition work programme.',
   'watching', 'draft', ARRAY['Just Transition']),
  ('agriculture-food-security', 'Agriculture and food security',
   'Sharm el-Sheikh joint work on agriculture and food security.',
   'watching', 'draft', ARRAY['Agriculture and food security']),
  ('technology', 'Technology',
   'Technology Mechanism, Climate Technology Centre and Network and the technology implementation programme.',
   'watching', 'draft', ARRAY['Technology'])
ON CONFLICT (slug) DO NOTHING;

INSERT INTO negotiation_track_working_groups (track_id, working_group_slug)
SELECT t.id, m.wg
  FROM negotiation_tracks t
  JOIN (VALUES
    ('ace', 'ace'),
    ('adaptation', 'adaptation'),
    ('finance', 'finance'),
    ('just-transition', 'just-transition'),
    ('agriculture-food-security', 'agriculture'),
    ('technology', 'technology')
  ) AS m(track, wg) ON m.track = t.slug
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS negotiation_digest_documents (
  version_id text PRIMARY KEY,
  document_id text NOT NULL,
  source_track text NOT NULL,
  title text NOT NULL,
  document_status text,
  standing text NOT NULL CHECK (standing IN ('adopted', 'report', 'draft', 'submission', 'other')),
  symbol text,
  publication_date date,
  source_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_run uuid,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS negotiation_digest_documents_track
  ON negotiation_digest_documents (source_track, first_seen_at DESC);

CREATE TABLE IF NOT EXISTS negotiation_digest_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger text NOT NULL CHECK (trigger IN ('schedule', 'manual')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'partial', 'failed')),
  since_date date,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS negotiation_digest_runs_started
  ON negotiation_digest_runs (started_at DESC);
