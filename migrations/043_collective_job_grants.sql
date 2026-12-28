-- Scoped text-ingestion grants. A grant can propose a candidate. It cannot accept or apply one.

CREATE TABLE IF NOT EXISTS collective_job_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  service_name text NOT NULL,
  permitted_action text NOT NULL CHECK (permitted_action IN ('ingest_text')),
  owner_account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collective_job_grants_owner
  ON collective_job_grants (owner_account_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS collective_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id uuid NOT NULL REFERENCES collective_job_grants(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  content_hash text NOT NULL,
  state text NOT NULL CHECK (state IN ('proposed')),
  candidate_id uuid REFERENCES collective_candidates(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (grant_id, idempotency_key)
);
