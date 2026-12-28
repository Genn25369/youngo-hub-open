-- YOUNGO 2027 consultation: one input pool for form answers and call points,
-- a proposals board with upvotes and comments, consultation calls with RSVP,
-- flags and an append-only moderation log. Every table carries cycle_id so the
-- same structure serves later cycles. Rows marked is_demo exist only for the
-- Council preview and are removed before launch.

CREATE TABLE IF NOT EXISTS consult_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  phase text NOT NULL DEFAULT 'draft' CHECK (
    phase IN ('draft', 'open', 'council_drafting', 'decided', 'published', 'archived')
  ),
  preview_mode boolean NOT NULL DEFAULT false,
  opens_at timestamptz,
  closes_at timestamptz,
  council_draft_due timestamptz,
  decision_due timestamptz,
  published_at timestamptz,
  workplan_url text NOT NULL DEFAULT '' CHECK (char_length(workplan_url) <= 500),
  record_url text NOT NULL DEFAULT '' CHECK (char_length(record_url) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Per-cycle consultation responsibilities, assigned by an admin.
CREATE TABLE IF NOT EXISTS consult_roles (
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('council', 'facilitator', 'moderator')),
  assigned_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cycle_id, account_id, role)
);

-- Tag snapshot per respondent and cycle, so later profile edits do not
-- rewrite what was said under which tags.
CREATE TABLE IF NOT EXISTS consult_participants (
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  organization text NOT NULL CHECK (char_length(organization) BETWEEN 2 AND 160),
  wgs text[] NOT NULL DEFAULT '{}',
  region text NOT NULL CHECK (char_length(region) BETWEEN 2 AND 80),
  mapa boolean NOT NULL DEFAULT false,
  roles text[] NOT NULL DEFAULT '{}',
  show_name boolean NOT NULL DEFAULT false,
  is_minor boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cycle_id, account_id)
);

CREATE TABLE IF NOT EXISTS consult_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence BETWEEN 1 AND 99),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  topic text NOT NULL DEFAULT '' CHECK (char_length(topic) <= 1000),
  starts_at timestamptz NOT NULL,
  duration_min integer NOT NULL DEFAULT 90 CHECK (duration_min BETWEEN 15 AND 480),
  meeting_url text NOT NULL DEFAULT '' CHECK (char_length(meeting_url) <= 500),
  notes_url text NOT NULL DEFAULT '' CHECK (char_length(notes_url) <= 500),
  attendee_count integer CHECK (attendee_count IS NULL OR attendee_count BETWEEN 0 AND 100000),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS consult_calls_cycle ON consult_calls (cycle_id, starts_at);

CREATE TABLE IF NOT EXISTS consult_call_rsvps (
  call_id uuid NOT NULL REFERENCES consult_calls(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (call_id, account_id)
);

-- One pool for everything said: platform form answers and call points.
CREATE TABLE IF NOT EXISTS consult_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('platform', 'call')),
  kind text NOT NULL CHECK (kind IN ('form_answer', 'call_point')),
  question_key text CHECK (question_key IS NULL OR char_length(question_key) <= 40),
  goal_area text CHECK (goal_area IS NULL OR char_length(goal_area) <= 40),
  point_type text CHECK (point_type IS NULL OR point_type IN ('priority', 'proposal', 'concern', 'question')),
  value_json jsonb,
  text_value text NOT NULL DEFAULT '' CHECK (char_length(text_value) <= 8000),
  author_account_id uuid REFERENCES hub_accounts(id) ON DELETE CASCADE,
  call_id uuid REFERENCES consult_calls(id) ON DELETE CASCADE,
  tags_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  show_name boolean NOT NULL DEFAULT false,
  is_minor boolean NOT NULL DEFAULT false,
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 160),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'form_answer' AND source = 'platform' AND question_key IS NOT NULL)
    OR (kind = 'call_point' AND source = 'call' AND call_id IS NOT NULL)
  ),
  -- A minor's name is never stored for display.
  CHECK (NOT is_minor OR display_name IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS consult_inputs_one_answer
  ON consult_inputs (cycle_id, author_account_id, question_key)
  WHERE kind = 'form_answer' AND author_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS consult_inputs_cycle ON consult_inputs (cycle_id, kind, created_at);

CREATE TABLE IF NOT EXISTS consult_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'platform' CHECK (source IN ('platform', 'call')),
  call_id uuid REFERENCES consult_calls(id) ON DELETE SET NULL,
  goal_area text NOT NULL CHECK (char_length(goal_area) BETWEEN 2 AND 40),
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 140),
  body text NOT NULL CHECK (char_length(body) BETWEEN 20 AND 4000),
  ask text NOT NULL DEFAULT '' CHECK (char_length(ask) <= 1000),
  author_account_id uuid REFERENCES hub_accounts(id) ON DELETE CASCADE,
  tags_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  show_name boolean NOT NULL DEFAULT false,
  is_minor boolean NOT NULL DEFAULT false,
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 160),
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'hidden', 'deleted')),
  is_demo boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_minor OR display_name IS NULL)
);

CREATE INDEX IF NOT EXISTS consult_proposals_cycle ON consult_proposals (cycle_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS consult_votes (
  proposal_id uuid NOT NULL REFERENCES consult_proposals(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proposal_id, account_id)
);

-- Demo upvotes have no account; they are counted separately.
ALTER TABLE consult_proposals
  ADD COLUMN IF NOT EXISTS demo_votes integer NOT NULL DEFAULT 0 CHECK (demo_votes >= 0);

CREATE TABLE IF NOT EXISTS consult_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES consult_proposals(id) ON DELETE CASCADE,
  author_account_id uuid REFERENCES hub_accounts(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 2000),
  tags_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  show_name boolean NOT NULL DEFAULT false,
  is_minor boolean NOT NULL DEFAULT false,
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 160),
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'hidden', 'deleted')),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_minor OR display_name IS NULL)
);

CREATE INDEX IF NOT EXISTS consult_comments_proposal ON consult_comments (proposal_id, created_at);

CREATE TABLE IF NOT EXISTS consult_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('proposal', 'comment')),
  target_id uuid NOT NULL,
  reporter_account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  resolved_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id, reporter_account_id)
);

-- Append-only. actor_account_id is NULL for the automatic three-flag hide.
CREATE TABLE IF NOT EXISTS consult_moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES consult_cycles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('proposal', 'comment')),
  target_id uuid NOT NULL,
  actor_account_id uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('approve', 'hide', 'restore', 'auto_hide')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION consult_moderation_actions_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'consult_moderation_actions is append-only';
END;
$$;

DROP TRIGGER IF EXISTS consult_moderation_actions_no_change ON consult_moderation_actions;
CREATE TRIGGER consult_moderation_actions_no_change
  BEFORE UPDATE OR DELETE ON consult_moderation_actions
  FOR EACH ROW EXECUTE FUNCTION consult_moderation_actions_append_only();

-- The YOUNGO 2027 cycle. Dates are the proposed ones from the v2 spec and are
-- changed by an admin on the page. It starts in draft: nothing is open.
INSERT INTO consult_cycles (slug, title, phase, opens_at, closes_at, council_draft_due, decision_due)
VALUES (
  'youngo-2027',
  'YOUNGO 2027: Shape next year''s direction',
  'draft',
  '2026-12-02T00:00:00Z',
  '2026-12-13T23:59:00Z',
  '2026-12-18T23:59:00Z',
  '2026-12-21T23:59:00Z'
)
ON CONFLICT (slug) DO NOTHING;

-- The three proposed consultation calls. Times are placeholders until the
-- facilitators confirm them; an admin adds the meeting link on the page.
INSERT INTO consult_calls (cycle_id, sequence, title, topic, starts_at, duration_min)
SELECT c.id, v.sequence, v.title, v.topic, v.starts_at::timestamptz, 90
  FROM consult_cycles c
 CROSS JOIN (VALUES
   (1, 'Call 1: Kick-off', '2026 review and the 2027 priorities.', '2026-12-03T14:00:00Z'),
   (2, 'Call 2: Reforms and structure', 'Asia-Pacific and Africa friendly. Reforms and structure.', '2026-12-08T08:00:00Z'),
   (3, 'Call 3: Open proposals and wrap-up', 'Americas friendly. Open proposals and wrap-up.', '2026-12-11T18:00:00Z')
 ) AS v(sequence, title, topic, starts_at)
 WHERE c.slug = 'youngo-2027'
   AND NOT EXISTS (
     SELECT 1 FROM consult_calls x WHERE x.cycle_id = c.id AND x.sequence = v.sequence AND NOT x.is_demo
   );
