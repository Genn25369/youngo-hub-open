-- Working-group sessions that Contact Points publish themselves, the posters
-- they upload, and working-group reminder jobs.

-- Reminder jobs can now target one working group as well as all members.
ALTER TABLE event_notification_jobs
  DROP CONSTRAINT IF EXISTS event_notification_jobs_audience_check;
ALTER TABLE event_notification_jobs
  ADD CONSTRAINT event_notification_jobs_audience_check
  CHECK (audience IN ('all_members', 'working_group'));
ALTER TABLE event_notification_jobs
  ADD COLUMN IF NOT EXISTS audience_wg text;

-- Posters are re-encoded server-side (JPEG, metadata stripped) and served
-- publicly from /media/posters/<id>.jpg. removed_at hides one immediately.
CREATE TABLE IF NOT EXISTS hub_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'poster' CHECK (kind IN ('poster')),
  wg_slug text,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg')),
  bytes bytea NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  width integer NOT NULL,
  height integer NOT NULL,
  sha256 text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid
);
CREATE INDEX IF NOT EXISTS idx_hub_media_creator
  ON hub_media (created_by, created_at DESC);

CREATE TABLE IF NOT EXISTS cp_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wg_slug text NOT NULL,
  event_slug text NOT NULL UNIQUE,
  announcement_slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  time_zone text NOT NULL DEFAULT 'UTC',
  duration_minutes integer NOT NULL,
  register_url text NOT NULL,
  register_host text NOT NULL,
  link_allowlisted boolean NOT NULL,
  image_url text,
  status text NOT NULL CHECK (
    status IN ('pending_review', 'published', 'declined', 'cancelled', 'taken_down')
  ),
  notify_everyone text NOT NULL DEFAULT 'none' CHECK (
    notify_everyone IN ('none', 'requested', 'approved', 'declined')
  ),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid,
  link_reviewed_by uuid,
  link_reviewed_at timestamptz,
  everyone_reviewed_by uuid,
  everyone_reviewed_at timestamptz,
  review_note text,
  closed_at timestamptz,
  closed_by uuid,
  close_reason text,
  group_email_at timestamptz,
  group_email_queued integer,
  group_email_skipped text
);
CREATE INDEX IF NOT EXISTS idx_cp_sessions_wg
  ON cp_sessions (wg_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cp_sessions_review
  ON cp_sessions (created_at DESC)
  WHERE status = 'pending_review' OR notify_everyone = 'requested';

COMMENT ON TABLE cp_sessions IS
  'Working-group sessions published by Contact Points. The event and announcement live in hub_content_publications under event_slug and announcement_slug.';
COMMENT ON TABLE hub_media IS
  'Re-encoded poster images uploaded by Contact Points and staff, served at /media/posters/<id>.jpg.';
