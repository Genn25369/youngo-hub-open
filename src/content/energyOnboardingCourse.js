/** Self-paced adaptation of the Hub Energy introduction, not a meeting recording.
 * Public sources and verification limits: docs/design/ENERGY_WG_UX_REVIEW.md.
 */
export const ENERGY_ONBOARDING_COURSE = {
  id: 'energy-introduction-v1',
  title: 'Energy WG onboarding',
  brand: { label: 'Energy Working Group' },
  slides: [
    {
      id: 'welcome',
      layout: 'cover',
      kicker: 'YOUNGO · Energy Working Group',
      title: 'A just energy transition',
      body: [
        'Scale renewables. Phase out fossil fuels. Put young people and frontline communities at the centre.',
        'Self-paced introduction based on the Hub’s Energy WG overview.',
      ],
    },
    {
      id: 'focus',
      layout: 'cards',
      kicker: 'What brings us together',
      title: 'Energy policy, with youth at the table',
      body: [
        'The group connects youth advocacy with energy-related climate negotiations.',
      ],
      points: [
        {
          label: 'Just transition',
          text: 'Consider energy access and the needs of energy-poor and fossil-fuel-dependent communities.',
        },
        {
          label: 'Renewables and electrification',
          text: 'Work on scaling clean energy and moving away from fossil fuels.',
        },
        {
          label: 'Evidence for advocacy',
          text: 'Use cited, verifiable sources when preparing inputs and submissions.',
        },
      ],
    },
    {
      id: 'participate',
      layout: 'rows',
      kicker: 'Find your way in',
      title: 'From introduction to participation',
      body: [
        'The Hub workspace and the working group’s membership channels have separate joining steps.',
      ],
      points: [
        {
          label: 'Open the Hub workspace',
          text: 'Finish this introduction and accept the shared rules to see the member workspace.',
        },
        {
          label: 'Follow the group’s join path',
          text: 'Use the official Energy WG Linktree for its membership form and public updates. Channel links follow membership confirmation.',
        },
        {
          label: 'Find a contribution',
          text: 'Check activities and calls, then coordinate a task with the group’s Contact Points.',
        },
      ],
      links: [
        {
          label: 'Official Energy WG links',
          href: 'https://linktr.ee/youngoenergy',
        },
      ],
    },
    {
      id: 'evidence',
      layout: 'rows',
      kicker: 'Keep learning',
      title: 'Build a shared evidence base',
      points: [
        {
          label: 'Public updates',
          text: 'The WG website and social channels carry announcements and opportunities to contribute.',
        },
        {
          label: 'Beyond Energy Negotiations',
          text: 'The working group’s podcast explores energy policy and negotiations.',
        },
        {
          label: 'Open reference tools',
          text: 'Climate Watch and Climate Action Tracker can help you explore NDCs and climate targets.',
        },
      ],
      links: [
        {
          label: 'Beyond Energy Negotiations podcast',
          href: 'https://open.spotify.com/show/4C5ZhvHut0wiksmH3CNTU4',
        },
        {
          label: 'Climate Watch NDC tracker',
          href: 'https://www.climatewatchdata.org/ndc-tracker',
        },
        {
          label: 'Climate Action Tracker',
          href: 'https://climateactiontracker.org/global/cat-net-zero-target-evaluations/',
        },
      ],
    },
    {
      id: 'together',
      layout: 'cards',
      kicker: 'Before you begin',
      title: 'Work together, speak with care',
      body: ['Read the shared rules below before opening your workspace.'],
      points: [
        {
          label: 'Coordinate public statements',
          text: 'Contact Points clear statements made in YOUNGO’s name. Working notes are not an endorsed constituency position.',
        },
        {
          label: 'Respect shared spaces',
          text: 'Follow YOUNGO policies, protect private channel links, and credit collective work.',
        },
        {
          label: 'Check before you cite',
          text: 'Verify dates and sources. Briefing targets and proposals may need further review before use.',
        },
      ],
    },
  ],
}
