-- Guardian pathway requests. Not membership applications.
-- A person who says they are under 18 does not get an account here.
-- Rows store the adult's name, email, relationship and confirmation only.
CREATE TABLE IF NOT EXISTS guardian_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_name text NOT NULL,
  guardian_email text NOT NULL,
  relationship text NOT NULL CHECK (relationship IN ('parent', 'legal_guardian')),
  consent_statement text NOT NULL,
  consented_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guardian_enquiries_created
  ON guardian_enquiries (created_at);
