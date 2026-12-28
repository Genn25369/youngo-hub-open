-- Structured template fields for Contact Point sessions (hook, intro, agenda,
-- closing line, sign-off). Null for sessions created before the template.
ALTER TABLE cp_sessions ADD COLUMN IF NOT EXISTS layout jsonb;
