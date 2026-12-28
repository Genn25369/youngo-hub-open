-- Seed the Reforms campaign and its four workstreams from the pinned card
-- "after-cop31-join-the-youngo-reforms-team" (live revision 746dee3e).
-- Idempotent and non-destructive: existing rows are left as they are.
-- Run AFTER migration 069, e.g.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/database/seed-reforms-taskforces.sql
BEGIN;
INSERT INTO taskforce_campaigns (key, title, description, card_slug, status, show_counts)
VALUES (
  'youngo-reforms',
  'YOUNGO Reforms Team',
  'After COP31: join the YOUNGO Reforms Team.',
  'after-cop31-join-the-youngo-reforms-team',
  'open',
  true
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO taskforces (campaign_id, key, source_stream_id, title, description, sub_items, join_url, join_label, icon, status, position)
SELECT c.id, v.key, v.stream_id, v.title, v.description, v.sub_items::jsonb, v.join_url, 'Join WhatsApp', v.icon, 'open', v.position
FROM taskforce_campaigns c,
(VALUES
  ('reforms-digital-governance', 'digital-governance', 'Digital governance and communications',
   'Digital assets, and how YOUNGO speaks internally and externally.',
   '[{"label":"Digital asset governance","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000042/edit?usp=drivesdk"},{"label":"External Comms","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000043/edit?usp=drivesdk"},{"label":"Internal Comms","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000044/edit?usp=drivesdk"}]',
   'https://chat.whatsapp.com/Example000000000000009?mode=gi_t', 'comms', 1),
  ('reforms-finance-resources', 'finance-resources', 'Finance and resources',
   'Funding guidelines and the fundraising strategy.',
   '[{"label":"Funding guidelines","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000045/edit?usp=drivesdk"},{"label":"Fundraising strategy","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000046/edit?usp=drivesdk"}]',
   'https://chat.whatsapp.com/Example000000000000010?mode=gi_t', 'finance', 2),
  ('reforms-governance-representation', 'governance-representation', 'Governance and representation',
   'The FP mandate and the election process.',
   '[{"label":"FP Mandate (DMP proposal)","url":"https://docs.google.com/document/u/3/d/Example0000000000000000000000000000000000047/edit?tab=t.nms8evdrxxnb"},{"label":"EPG (DMP proposal)","url":"https://docs.google.com/document/u/3/d/Example0000000000000000000000000000000000048/edit?tab=t.3ub0hrjt4jr2"}]',
   'https://chat.whatsapp.com/Example000000000000011?mode=gi_t', 'governance', 3),
  ('reforms-institutional-structures', 'institutional-structures', 'Institutional structures',
   'Council, interim GCT, and Operational Team mandates.',
   '[{"label":"Council mandate","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000049/edit?usp=drivesdk"},{"label":"Interim glocal coordination team mandate","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000050/edit?usp=drivesdk"},{"label":"Operational team mandate","url":"https://docs.google.com/document/d/Example0000000000000000000000000000000000051/edit?usp=drivesdk"}]',
   'https://chat.whatsapp.com/Example000000000000012?mode=gi_t', 'structure', 4)
) AS v(key, stream_id, title, description, sub_items, join_url, icon, position)
WHERE c.key = 'youngo-reforms'
ON CONFLICT (key) DO NOTHING;
COMMIT;
