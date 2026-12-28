import {
  ADAPTATION_TRACKS,
  ADAPTATION_SOURCES,
  ADAPTATION_CAVEAT,
} from './adaptationGuide.js'

export const ADAPTATION_ONBOARDING_COURSE = {
  id: 'adaptation-introduction-v1',
  title: 'Adaptation WG self-paced introduction',
  brand: { label: 'Adaptation Working Group' },
  slides: [
    {
      id: 'welcome',
      layout: 'cover',
      kicker: 'YOUNGO · Adaptation Working Group',
      title: 'Resilience across generations',
      body: [
        'Connect adaptation policy with the lives and priorities of young people.',
        'A self-paced learning guide based on public sources, not a meeting recording.',
      ],
    },
    ...ADAPTATION_TRACKS.map((track) => ({
      id: track.id,
      layout: 'rows',
      kicker: track.question,
      title: track.title,
      body: [track.summary],
      points: [
        { label: 'Understand the track', text: track.detail },
        { label: 'Find a starting point', text: track.task },
      ],
      links: [ADAPTATION_SOURCES[track.id]],
    })),
    {
      id: 'youth',
      layout: 'rows',
      kicker: 'Read · Reflect · Discuss',
      title: 'Put inclusion into practice',
      points: [
        {
          label: 'Read the SB64 brief',
          text: 'UNICEF, UNFPA, Save the Children, Young Lives and YOUNGO explore child-responsive and youth-inclusive adaptation in their 29 May 2026 brief.',
        },
        {
          label: 'Bring a question',
          text: 'Which voices are missing from the evidence you use? Identify a gap and discuss it with the group.',
        },
        { label: 'Check before sharing', text: ADAPTATION_CAVEAT },
      ],
      links: [ADAPTATION_SOURCES.brief],
    },
    {
      id: 'participate',
      layout: 'cards',
      kicker: 'Your next step',
      title: 'Learn together. Contribute with care.',
      body: [
        'Read and accept the shared rules below to open the Hub workspace.',
      ],
      points: [
        {
          label: 'Connect with the group',
          text: 'Use the member workspace for authorized resources and connected Contact Point profiles. Confirm current membership steps and calls with the group.',
        },
        {
          label: 'Choose a contribution',
          text: 'Check live activities, then agree a research, explanation, or negotiation-support task with the Contact Points.',
        },
        {
          label: 'Protect collective trust',
          text: 'Keep private channels private, cite your sources, and obtain Contact Point clearance before speaking in YOUNGO’s name.',
        },
      ],
    },
  ],
}
