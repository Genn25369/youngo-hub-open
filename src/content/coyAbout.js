/**
 * What the Conference of Youth (COY) is, and the facts about COY21.
 * Source: the official site, https://climatecoy.com (home, /about, /contact,
 * /history/coy21). Venue, final programme and attendance figures are not
 * published there, so they are deliberately not stated here.
 */

export const COY_SITE = 'https://climatecoy.com'

export const COY_ABOUT = {
  lead: 'COY is the main children and youth event before the COP. It brings young people together to plan and strategise for the climate negotiations ahead.',
  body: [
    'The Global Conference of Children and Youth on Climate Change is co-organised by YOUNGO with selected local children- and youth-led co-host organisations from the host country of the COP that year. It started in 2005 and, in 2026, reached its 21st edition. It typically takes place in the COP host city in the week before the COP begins, usually over three days.',
    'Local (LCOY) and Regional (RCOY) conferences run through the year, each producing a youth statement. Together with COY they make up the Global Youth Statement process, which is one outcome of the conference, not its whole purpose.',
  ],
  pillars: [
    {
      title: 'Capacity building',
      body: 'Sessions on climate science, advocacy, leadership and the international negotiations.',
    },
    {
      title: 'Skill-building workshops',
      body: 'Hands-on practice in public speaking, policy drafting, climate communication, project management and advocacy.',
    },
    {
      title: 'Global Youth Statement',
      body: 'Consultations, thematic discussions and working groups that shape the statement presented at the COP.',
    },
    {
      title: 'Preparation for COP',
      body: 'Insight into negotiation processes and agenda items so young delegates can engage with confidence.',
    },
    {
      title: 'Cultural exchange',
      body: 'Storytelling and cultural showcases that build solidarity across the global youth movement.',
    },
  ],
}

export const COY21 = {
  title: 'COY21: Climate on Every Coast',
  edition: '21st Global Conference of Children and Youth',
  dates: '5–7 November 2026',
  place: 'Antalya, Türkiye',
  context: 'Ahead of COP31',
  status:
    'COY21 has taken place. The official archive page on climatecoy.com is the record of the conference; venue details and the final programme are not published there yet.',
  theme:
    'COP31 moved to Türkiye’s Mediterranean coast, and COY21 took its theme from that setting: rising seas, coastal erosion and marine heat do not stop at one country’s shoreline.',
  focusAreas: ['Climate justice', 'Indigenous rights', 'Youth empowerment'],
  objectives: [
    'Build youth capacity to engage in UNFCCC negotiations and COP processes.',
    'Equip young people to design, pitch and refine climate solution projects.',
    'Build partnerships with governments, UN agencies, civil society, academia and the private sector.',
    'Foster cultural exchange among young people from diverse regions and backgrounds.',
    'Launch and amplify the Global Children and Youth Statement 2026 ahead of COP31.',
    'Ensure inclusive participation across regions, genders, cultures, abilities and socioeconomic backgrounds.',
  ],
  inclusion:
    'COY21 set out to carry forward the Children Engagement Team and the Indigenous Involvement Team that COY20 created, with a Turkish co-host committee identifying its own child and Indigenous or local communities early.',
  cohost: [
    {
      heading: 'Implementing organisations',
      groups: [
        {
          label: 'Türkiye',
          names: [
            'Youth Climate Envoys Platform of Türkiye',
            'Social Climate Association',
            'Esmiyor',
            'Young Energy Association',
            'Habitat Association',
          ],
        },
        {
          label: 'Australia',
          names: ['Climate and Health Alliance', 'ECOMIND'],
        },
      ],
    },
    {
      heading: 'Co-host coalition members',
      groups: [
        {
          label: 'Türkiye',
          names: ['Youth for Good', 'European Youth Energy Network'],
        },
        {
          label: 'Australia',
          names: [
            'Climate CATCH Lab',
            'Orygen',
            'Climate Writers',
            'Australian Youth for International Climate Engagement (AYFICE)',
            'Oceania Youth Climate Negotiation Network (OYCNN)',
          ],
        },
      ],
    },
  ],
  team: [
    { role: 'YOUNGO Focal Point', names: ['Example Person 28 (Albania)'] },
    {
      role: 'COY21 Liaisons',
      names: [
        'Example Person 8 (United Kingdom)',
        'Example Person 68 (Ghana/Germany)',
      ],
    },
    {
      role: 'Logistics & Operations',
      names: [
        'Example Person 69 (Egypt/Türkiye)',
        'Example Person 70 (Türkiye)',
      ],
    },
    {
      role: 'Finance',
      names: ['Example Person 71 (Türkiye)', 'Example Person 72 (Türkiye)'],
    },
    {
      role: 'Communications',
      names: ['Example Person 73 (Uganda)', 'Example Person 74 (Türkiye)'],
    },
    {
      role: 'Children Engagement & Safeguarding',
      names: [
        'Example Person 75 (Azerbaijan)',
        'Example Person 76 (Australia)',
      ],
    },
    {
      role: 'Indigenous Involvement',
      names: ['Example Person 77 (Pakistan)', 'Example Person 78 (Türkiye)'],
    },
    {
      role: 'Sponsorship',
      names: ['Example Person 79 (Türkiye)', 'Example Person 80 (Sudan/UAE)'],
    },
    {
      role: 'Programme',
      names: ['Dr. Example Person 13 (India)', 'Example Person 81 (Australia)'],
    },
  ],
  archiveUrl: `${COY_SITE}/history/coy21`,
}

/** Ways to take part, from climatecoy.com/about. Role inboxes only. */
export const COY_GET_INVOLVED = [
  {
    title: 'Delegates',
    who: 'Individuals aged 16–35 who want to attend, learn and advocate.',
    note: 'Applications usually open 3–4 months before the conference.',
    email: 'contact-84@example.org',
  },
  {
    title: 'Organising volunteers',
    who: 'Young people who want experience in international event management.',
    note: 'The global call for volunteers opens at the start of each COY cycle.',
    email: 'contact-1@example.org',
  },
  {
    title: 'Local co-hosts',
    who: 'Registered youth organisations with a proven track record in the host country.',
    note: 'They lead on-the-ground coordination and local mobilisation.',
    email: 'contact-1@example.org',
  },
  {
    title: 'Knowledge partners',
    who: 'Organisations that want to host a session, workshop or panel.',
    note: 'Selection does not cover travel or accommodation unless stated.',
    email: 'contact-85@example.org',
  },
  {
    title: 'Sponsors',
    who: 'Organisations and foundations investing in youth leadership.',
    note: 'Sponsorship tiers run from Silver to Platinum.',
    email: 'contact-86@example.org',
  },
]

export const COY_CONTACTS = [
  { label: 'General', email: 'contact-1@example.org' },
  { label: 'Delegates', email: 'contact-84@example.org' },
  { label: 'Programme', email: 'contact-85@example.org' },
  { label: 'Finance', email: 'contact-86@example.org' },
]
