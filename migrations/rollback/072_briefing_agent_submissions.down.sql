DROP INDEX IF EXISTS collective_candidates_agent_period;
ALTER TABLE collective_candidates
  DROP COLUMN IF EXISTS withdrawn_reason,
  DROP COLUMN IF EXISTS superseded_by,
  DROP COLUMN IF EXISTS submission_hash,
  DROP COLUMN IF EXISTS submission_period,
  DROP COLUMN IF EXISTS briefing_agent_token_id,
  DROP COLUMN IF EXISTS submitted_by_agent;
DROP TABLE IF EXISTS briefing_agent_tokens;
