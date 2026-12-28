-- Contact-point pilot: public actions for the "This week" section.
-- A Contact Point of the pilot working group submits a source URL and the
-- fields in the staging handoff template; a different, designated reviewer
-- checks the official source, deadline and visibility before it is open.
-- Only status='open' AND visibility='public' AND reviewed rows are public.
CREATE TABLE IF NOT EXISTS public_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 160),
  source_url text NOT NULL CHECK (source_url LIKE 'https://%'),
  deadline_at timestamptz NOT NULL,
  deadline_zone text NOT NULL,
  owner_team text NOT NULL,
  next_action_url text NOT NULL CHECK (next_action_url LIKE 'https://%'),
  next_action_label text,
  status text NOT NULL DEFAULT 'pending_review' CHECK (
    status IN ('draft', 'pending_review', 'open', 'closed', 'withdrawn')
  ),
  visibility text NOT NULL DEFAULT 'member' CHECK (
    visibility IN ('public', 'member')
  ),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  -- An open action must carry an independent review.
  CONSTRAINT public_actions_open_reviewed CHECK (
    status <> 'open'
    OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL
        AND reviewed_by <> created_by)
  )
);
CREATE INDEX IF NOT EXISTS idx_public_actions_this_week
  ON public_actions (deadline_at)
  WHERE status = 'open' AND visibility = 'public';
CREATE INDEX IF NOT EXISTS idx_public_actions_wg
  ON public_actions (wg_slug, created_at DESC);

COMMENT ON TABLE public_actions IS
  'Contact-point pilot actions. Public pages read only open, public, independently reviewed rows with a deadline in the next 7 days.';
