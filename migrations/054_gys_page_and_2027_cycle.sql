-- Public GYS page payload, process updates, 2027 cycle, and archive of 2026.
-- Policy Team members publish these directly. This migration does not grant roles.

ALTER TABLE gys_cycles
  ADD COLUMN IF NOT EXISTS page jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS gys_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES gys_cycles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'unpublished')),
  author_id uuid REFERENCES hub_accounts(id) ON DELETE SET NULL,
  published_at timestamptz,
  unpublished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_gys_updates_cycle_published
  ON gys_updates (cycle_id, status, published_at DESC);

INSERT INTO gys_cycles (code, title, year, status, page)
VALUES (
  'gys-2026',
  'Global Youth Statement 2026',
  2026,
  'archived',
  $gys_page_2026${
  "year": 2026,
  "edition": "COY21",
  "title": "The Global Youth Statement 2026",
  "location": "Antalya, Türkiye",
  "targetSession": "COP31",
  "intro": "The Global Youth Statement brings together policy priorities developed by children and young people through YOUNGO consultations, working groups, LCOYs, RCOYs, and the Global Conference of Youth.",
  "note": "The 2026 statement was developed for COY21 ahead of COP31 in Antalya. The call for inputs closed on 31 July 2026.",
  "fullUrl": "https://youngoclimate.org/",
  "inputsUrl": "https://forms.gle/Example0000000015",
  "inputsDeadlineAt": "2026-07-31T23:59:00.000Z",
  "releaseUrl": "https://unfccc.int/topics/education-and-youth/youngo/coy",
  "priorities": [
    {
      "title": "Science-aligned NDCs",
      "group": "Climate ambition",
      "body": "Nationally Determined Contributions that match the 1.5°C pathway and centre justice for young people and frontline communities."
    },
    {
      "title": "Just energy transition",
      "group": "Climate ambition",
      "body": "A full, fair, and fast phase-out of fossil fuels with renewables scale-up and energy access for all."
    },
    {
      "title": "Meaningful youth inclusion",
      "group": "Participation and rights",
      "body": "Intergenerational equity and the meaningful inclusion of children and youth in climate policymaking at every level."
    },
    {
      "title": "Climate finance",
      "group": "Justice and resilience",
      "body": "Reforming climate finance so it is rooted in justice and accessible to the most vulnerable communities."
    },
    {
      "title": "Adaptation & loss and damage",
      "group": "Justice and resilience",
      "body": "Prioritising adaptation and loss-and-damage responses as moral and political imperatives."
    }
  ],
  "process": [
    {
      "step": "Collection of inputs",
      "body": "Collect submissions from young people, working groups, and regional COYs."
    },
    {
      "step": "Regional & thematic synthesis",
      "body": "Combine regional outputs and working-group policy drafts."
    },
    {
      "step": "Editing & endorsement",
      "body": "The draft was endorsed at COY21 in Antalya."
    },
    {
      "step": "Advocacy & handover",
      "body": "The statement was presented at COP31. The outcomes comparison is on the Global Youth Statement site."
    }
  ],
  "archive": []
}$gys_page_2026$::jsonb
)
ON CONFLICT (code) DO UPDATE SET
  status = 'archived',
  page = CASE
    WHEN gys_cycles.page = '{}'::jsonb THEN EXCLUDED.page
    ELSE gys_cycles.page
  END,
  updated_at = now();

INSERT INTO gys_cycles (code, title, year, status, page)
VALUES (
  'gys-2027',
  'Global Youth Statement 2027',
  2027,
  'planning',
  $gys_page_2027${
  "year": 2027,
  "edition": "COY22",
  "title": "The Global Youth Statement 2027",
  "location": "",
  "targetSession": "COP32",
  "intro": "The Global Youth Statement brings together policy priorities developed by children and young people through YOUNGO consultations, working groups, LCOYs, RCOYs, and the Global Conference of Youth.",
  "note": "The 2027 statement process is being set up. Dates, the call for inputs, and the drafting timeline will be published here by the Policy Team.",
  "fullUrl": "https://gys.youngohub.org/",
  "inputsUrl": "",
  "inputsDeadlineAt": null,
  "releaseUrl": "https://unfccc.int/topics/education-and-youth/youngo/coy",
  "priorities": [],
  "process": [
    {
      "step": "Collection of inputs",
      "body": "Collect submissions from young people, working groups, and regional COYs."
    },
    {
      "step": "Regional & thematic synthesis",
      "body": "Combine regional outputs and working-group policy drafts."
    },
    {
      "step": "Editing & endorsement",
      "body": "Edit a balanced draft and seek endorsement at the Conference of Youth."
    },
    {
      "step": "Advocacy & handover",
      "body": "Present the final statement at COP32 and use it in YOUNGO advocacy."
    }
  ],
  "archive": [
    {
      "year": 2026,
      "edition": "COY21",
      "host": "ahead of COP31, Antalya",
      "links": [
        {
          "label": "COP31 outcomes comparison",
          "url": "https://gys.youngohub.org/cop31.html"
        },
        {
          "label": "Statement (youngoclimate.org)",
          "url": "https://youngoclimate.org/"
        }
      ]
    },
    {
      "year": 2025,
      "edition": "COY20",
      "host": "ahead of COP30, Belém",
      "links": [
        {
          "label": "Statement (Drive)",
          "url": "https://drive.google.com/file/d/Example00000000000000000000000017/view"
        },
        {
          "label": "COY background",
          "url": "https://unfccc.int/topics/education-and-youth/youngo/coy"
        }
      ]
    },
    {
      "year": 2024,
      "edition": "COY19",
      "host": "ahead of COP29, Baku",
      "links": [
        {
          "label": "Statement (NADs)",
          "url": "https://cdn.prod.website-files.com/65fec76b4b8a99e1c56af7ec/67ebe12619efc40d74fdadd9_The%20Global%20Youth%20Statement%20NADs%2003102024%20_compressed.pdf"
        }
      ]
    },
    {
      "year": 2022,
      "edition": "COY17",
      "host": "ahead of COP27, Egypt",
      "links": [
        {
          "label": "Statement",
          "url": "https://coy17eg.com/globalyouthstatement/"
        }
      ]
    },
    {
      "year": 2021,
      "edition": "COY16",
      "host": "ahead of COP26, Glasgow",
      "links": [
        {
          "label": "Statement (PDF)",
          "url": "https://unfccc.int/sites/default/files/resource/YOUNGO_COY16_Global%20Youth%20Statement_October%202021.pdf"
        },
        {
          "label": "Host site",
          "url": "https://ukcoy16.org/global-youth-statement"
        }
      ]
    }
  ]
}$gys_page_2027$::jsonb
)
ON CONFLICT (code) DO UPDATE SET
  title = EXCLUDED.title,
  year = EXCLUDED.year,
  status = CASE
    WHEN gys_cycles.status = 'archived' THEN 'planning'
    ELSE gys_cycles.status
  END,
  page = CASE
    WHEN gys_cycles.page = '{}'::jsonb THEN EXCLUDED.page
    ELSE gys_cycles.page
  END,
  updated_at = now();
