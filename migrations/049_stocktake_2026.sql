-- One contribution to a group's 2026 record. Several contact points can add
-- to the same group. Mitigation and Technology use body_slug energy.

CREATE TABLE IF NOT EXISTS stocktake_2026_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES hub_accounts(id) ON DELETE CASCADE,
  body_slug text NOT NULL CHECK (char_length(body_slug) BETWEEN 2 AND 80),
  body_label text NOT NULL CHECK (char_length(body_label) BETWEEN 2 AND 120),
  track text NOT NULL DEFAULT '' CHECK (track IN ('', 'mitigation', 'technology')),
  confirmer text NOT NULL CHECK (char_length(confirmer) BETWEEN 2 AND 120),
  focus text NOT NULL CHECK (char_length(focus) BETWEEN 10 AND 4000),
  links text NOT NULL DEFAULT '' CHECK (char_length(links) <= 4000),
  cop31 text NOT NULL DEFAULT '' CHECK (char_length(cop31) <= 4000),
  toward_cop32 text NOT NULL DEFAULT '' CHECK (char_length(toward_cop32) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stocktake_2026_body
  ON stocktake_2026_entries (body_slug, created_at DESC);
