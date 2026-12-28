-- YOUNGO 2027: call times are suggestions until the GCT confirms them
-- (the owner, 30 Nov 2026). Adds a per-call flag that an admin ticks once a time is
-- confirmed. Every existing call, including the three seeded ones, starts as
-- unconfirmed; no call text is changed.
ALTER TABLE consult_calls
  ADD COLUMN IF NOT EXISTS time_confirmed boolean NOT NULL DEFAULT false;
