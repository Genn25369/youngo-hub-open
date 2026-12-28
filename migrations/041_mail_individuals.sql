-- Individual recipients on a mandate mail draft.

ALTER TABLE mail_drafts DROP CONSTRAINT IF EXISTS mail_drafts_scope_type_check;
ALTER TABLE mail_drafts ADD CONSTRAINT mail_drafts_scope_type_check
  CHECK (scope_type IN ('working_group', 'constituency', 'individual'));

ALTER TABLE mail_drafts
  ADD COLUMN IF NOT EXISTS recipients jsonb NOT NULL DEFAULT '[]'::jsonb;
