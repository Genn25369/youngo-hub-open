-- Public FAQ/contact documents use independent content review, never apply-now.
ALTER TABLE hub_content_revisions ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE hub_content_revisions DROP CONSTRAINT IF EXISTS hub_content_revisions_content_type_check;
ALTER TABLE hub_content_revisions ADD CONSTRAINT hub_content_revisions_content_type_check
  CHECK (content_type IN ('event', 'announcement', 'resource', 'page'));
ALTER TABLE hub_content_publications DROP CONSTRAINT IF EXISTS hub_content_publications_content_type_check;
ALTER TABLE hub_content_publications ADD CONSTRAINT hub_content_publications_content_type_check
  CHECK (content_type IN ('event', 'announcement', 'resource', 'page'));
