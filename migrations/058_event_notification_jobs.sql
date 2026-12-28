-- Scheduled in-app and device-push reminders for constituency-wide calendar
-- events (24 hours before, 1 hour before, and at start). Email is never
-- queued for these jobs. The worker claims due rows; they are not sent at
-- insert time.
CREATE TABLE IF NOT EXISTS event_notification_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tomorrow', 'one_hour', 'starting')),
  fire_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  event_title text NOT NULL,
  meeting_url text,
  action_url text NOT NULL,
  audience text NOT NULL DEFAULT 'all_members'
    CHECK (audience IN ('all_members')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'running', 'done', 'cancelled', 'failed')),
  dedupe_base text NOT NULL UNIQUE,
  recipient_count integer,
  inbox_count integer,
  push_count integer,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  UNIQUE (event_slug, kind)
);

CREATE INDEX IF NOT EXISTS idx_event_notification_jobs_due
  ON event_notification_jobs (fire_at, created_at)
  WHERE status = 'scheduled';

COMMENT ON TABLE event_notification_jobs IS
  'One row per constituency-call reminder. Fan-out to members happens only after fire_at, in-app and push only.';
