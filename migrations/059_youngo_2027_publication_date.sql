-- Keep the proposed publication day with the editable consultation schedule.
ALTER TABLE consult_cycles ADD COLUMN IF NOT EXISTS publication_due date;

UPDATE consult_cycles
   SET publication_due = DATE '2026-12-22'
 WHERE slug = 'youngo-2027'
   AND (decision_due AT TIME ZONE 'UTC')::date = DATE '2026-12-21'
   AND publication_due IS NULL;
