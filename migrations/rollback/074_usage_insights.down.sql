-- Rollback for migrations/074_usage_insights.sql. Not run by migrate.js.
-- Run only after pointing the release back to a build without 074. Last-active
-- dates and usage totals are lost. Back up first.
BEGIN;
DROP TABLE IF EXISTS usage_daily;
DROP INDEX IF EXISTS idx_hub_accounts_last_active;
ALTER TABLE hub_accounts DROP COLUMN IF EXISTS last_active_on;
DELETE FROM schema_migrations WHERE name = '074_usage_insights.sql';
COMMIT;
