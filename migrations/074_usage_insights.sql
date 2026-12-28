-- Usage insights: when an account was last active, and daily totals of what
-- people use on the Hub, so the Hub can be improved.
--
-- last_active_on is a date, not a time: the last UTC day the member opened the
-- Hub in a browser. It is the only usage fact stored against a person.
--
-- usage_daily holds totals only. It has no account id, no page address with a
-- slug or search text, no IP address and no browser details.
--   active : name 'new' (signed up that day) or 'returning'; total = accounts
--   view   : name = page key from shared/usage.js; total = page opens,
--            people = accounts that opened it that day (approximate)
--   action : name = HTTP method and route pattern; total = attempts,
--            failed = attempts the Hub refused or could not complete
--
-- Nothing is written unless USAGE_INSIGHTS_ENABLED=true.
-- Additive only. Rollback SQL: migrations/rollback/074_usage_insights.down.sql
ALTER TABLE hub_accounts ADD COLUMN IF NOT EXISTS last_active_on date;

CREATE INDEX IF NOT EXISTS idx_hub_accounts_last_active
  ON hub_accounts (last_active_on) WHERE last_active_on IS NOT NULL;

CREATE TABLE IF NOT EXISTS usage_daily (
  day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('active', 'view', 'action')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  total integer NOT NULL DEFAULT 0 CHECK (total >= 0),
  people integer NOT NULL DEFAULT 0 CHECK (people >= 0),
  failed integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  PRIMARY KEY (day, kind, name)
);

COMMENT ON COLUMN hub_accounts.last_active_on IS
  'Last UTC day the member opened the Hub. Date only. Admins only; never indexed by Intelligence.';
COMMENT ON TABLE usage_daily IS
  'Daily usage totals without any account reference. Kept for 13 months.';
