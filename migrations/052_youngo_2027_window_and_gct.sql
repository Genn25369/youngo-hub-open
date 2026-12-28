-- YOUNGO 2027: apply the owner's decisions of 30 Nov 2026.
-- * The consultation window is Mon 30 Nov – Sun 13 Dec 2026 (23:59 UTC).
--   Close, Council drafting (18 Dec) and decision (21 Dec) dates seeded by
--   051 already match and are not changed here.
-- * The GCT (Global Coordination Team) hosts the consultation calls.
-- Only rows still carrying the values seeded by 051 are touched, so dates or
-- topics an admin already changed on the page are left alone. Opening input
-- stays an admin action (phase 'open'); opens_at is the published date.

UPDATE consult_cycles
   SET opens_at = '2026-11-30T00:00:00Z'
 WHERE slug = 'youngo-2027'
   AND opens_at = '2026-12-02T00:00:00Z';

UPDATE consult_calls x
   SET topic = 'Hosted by the GCT. ' || x.topic,
       updated_at = now()
  FROM consult_cycles c
 WHERE c.id = x.cycle_id
   AND c.slug = 'youngo-2027'
   AND NOT x.is_demo
   AND x.sequence IN (1, 2, 3)
   AND x.topic IN (
     '2026 review and the 2027 priorities.',
     'Asia-Pacific and Africa friendly. Reforms and structure.',
     'Americas friendly. Open proposals and wrap-up.'
   );
