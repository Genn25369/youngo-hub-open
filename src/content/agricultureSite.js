/**
 * Public record of the YOUNGO Food & Agriculture site (youngoagrifood.com),
 * archived 4 October 2026. Photographs and covers are served from
 * public/wg/agriculture. Papers stay on the working group's Google Drive.
 * Personal emails stay out of this file.
 */

const IMG = '/wg/agriculture'

function drive(id) {
  return `https://drive.google.com/file/d/${id}/view`
}

export const AGRICULTURE_SITE = {
  sourceUrl: 'https://youngoagrifood.com/',
  archivedOn: '2026-10-04',
  youtubeUrl: 'https://www.youtube.com/@YOUNGOAgriFood',
  mapUrl:
    'https://www.google.com/maps/d/viewer?mid=1phrpDWYSU6BxiWfksMmaXjtn_TcRnxE&usp=sharing',
  mapNote:
    'Youth-led and youth-focused initiatives compiled for the Sharm el-Sheikh Joint Work online portal. YOUNGO’s submission is UNFCCC document 655286.',
  joinFormUrl:
    'https://docs.google.com/forms/d/e/Example0000000000000000000000000000000000000000000000011/viewform',
  handbookUrl:
    'https://docs.google.com/document/d/Example0000000000000000000000000000000000012/edit?usp=sharing',
  logo: `${IMG}/academy-logo-icon.png`,
  stats: [
    { value: '44%', label: 'Of working youth rely on agrifood systems' },
    { value: '1.3B', label: 'Young people in agrifood systems worldwide' },
    { value: '150M+', label: 'Children under 5 affected by stunting' },
  ],
  statsSource:
    'FAO, The State of Food Security and Nutrition in the World 2025; FAO Status of Youth in Agrifood Systems 2025.',
  about: [
    'As the Food & Agriculture Working Group of YOUNGO, the official Children and Youth Constituency of the UNFCCC, the group works for meaningful youth participation in climate negotiations and for sustainable, climate-resilient food systems that prioritise food and nutrition security, environmental justice, and the leadership of young farmers, women, and Indigenous youth.',
    'The work is guided by the Global Youth Statement and by young people leading change through local action.',
  ],
  vision:
    'From the soil to the summit. Young people leading the transformation towards equitable and sustainable food systems that can withstand climate challenges.',
  pillars: [
    {
      label: 'Agroecology',
      text: 'Championing youth-led initiatives, local solutions, and Indigenous knowledge.',
    },
    {
      label: 'Community',
      text: 'Standing with young farmers, women, and Indigenous youth.',
    },
    {
      label: 'Climate action',
      text: 'Bringing youth voices into UNFCCC negotiations.',
    },
    {
      label: 'Food and nutrition security',
      text: 'Championing nutrition security for children and youth.',
    },
  ],
  contactPoints: [
    { label: 'Example Person 36', text: '2026 Contact Point.' },
    { label: 'Example Person 37', text: '2026 Contact Point.' },
    { label: 'Example Person 38', text: '2026 Contact Point.' },
  ],
  steps: [
    {
      label: 'Onboarding form',
      text: 'Join the working group and get plugged into its channels. Constituency membership comes first.',
      href: 'https://docs.google.com/forms/d/e/Example0000000000000000000000000000000000000000000000011/viewform',
    },
    {
      label: 'Members handbook',
      text: 'Structure, channels, and how to contribute.',
      href: 'https://docs.google.com/document/d/Example0000000000000000000000000000000000012/edit?usp=sharing',
    },
    {
      label: 'Food & Agriculture Academy',
      text: 'Eight virtual sessions from July to December 2026. November paused for COP31, which has closed. Pathways to COP32 is on 14 December.',
      href: 'https://youngoagrifood.com/academy.html',
    },
  ],
  academy: {
    title: 'Food & Agriculture Academy 2026',
    summary:
      'Eight virtual sessions, expert speakers, and policy jams, from July to December 2026. Free for anyone under 35. A certificate needs 75% attendance. Recordings are dubbed on YouTube in French, Spanish, Arabic, and Portuguese.',
    offers: [
      'Virtual learning sessions with expert speakers',
      'Policy jams where members help shape the agenda',
      'A certificate for completing 75% of the programme',
      'Multilingual dubbing on YouTube in French, Spanish, Arabic, and Portuguese',
    ],
  },
  sessions: [
    {
      id: 'welcome',
      title: 'Welcome Session: Academy on Climate Action in Food Systems',
      speakers:
        'Example Person 53, FAO Office of Climate Change, Biodiversity and Environment (OCB)',
      when: 'Tue, 14 July 2026 · 4 PM UTC',
      poster: `${IMG}/images/poster/welcome-session-poster.jpg`,
      posterAlt:
        'Welcome Session poster: Food and Agriculture Academy Welcome Session, 14th July 4:00 PM UTC, online',
      recordingUrl: 'https://youtu.be/qQOLMdYY0kA',
    },
    {
      id: 'media-literacy',
      title:
        'Media Literacy: Leveraging Advocacy Through the Media in the Lead-up to COP31',
      speakers: 'Example Person 54, Senior Contributor, Forbes',
      when: 'Thu, 16 July 2026 · 3 PM UTC',
      poster: `${IMG}/images/poster/session-1-poster.jpg`,
      posterAlt:
        'Session 1 poster: Media Literacy, How to Leverage Advocacy Through the Media in the Lead-up to COP31, with Example Person 54',
      recordingUrl: 'https://youtu.be/49vHhSRzR0s',
    },
    {
      id: 'food-systems',
      title:
        'Food Systems: From Hunger and Crisis to Prosperity and Resilience',
      speakers: 'Example Person 55, World Resources Institute (WRI)',
      when: 'Mon, 27 July 2026 · 2 PM UTC',
      poster: `${IMG}/images/poster/session-2-poster.jpg`,
      posterAlt:
        'Session 2 poster: Food Systems, From Hunger and Crisis to Prosperity and Resilience, 27th July 2 PM UTC, online, with speaker Example Person 55, World Resources Institute',
      recordingUrl: 'https://youtu.be/OXPrxOlN_B4',
    },
    {
      id: 'playing-offense',
      title: 'Playing Offense: Food Systems in the Multilateral Space',
      speakers:
        'Example Person 56, Founder & CEO, Greenworks Inc.; Co-Founder, Nihkhah; Champions 12.3',
      when: 'Thu, 27 Aug 2026 · 7 PM UTC · 75 min',
      poster: `${IMG}/images/poster/session-3-poster.jpg`,
      posterAlt:
        'Session 3 poster: Playing Offense, Food Systems in the Multilateral Space, 27th August 7 PM UTC, online, with speaker Example Person 56, Greenworks Inc.',
      recordingUrl: 'https://youtu.be/V8kLj9C9yYE',
    },
    {
      id: 'cop31-priorities',
      title:
        'Understanding COP31 Presidency Priorities on Agriculture and Food Security',
      speakers:
        'Dr. Umay G. Özkan, Türkiye Ministry of Agriculture and Forestry; Example Person 57, Australian Department of Agriculture, Fisheries and Forestry; Example Person 58, Presidency Youth Climate Champion, COP31',
      when: 'Tue, 8 Sept 2026 · 7 AM UTC · 90 min',
      poster: `${IMG}/images/poster/session-4-poster.jpg`,
      posterAlt:
        'Session 4 poster: Understanding COP31 Presidency Priorities on Agriculture and Food Security, 8th September 7 AM UTC, online, with speakers Dr. Umay G. Özkan, Example Person 57, and Example Person 58',
      recordingUrl: 'https://youtu.be/cNHgD1AvX0c',
    },
    {
      id: 'means-of-implementation',
      title: 'Means of Implementation in Agrifood Systems Through a Youth Lens',
      speakers:
        'Dr. Leigh Ann Winowiecki, Landscape Alliance; Example Person 59, Global Landscapes Forum',
      when: 'Tue, 22 Sept 2026 · 3 PM UTC',
      poster: `${IMG}/images/poster/session-5-poster.jpg`,
      posterAlt:
        'Session 5 poster: Means of Implementation in Agrifood Systems Through a Youth Lens, 22nd September 3 PM UTC, online, with speakers Dr. Leigh Ann Winowiecki and Example Person 59',
      recordingUrl: 'https://youtu.be/i_8dBVIGf9Y',
    },
    {
      id: 'ag-negotiations',
      title:
        'Future of the Agricultural Negotiations in the UNFCCC: Challenges and Opportunities',
      speakers:
        'Example Person 60, World Wide Fund for Nature (WWF); Example Person 61, Alliance of Biodiversity International and CIAT',
      when: 'Wed, 7 Oct 2026 · 10 AM UTC',
      poster: `${IMG}/images/poster/session-6-poster.jpg`,
      posterAlt:
        'Session 6 poster: Future of the Agricultural Negotiations in the UNFCCC, 7th October 10 AM UTC, online, with speakers Example Person 60 and Example Person 61',
      registerUrl:
        'https://us06web.zoom.us/meeting/register/Example000000000000006',
    },
    {
      id: 'voices-from-the-field',
      title: 'Voices from the Field: Connecting Youth and Farmers',
      speakers:
        'Example Person 62, Asian Farmers’ Association for Sustainable Rural Development (AFA)',
      when: 'Wed, 21 Oct 2026 · 12:30 PM UTC · 90 min',
      poster: `${IMG}/images/poster/session-7-poster.jpg`,
      posterAlt:
        'Session 7 poster: Voices from the Field, Connecting Youth and Farmers, 21st October 12:30 PM UTC, online, with speaker Example Person 62, Asian Farmers’ Association for Sustainable Rural Development',
      registerUrl:
        'https://us06web.zoom.us/meeting/register/Example000000000000007',
    },
    {
      id: 'pathways-cop32',
      title: 'Pathways to COP32: Africa and Food Systems in Focus',
      speakers:
        'Example Person 63, NextGen Agri Voices; Example Person 64, Global Shapers Addis Ababa; Example Person 65, Enfluencers; Example Person 66, Act4Food',
      when: 'Mon, 14 Dec 2026 · 3 PM UTC',
      poster: `${IMG}/images/poster/session-8-poster.jpg`,
      posterAlt:
        'Session 8 poster: Pathways to COP32, Africa and Food Systems in Focus, 14th December 3 PM UTC, online, with speakers Example Person 63, Example Person 64, Example Person 65, and Example Person 66',
      registerUrl:
        'https://us06web.zoom.us/meeting/register/Example000000000000008',
    },
  ],
  publications: [
    {
      slug: 'submission-workshop-2',
      label: 'Submission to SSJW Workshop 2',
      description:
        'Accessing means of implementation for climate action in agriculture and food security. 2026.',
      url: drive('Example00000000000000000000000013'),
      cover: `${IMG}/images/publications/submission-workshop-2-cover.jpg`,
      coverAlt: 'Cover of the Submission to SSJW Workshop 2',
    },
    {
      slug: 'sb64-position-paper',
      label: 'Position Paper on Food & Agriculture: SB64',
      description:
        'YOUNGO’s demands for SB64 on the road to COP31, across the Sharm el-Sheikh Joint Work, the Global Goal on Adaptation, climate finance, NDCs, and a Just Transition. 2026.',
      url: drive('Example00000000000000000000000014'),
      cover: `${IMG}/images/publications/sb64-position-paper-cover.jpg`,
      coverAlt: 'Cover of the Position Paper on Food & Agriculture: SB64',
    },
    {
      slug: 'food-systems-call-to-action',
      label: 'Food Systems Call to Action',
      description:
        'A statement of action demanding co-design, co-funding, and co-accountability. Youth are not mere spectators in food systems transformation.',
      url: drive('Example00000000000000000000000015'),
      cover: `${IMG}/images/publications/food-systems-call-to-action-cover.jpg`,
      coverAlt: 'Cover of the Food Systems Call to Action Statement',
    },
    {
      slug: 'youth-project-compilation',
      label:
        'Youth Project Compilation on Food, Agriculture & Climate Action, Vol. 1',
      description:
        'Youth-led projects from more than 20 countries across 6 continents. 106 pages. 2025. Submitted toward the Sharm el-Sheikh online portal.',
      url: drive('Example00000000000000000000000016'),
      cover: `${IMG}/images/publications/youth-project-compilation-cover.jpg`,
      coverAlt:
        'Cover of the YOUNGO Youth Project Compilation on Food, Agriculture and Climate Action, Vol. 1',
    },
    {
      slug: 'youngo-gys-2025',
      label: 'YOUNGO Global Youth Statement 2025',
      description:
        'YOUNGO’s Global Youth Statement for 2025, across every working group.',
      url: drive('Example00000000000000000000000017'),
      cover: `${IMG}/images/publications/youngo-gys-2025-cover.jpg`,
      coverAlt: 'Cover of the YOUNGO Global Youth Statement 2025',
    },
    {
      slug: 'global-youth-statement-food-agriculture',
      label: 'Global Youth Statement 2025: Food & Agriculture',
      description:
        'The working group’s thematic demands for COP30, spanning the Sharm el-Sheikh Joint Work on Agriculture, the Global Goal on Adaptation, climate finance, and a Just Transition.',
      url: drive('Example00000000000000000000000018'),
      cover: `${IMG}/images/publications/global-youth-statement-cover.jpg`,
      coverAlt: 'Cover of the Global Youth Statement 2025: Food & Agriculture',
    },
    {
      slug: 'sb62-position-paper',
      label: 'Position Paper on Food & Agriculture: SB62',
      description:
        'Demands for SB62, including the Ocean and Climate Change Dialogue. June 2025.',
      url: drive('Example00000000000000000000000019'),
      cover: `${IMG}/images/publications/sb62-position-paper-cover.jpg`,
      coverAlt: 'Cover of the Position Paper on Food & Agriculture: SB62',
    },
    {
      slug: 'cop30-just-transition-letter',
      label: 'Cross-constituency letter to the COP30 Presidency',
      description:
        'A joint letter of 27 May 2025 urging the COP30 Presidency to keep agriculture and food systems central to a Just Transition. Co-signed by YOUNGO, the Women and Gender constituency, and Environmental NGOs.',
      url: drive('Example00000000000000000000000020'),
      cover: `${IMG}/images/publications/cop30-just-transition-letter-cover.jpg`,
      coverAlt:
        'Cover of the Cross Constituency Letter to the COP30 Presidency',
    },
    {
      slug: 'submission-workshop-1',
      label: 'Submission to SSJW Workshop 1',
      description:
        'Systemic and holistic approaches to climate action on agriculture and food security. Early 2025. Supported by IAAS, YPARD, World Animal Protection, Compassion in World Farming, Brighter Green, and ProVeg.',
      url: drive('Example00000000000000000000000021'),
      cover: `${IMG}/images/publications/submission-workshop-1-cover.jpg`,
      coverAlt: 'Cover of the Submission to SSJW Workshop 1',
    },
  ],
  gallery: [
    {
      src: `${IMG}/images/group/group-geneva-lobby.jpg`,
      alt: 'YOUNGO Food & Agriculture youth delegates gathered at the Geneva UN conference centre',
    },
    {
      src: `${IMG}/images/group/group-bonn-tree.jpg`,
      alt: 'YOUNGO Food & Agriculture members at the Bonn Climate Change Conference',
    },
    {
      src: `${IMG}/images/group/cop30-group.jpg`,
      alt: 'YOUNGO Food & Agriculture delegation at COP30',
    },
    {
      src: `${IMG}/images/group/cop29-group.jpg`,
      alt: 'YOUNGO Food & Agriculture delegation at COP29',
    },
    {
      src: `${IMG}/images/group/sb64-cross-constituency-group.jpg`,
      alt: 'YOUNGO alongside the ENGO, IPO, and Women and Gender constituencies at SB64 Bonn',
    },
    {
      src: `${IMG}/images/group/sb64-large-group.jpg`,
      alt: 'YOUNGO Food & Agriculture full delegation at SB64 Bonn',
    },
    {
      src: `${IMG}/images/group/sb64-perth-declaration-group.jpg`,
      alt: 'YOUNGO Food & Agriculture group at the Perth Declaration event, SB64',
    },
    {
      src: `${IMG}/images/group/unfss-delegation.jpg`,
      alt: 'YOUNGO Food & Agriculture delegation at the UN Food Systems Summit',
    },
    {
      src: `${IMG}/images/group/wff-group.jpg`,
      alt: 'YOUNGO Food & Agriculture delegation at the World Food Forum',
    },
    {
      src: `${IMG}/images/actions/sb62-intervention-1-wide.jpg`,
      alt: 'A YOUNGO Food & Agriculture delegate taking the floor at an SB62 negotiating session',
    },
    {
      src: `${IMG}/images/actions/sb62-intervention.jpg`,
      alt: 'YOUNGO Food & Agriculture intervention at SB62',
    },
    {
      src: `${IMG}/images/actions/sb62-protest.jpg`,
      alt: 'YOUNGO Food & Agriculture members at an SB62 advocacy action',
    },
    {
      src: `${IMG}/images/actions/sb64-intervention.jpg`,
      alt: 'YOUNGO Food & Agriculture intervention at SB64',
    },
    {
      src: `${IMG}/images/actions/sb64-presentation.jpg`,
      alt: 'YOUNGO Food & Agriculture presentation at SB64',
    },
    {
      src: `${IMG}/images/actions/sb64-pycc-intervention.jpg`,
      alt: 'YOUNGO Food & Agriculture intervention alongside the Presidency Youth Climate Champion at SB64',
    },
    {
      src: `${IMG}/images/actions/sb64-side-event.jpg`,
      alt: 'YOUNGO Food & Agriculture side event at SB64',
    },
    {
      src: `${IMG}/images/actions/hlpf-intervention.jpg`,
      alt: 'YOUNGO Food & Agriculture intervention at the High-Level Political Forum',
    },
    {
      src: `${IMG}/images/actions/cop30-roundtable-1.jpg`,
      alt: 'YOUNGO Food & Agriculture members at a COP30 roundtable',
    },
    {
      src: `${IMG}/images/actions/cop30-roundtable-2.jpg`,
      alt: 'YOUNGO Food & Agriculture members at a COP30 roundtable',
    },
    {
      src: `${IMG}/images/actions/cop30-roundtable-3.jpg`,
      alt: 'YOUNGO Food & Agriculture members at a COP30 roundtable',
    },
    {
      src: `${IMG}/images/actions/cop30-roundtable-3-wide.jpg`,
      alt: 'YOUNGO Food & Agriculture members co-developing policy asks at a COP30 roundtable',
    },
    {
      src: `${IMG}/images/actions/cop30-roundtable-preparation.jpg`,
      alt: 'YOUNGO Food & Agriculture members preparing for a COP30 roundtable',
    },
    {
      src: `${IMG}/images/actions/wff-event-1.jpg`,
      alt: 'YOUNGO Food & Agriculture members at the World Food Forum',
    },
    {
      src: `${IMG}/images/actions/wff-event-2.jpg`,
      alt: 'YOUNGO Food & Agriculture members at the World Food Forum',
    },
    {
      src: `${IMG}/images/actions/wff-event-3.jpg`,
      alt: 'YOUNGO Food & Agriculture members at the World Food Forum',
    },
    {
      src: `${IMG}/images/actions/wff-high-level-event.jpg`,
      alt: 'YOUNGO Food & Agriculture members at a World Food Forum high-level event',
    },
  ],
}
