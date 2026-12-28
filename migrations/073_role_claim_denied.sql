-- Role claims can be denied outright, separate from being sent back.
-- Adds 'denied' to the status check on constituency_role_claims.
-- Rollback SQL: migrations/rollback/073_role_claim_denied.down.sql
ALTER TABLE constituency_role_claims
  DROP CONSTRAINT IF EXISTS constituency_role_claims_status_check;
ALTER TABLE constituency_role_claims
  ADD CONSTRAINT constituency_role_claims_status_check CHECK (
    status IN ('claimed', 'returned', 'confirmed', 'ended', 'denied')
  );
