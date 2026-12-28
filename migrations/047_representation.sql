-- Constituency roles, selection rounds, and meeting action points.
-- Public reads expose appointed names and applicant counts. Unselected
-- applicant rows stay on selection_applicants and are not published.

CREATE TABLE IF NOT EXISTS constituency_role_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (
    kind IN (
      'contact_point',
      'liaison',
      'coordinator',
      'council_representative',
      'gct_member'
    )
  ),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  body_slug text NOT NULL CHECK (char_length(body_slug) BETWEEN 2 AND 40),
  body_label text NOT NULL CHECK (char_length(body_label) BETWEEN 2 AND 80),
  origin text NOT NULL CHECK (origin IN ('selection', 'legacy_2026', 'body_request')),
  origin_note text NOT NULL DEFAULT '',
  evidence_url text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'claimed' CHECK (
    status IN ('claimed', 'returned', 'confirmed', 'ended')
  ),
  return_note text NOT NULL DEFAULT '',
  selection_round_id uuid,
  confirmed_by uuid REFERENCES hub_accounts(id),
  confirmed_at timestamptz,
  ended_at timestamptz,
  end_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS constituency_role_claims_account
  ON constituency_role_claims (account_id, status);
CREATE INDEX IF NOT EXISTS constituency_role_claims_public
  ON constituency_role_claims (status, body_slug);

CREATE TABLE IF NOT EXISTS selection_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (char_length(slug) BETWEEN 2 AND 80),
  role_kind text NOT NULL,
  role_title text NOT NULL,
  body_slug text NOT NULL,
  body_label text NOT NULL,
  status text NOT NULL DEFAULT 'announced' CHECK (
    status IN ('announced', 'open', 'closed', 'decided', 'withdrawn')
  ),
  eligibility text NOT NULL,
  apply_url text NOT NULL DEFAULT '',
  opens_on timestamptz,
  closes_on timestamptz,
  published boolean NOT NULL DEFAULT false,
  applicant_count integer,
  rationale text NOT NULL DEFAULT '',
  conflict_note text NOT NULL DEFAULT '',
  withdraw_reason text NOT NULL DEFAULT '',
  report text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES hub_accounts(id),
  recorded_at timestamptz,
  created_by uuid NOT NULL REFERENCES hub_accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'decided' OR (applicant_count IS NOT NULL AND recorded_by IS NOT NULL))
);

ALTER TABLE constituency_role_claims
  DROP CONSTRAINT IF EXISTS constituency_role_claims_round_fk;
ALTER TABLE constituency_role_claims
  ADD CONSTRAINT constituency_role_claims_round_fk
  FOREIGN KEY (selection_round_id) REFERENCES selection_rounds(id);

CREATE TABLE IF NOT EXISTS selection_applicants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES selection_rounds(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'applied' CHECK (
    status IN ('applied', 'appointed', 'not_selected')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (round_id, account_id)
);

CREATE TABLE IF NOT EXISTS meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body_slug text NOT NULL,
  body_label text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  held_at timestamptz,
  minutes_url text NOT NULL DEFAULT '',
  extract text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'body' CHECK (visibility IN ('body', 'public')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'filed')),
  filed_by uuid REFERENCES hub_accounts(id),
  created_by uuid NOT NULL REFERENCES hub_accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS meetings_body ON meetings (body_slug, status, created_at DESC);

CREATE TABLE IF NOT EXISTS meeting_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  detail text NOT NULL DEFAULT '',
  owner_account_id uuid REFERENCES hub_accounts(id),
  due_on date,
  status text NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'in_progress', 'done', 'dropped')
  ),
  drop_reason text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES hub_accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'dropped' OR char_length(drop_reason) > 0)
);

CREATE INDEX IF NOT EXISTS meeting_actions_open
  ON meeting_actions (status, due_on);

CREATE TABLE IF NOT EXISTS representation_notes (
  id integer PRIMARY KEY CHECK (id = 1),
  body text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES hub_accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO representation_notes (id, body)
VALUES (1, '')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS role_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  email_key text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  body_slug text NOT NULL,
  body_label text NOT NULL,
  origin text NOT NULL,
  selection_round_id uuid REFERENCES selection_rounds(id),
  expires_at timestamptz NOT NULL,
  used_by uuid REFERENCES hub_accounts(id),
  used_at timestamptz,
  created_by uuid NOT NULL REFERENCES hub_accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
