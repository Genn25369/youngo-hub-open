// Demo content for the Council preview of the YOUNGO 2027 consultation.
// Every row seeded from here is stored with is_demo = true and removed with
// "Clear demo data" before launch. People and organizations are fictional.

const tag = (
  organization,
  region,
  wgs = [],
  roles = ['Member'],
  mapa = false,
) => ({
  organization,
  region,
  wgs,
  roles,
  mapa,
})

export const DEMO_RESPONSES = [
  {
    name: 'Demo Respondent A',
    tags: tag(
      'Demo Youth Climate Network',
      'Africa',
      ['adaptation'],
      ['Member'],
      true,
    ),
    answers: {
      b1: ['advocacy', 'inclusion', 'capacity_building', 'reforms', 'coys'],
      b2: 'A clearer path for new members to join a working group in their first month.',
      c1: ['structure_reform', 'election_guidelines', 'fp_mandate'],
      c2: 5,
      d1: { advocacy: 'keep', reforms: 'revise', pycc: 'revise' },
      f1: ['advocacy'],
    },
  },
  {
    tags: tag(
      'Demo Students for Climate',
      'Asia-Pacific',
      ['oceans'],
      ['Member'],
      true,
    ),
    answers: {
      b1: ['inclusion', 'advocacy', 'community', 'operations', 'reforms'],
      c1: ['structure_reform', 'coy_guidelines'],
      c2: 4,
      d1: { inclusion: 'keep', community: 'revise' },
      e2: 'Daily morning briefings in more than one language.',
    },
  },
  {
    name: 'Demo Respondent C',
    tags: tag(
      'Demo Green Campus Alliance',
      'Latin America and the Caribbean',
      ['just-transition'],
      ['WG contact point'],
    ),
    answers: {
      b1: [
        'reforms',
        'advocacy',
        'sb66_cop32',
        'capacity_building',
        'operations',
      ],
      c1: ['structure_reform', 'council_mandate', 'partnership_guidelines'],
      c2: 5,
      d1: { reforms: 'keep', operations: 'revise' },
      e1: {
        area: 'Just Transition WG',
        plan: 'Two policy briefs before SB66 and a training on just transition submissions.',
        needs: 'Interpretation for two calls and a Hub page.',
        owner: 'WG contact points',
        quarter: 'Q2',
      },
      f1: ['capacity_building', 'reforms'],
    },
  },
  {
    tags: tag(
      'Independent / no organization',
      'Western Europe and Others',
      [],
      ['Member'],
    ),
    answers: {
      b1: ['community', 'inclusion', 'coys', 'advocacy', 'capacity_building'],
      c1: ['safeguarding_policy', 'core_values'],
      c2: 3,
      d1: { community: 'keep' },
    },
  },
  {
    minor: true,
    tags: tag(
      'Demo School Climate Club',
      'Eastern Europe',
      ['child-rights'],
      ['Member'],
    ),
    answers: {
      b1: ['inclusion', 'community', 'advocacy', 'coys', 'pycc'],
      c1: ['safeguarding_policy'],
      d1: { inclusion: 'keep' },
    },
  },
  {
    name: 'Demo Respondent F',
    tags: tag(
      'Demo Climate Action Youth',
      'Africa',
      ['energy'],
      ['Focal point'],
      true,
    ),
    answers: {
      b1: ['operations', 'reforms', 'secretariat', 'advocacy', 'sb66_cop32'],
      c1: ['fp_mandate', 'structure_reform', 'reforms_process'],
      c2: 4,
      e1: {
        area: 'Focal points',
        plan: 'Monthly constituency calls and a handover pack before COP32.',
        needs: 'Council sign-off on the FP mandate.',
        owner: 'Focal points',
        quarter: 'All year',
      },
    },
  },
]

export const DEMO_PROPOSALS = [
  {
    goalArea: 'inclusion',
    title: 'Interpretation on every constituency call',
    body: 'Offer French, Spanish and Arabic interpretation on all constituency-wide calls in 2027, with a volunteer rota and one paid interpreter for the largest calls.',
    ask: 'Budget line in the 2027 fundraising strategy.',
    name: 'Demo Respondent A',
    tags: tag(
      'Demo Youth Climate Network',
      'Africa',
      ['adaptation'],
      ['Member'],
      true,
    ),
    upvotes: 14,
    comments: [
      {
        body: 'Portuguese would help Lusophone members too.',
        tags: tag(
          'Demo Green Campus Alliance',
          'Latin America and the Caribbean',
        ),
      },
    ],
  },
  {
    goalArea: 'reforms',
    title: 'Finish the Structure Reform before SB66',
    body: 'Agree the YOUNGO Structure Reform text by April 2027 so the new structure is in place for SB66 and COP32 preparations.',
    tags: tag(
      'Demo Green Campus Alliance',
      'Latin America and the Caribbean',
      ['just-transition'],
      ['WG contact point'],
    ),
    upvotes: 11,
  },
  {
    goalArea: 'community',
    title: 'A buddy for every new member',
    body: 'Pair each new member with an experienced member for their first three months, organised through the Hub onboarding flow.',
    tags: tag('Independent / no organization', 'Western Europe and Others'),
    upvotes: 8,
  },
  {
    goalArea: 'sb66_cop32',
    title: 'Shared daily briefing room at SB66',
    body: 'One shared daily briefing for all working groups at SB66, with notes posted to the Hub the same day for people following remotely.',
    fromCall: true,
    tags: tag(
      'Demo Climate Action Youth',
      'Africa',
      ['energy'],
      ['Focal point'],
      true,
    ),
    upvotes: 5,
  },
  {
    goalArea: 'inclusion',
    title: 'Child-friendly summaries of key decisions',
    body: 'Publish a short child-friendly summary of each Council decision so younger members can follow and take part.',
    minor: true,
    status: 'pending',
    tags: tag('Demo School Climate Club', 'Eastern Europe', ['child-rights']),
    upvotes: 0,
  },
]

export const DEMO_CALL_POINTS = [
  {
    goalArea: 'reforms',
    pointType: 'priority',
    text: 'Several speakers asked for the election guidelines to be finished before the next election cycle.',
    tags: tag('Demo Students for Climate', 'Asia-Pacific', ['oceans'], []),
  },
  {
    goalArea: 'capacity_building',
    pointType: 'proposal',
    text: 'Run the submission-writing training twice, in two time zones.',
    name: 'Demo Speaker B',
    tags: tag('Demo Youth Climate Network', 'Africa', ['adaptation'], [], true),
  },
  {
    goalArea: 'operations',
    pointType: 'concern',
    text: 'Too many tools: members do not know whether to check WhatsApp, email or the Hub.',
    tags: tag(
      'Independent / no organization',
      'Western Europe and Others',
      [],
      [],
    ),
  },
  {
    goalArea: 'pycc',
    pointType: 'question',
    text: 'What is the relationship between PYCC and YOUNGO working groups in 2027?',
    tags: tag(
      'Demo Green Campus Alliance',
      'Latin America and the Caribbean',
      [],
      [],
    ),
  },
]
