/**
 * Self-paced Food & Agriculture WG onboarding.
 * Source: youngoagrifood.com, archived 4 October 2026.
 * Speaker notes and personal emails stay out of the member path.
 */

import { AGRICULTURE_SITE as site } from './agricultureSite.js'

export const AGRICULTURE_ONBOARDING_COURSE = {
  id: 'fawg-2026-v1',
  title: 'Food & Agriculture WG onboarding',
  brand: {
    label: 'Food & Agriculture Working Group',
    mint: '#f6f8ec',
    forest: '#3d5c40',
    deep: '#2c4630',
    lime: '#8faf2a',
    ink: '#1c2a1e',
    muted: '#4a5c4d',
    blob: '#5a7d5e',
    rule: '#d5e3a8',
    sectionA: '#8faf2a',
    sectionB: '#5a7d5e',
    sectionC: '#3d5c40',
    sectionD: '#2c4630',
  },
  slides: [
    {
      id: 'welcome',
      layout: 'cover',
      kicker: '2026 onboarding',
      title: 'Food & Agriculture WG',
      body: [
        'Transforming food systems for climate action.',
        'Children and Youth Constituency to the UNFCCC.',
      ],
    },
    {
      id: 'why',
      layout: 'section',
      kicker: 'Why this group',
      title: 'From the soil to the summit',
      body: site.about,
    },
    {
      id: 'pillars',
      layout: 'cards',
      kicker: 'What the group stands for',
      title: 'Four lines of work',
      body: [site.vision],
      points: site.pillars,
    },
    {
      id: 'contact-points',
      layout: 'people',
      kicker: 'Who facilitates',
      title: '2026 Contact Points',
      body: [
        'Contact Points facilitate the working group, bring members in, and keep a safe space. Questions go to the working-group inbox.',
      ],
      points: site.contactPoints,
    },
    {
      id: 'join',
      layout: 'rows',
      kicker: 'How to plug in',
      title: 'Three steps from the working group site',
      body: [
        'Register as a YOUNGO member first. The onboarding form asks for constituency membership before working-group onboarding.',
      ],
      points: site.steps.map(({ label, text }) => ({ label, text })),
      links: [
        ...site.steps.map(({ label, href }) => ({ label, href })),
        {
          label: 'Academy recordings on YouTube',
          href: site.youtubeUrl,
        },
      ],
    },
    {
      id: 'academy',
      layout: 'cards',
      kicker: 'Capacity building',
      title: 'Food & Agriculture Academy 2026',
      body: [
        'Expert-led sessions on food systems and climate policy. COP31 has closed. The December session looks toward COP32.',
      ],
      points: [
        {
          label: 'Eight sessions',
          text: 'July to December 2026. November paused for COP31, which has closed. The group page lists speakers, dates, and links.',
        },
        {
          label: 'Open and certified',
          text: 'Free for anyone under 35. A certificate needs 75% attendance.',
        },
        {
          label: 'Four languages',
          text: 'Recordings are dubbed on YouTube in French, Spanish, Arabic, and Portuguese.',
        },
        {
          label: 'Still ahead',
          text: 'Pathways to COP32 on 14 December. The 7 October and 21 October sessions have already met.',
        },
      ],
    },
    {
      id: 'papers',
      layout: 'rows',
      kicker: 'Published positions',
      title: 'The public papers',
      body: [
        'Nine documents, newest first: Sharm el-Sheikh submissions, SB position papers, the Global Youth Statement, and the youth project compilation. The group page carries every file.',
      ],
      points: [
        {
          label: 'Sharm el-Sheikh Joint Work',
          text: 'Workshop submissions on holistic approaches and on means of implementation.',
        },
        {
          label: 'SB62 and SB64',
          text: 'Position papers for the Subsidiary Bodies, including the road to COP31.',
        },
        {
          label: 'Global Youth Statement',
          text: 'The 2025 constituency statement and the food and agriculture chapter.',
        },
        {
          label: 'Youth project compilation',
          text: 'Volume 1, 2025: youth-led projects from more than 20 countries.',
        },
      ],
      links: [
        {
          label: 'SB64 position paper',
          href: site.publications[1].url,
        },
        {
          label: 'Youth project compilation',
          href: site.publications[3].url,
        },
      ],
    },
    {
      id: 'field',
      layout: 'photos',
      kicker: 'On the ground',
      title: 'From negotiating rooms to the World Food Forum',
      body: [
        'The full photo set from COP, the Subsidiary Bodies, the World Food Forum, and the UN Food Systems Summit sits on this group’s Hub page.',
      ],
      photos: [
        site.gallery[0],
        site.gallery[9],
        site.gallery[4],
        site.gallery[2],
      ],
    },
    {
      id: 'take-part',
      layout: 'cards',
      kicker: 'How to be an active member',
      title: 'Read the record, then join a piece of the work',
      body: [
        'The Academy builds the skills. Members carry them into policy workshops, negotiating rooms, and the group’s publications.',
      ],
      points: [
        {
          label: 'One stream of work',
          text: 'Negotiations, a publication, or the Academy. Quality over quantity.',
        },
        {
          label: 'Shared papers',
          text: 'Credit the working group. A paper is a collective position, not a personal one.',
        },
        {
          label: 'Channels',
          text: 'The handbook explains where calls and drafts live. Leave threads you cannot follow.',
        },
      ],
    },
  ],
}
