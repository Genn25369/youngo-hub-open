-- Offline authority operations have no implicit admin, browser or agent grants.
-- Provision verified humans and exact scopes through a separately reviewed
-- operator procedure. This migration creates no credentials or grants.
CREATE TABLE authority_operator_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES hub_accounts(id),
  principal_type text NOT NULL DEFAULT 'human' CHECK (principal_type='human'),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  version uuid NOT NULL DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','revoked')),
  expires_at timestamptz NOT NULL,
  evidence_reference text NOT NULL CHECK (length(btrim(evidence_reference)) BETWEEN 1 AND 500)
);
CREATE TABLE authority_operation_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id uuid NOT NULL REFERENCES authority_operator_credentials(id),
  instance_id text NOT NULL CHECK (length(btrim(instance_id)) BETWEEN 1 AND 100),
  target_account_id uuid NOT NULL REFERENCES hub_accounts(id),
  capability text NOT NULL CHECK (capability IN ('authority.review','recovery.propose','recovery.review','recovery.apply','recovery.inspect')),
  version uuid NOT NULL DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','revoked')),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at>starts_at),
  evidence_reference text NOT NULL CHECK (length(btrim(evidence_reference)) BETWEEN 1 AND 500),
  UNIQUE(credential_id,instance_id,target_account_id,capability)
);
CREATE TABLE authority_technical_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id text NOT NULL CHECK (length(btrim(instance_id)) BETWEEN 1 AND 100),
  target_account_id uuid NOT NULL REFERENCES hub_accounts(id),
  version uuid NOT NULL DEFAULT gen_random_uuid(),
  state text NOT NULL CHECK (state IN ('active','locked','revoked')),
  expires_at timestamptz NOT NULL,
  capabilities text[] NOT NULL CHECK (
    cardinality(capabilities)>0 AND array_position(capabilities,NULL) IS NULL AND
    capabilities <@ ARRAY['technical.access.repair','technical.audit.inspect']::text[]
  )
);
CREATE TABLE authority_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id text NOT NULL CHECK (length(btrim(instance_id)) BETWEEN 1 AND 100),
  target_account_id uuid NOT NULL REFERENCES hub_accounts(id),
  opened_by uuid NOT NULL REFERENCES authority_operator_credentials(id),
  incident_reference text NOT NULL CHECK (length(btrim(incident_reference)) BETWEEN 1 AND 300),
  version uuid NOT NULL DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','closed'))
);
CREATE TABLE authority_verified_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id text NOT NULL,
  target_account_id uuid NOT NULL REFERENCES hub_accounts(id),
  packet_id text NOT NULL CHECK (packet_id ~ '^[a-f0-9]{64}$'),
  reviewer_credential_id uuid NOT NULL REFERENCES authority_operator_credentials(id),
  authority_binding jsonb NOT NULL,
  review_record jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE authority_recovery_plans (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{64}$'),
  instance_id text NOT NULL,
  target_account_id uuid NOT NULL REFERENCES hub_accounts(id),
  source_grant_id uuid NOT NULL REFERENCES authority_technical_grants(id),
  incident_id uuid NOT NULL REFERENCES authority_incidents(id),
  incident_version uuid NOT NULL,
  operator_credential_id uuid NOT NULL REFERENCES authority_operator_credentials(id),
  operator_binding jsonb NOT NULL,
  payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected','applied','expired')),
  reviewer_credential_id uuid REFERENCES authority_operator_credentials(id),
  reviewer_binding jsonb,
  reviewed_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (state NOT IN ('approved','applied') OR (reviewer_credential_id IS NOT NULL AND reviewer_binding IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE TABLE authority_operation_replays (
  credential_id uuid NOT NULL REFERENCES authority_operator_credentials(id),
  instance_id text NOT NULL,
  action text NOT NULL,
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 100),
  request_hash text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(credential_id,instance_id,action,idempotency_key)
);
-- Source changes, even with unchanged business fields, invalidate approvals.
CREATE FUNCTION authority_advance_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.version := gen_random_uuid(); RETURN NEW; END $$;
CREATE TRIGGER authority_credential_version BEFORE UPDATE ON authority_operator_credentials FOR EACH ROW EXECUTE FUNCTION authority_advance_version();
CREATE TRIGGER authority_operation_grant_version BEFORE UPDATE ON authority_operation_grants FOR EACH ROW EXECUTE FUNCTION authority_advance_version();
CREATE TRIGGER authority_technical_grant_version BEFORE UPDATE ON authority_technical_grants FOR EACH ROW EXECUTE FUNCTION authority_advance_version();
CREATE TRIGGER authority_incident_version BEFORE UPDATE ON authority_incidents FOR EACH ROW EXECUTE FUNCTION authority_advance_version();
CREATE FUNCTION authority_protect_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.instance_id,NEW.target_account_id,NEW.source_grant_id,NEW.incident_id,NEW.incident_version,NEW.operator_credential_id,NEW.operator_binding,NEW.payload,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.instance_id,OLD.target_account_id,OLD.source_grant_id,OLD.incident_id,OLD.incident_version,OLD.operator_credential_id,OLD.operator_binding,OLD.payload,OLD.created_at)
  THEN RAISE EXCEPTION 'Recovery plan is immutable'; END IF;
  IF OLD.state IN ('rejected','applied','expired') OR
     (OLD.state='approved' AND NEW.state NOT IN ('applied','expired')) OR
     (OLD.state='pending' AND NEW.state NOT IN ('approved','rejected','expired'))
  THEN RAISE EXCEPTION 'Invalid recovery lifecycle transition'; END IF;
  IF OLD.state='approved' AND ROW(NEW.reviewer_credential_id,NEW.reviewer_binding,NEW.reviewed_at)
     IS DISTINCT FROM ROW(OLD.reviewer_credential_id,OLD.reviewer_binding,OLD.reviewed_at)
  THEN RAISE EXCEPTION 'Recovery review is immutable'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER authority_recovery_immutability BEFORE UPDATE ON authority_recovery_plans FOR EACH ROW EXECUTE FUNCTION authority_protect_plan();
CREATE FUNCTION authority_protect_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Authority review/replay record is immutable'; END $$;
CREATE TRIGGER authority_verified_review_immutability BEFORE UPDATE ON authority_verified_reviews FOR EACH ROW EXECUTE FUNCTION authority_protect_record();
CREATE TRIGGER authority_replay_immutability BEFORE UPDATE ON authority_operation_replays FOR EACH ROW EXECUTE FUNCTION authority_protect_record();
