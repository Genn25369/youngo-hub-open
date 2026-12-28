CREATE TABLE IF NOT EXISTS stocktake_2026_submissions (
  body_slug text NOT NULL,
  track text NOT NULL CHECK (track IN ('', 'mitigation', 'technology')),
  links text[] NOT NULL CHECK (cardinality(links) <= 100),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  PRIMARY KEY (body_slug, track)
);
