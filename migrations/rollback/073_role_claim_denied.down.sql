-- Rollback for migrations/073_role_claim_denied.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 073.
-- Denied claims become 'returned' with their note kept, which is how denials
-- were recorded before 073. Back up first.
BEGIN;
UPDATE constituency_role_claims
   SET status = 'returned',
       return_note = CASE WHEN btrim(return_note) = '' THEN 'Denied' ELSE return_note END
 WHERE status = 'denied';
ALTER TABLE constituency_role_claims
  DROP CONSTRAINT IF EXISTS constituency_role_claims_status_check;
ALTER TABLE constituency_role_claims
  ADD CONSTRAINT constituency_role_claims_status_check CHECK (
    status IN ('claimed', 'returned', 'confirmed', 'ended')
  );
DELETE FROM schema_migrations WHERE name = '073_role_claim_denied.sql';
COMMIT;
