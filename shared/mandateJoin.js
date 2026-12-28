// Public registration paths for people who already hold a YOUNGO mandate.
// Opening a link records which checklist they should see. It does not confirm
// a role, change account permissions, or publish anything.

export const MANDATE_JOIN_STORAGE_KEY = 'youngo.mandateJoin'

function roleRecord(mandate, roleText, activities) {
  return [
    {
      id: 'mandate',
      title: 'Your appointment',
      detail: mandate,
      noteLabel: 'Your appointment',
    },
    {
      id: 'role',
      title: 'Your title',
      detail: roleText,
      noteLabel: 'Your title',
    },
    {
      id: 'activities',
      title: 'Your work so far',
      detail: activities,
      noteLabel: 'Your work so far',
    },
  ]
}

const course = {
  id: 'course',
  title: 'Complete the membership course',
  detail:
    'Finish this short course first. It unlocks your profile, the form where you tell us about your role, and the rest of the Hub. You can save the note below before you start the course.',
  href: '/onboarding/course',
  hrefLabel: 'Start the membership course',
}

const profile = {
  id: 'profile',
  title: 'Update your profile',
  detail:
    'After the course, add your name, country, and photo. Write one short line about the role you hold.',
  href: '/profile',
  hrefLabel: 'Open your profile',
  afterCourse: true,
}

const role = (detail) => ({
  id: 'role',
  title: 'Tell us about your role',
  detail,
  href: '/role',
  hrefLabel: 'Open the role form',
  afterCourse: true,
})

export const MANDATE_COHORTS = [
  {
    slug: 'gct',
    label: 'GCT members',
    intro:
      'This page is for people appointed to the Global Coordination Team (GCT). Tell us which team you work on, and add a link that shows you were appointed.',
    tasks: [
      ...roleRecord(
        'Name the GCT team you work on, and paste a link that shows you were appointed. That can be the minutes, a call recording, or the appointment announcement.',
        'Your title is GCT Member. Name your team: Membership, Partnerships, Finance, Coordination Support, or Internal Management.',
        'What your team did in 2026, including at COP31, and what should continue toward COP32. You can add links.',
      ),
      course,
      {
        id: 'desk-note',
        title: 'Add a note about your team',
        detail:
          'Name your team (Membership, Partnerships, Finance, Coordination Support, or Internal Management). Paste links to the minutes, a call, or a working document your team is using. Links should start with https://.',
        noteLabel: 'Team note',
      },
      profile,
      role(
        'Tell us about your GCT role. Pick your team, then paste a link that shows you were elected or appointed (for example, the announcement). A YOUNGO admin or a GCT member will check it. After that, your role appears on the public Representation page, which lists who currently represents YOUNGO.',
      ),
    ],
  },
  {
    slug: 'contact-points',
    label: 'Contact Points',
    intro:
      'This page is for Working Group Contact Points. Tell us which group you coordinate, and add the public links that should appear on the page for that group.',
    tasks: [
      ...roleRecord(
        'Name the working group you were appointed to for 2026. Paste a link that shows you were appointed.',
        'Your title is Working Group Contact Point. If someone else shares this role with you, write their name too.',
        'What the group did in 2026, including at COP31, and what should continue toward COP32. You can add public links.',
      ),
      course,
      {
        id: 'group-note',
        title: 'Add a note about your group',
        detail:
          'Name the working group and what is missing on its Hub page. Paste links that are already public, such as a join form, Linktree, or statement. Links should start with https://. Do not include private WhatsApp invites in this note.',
        noteLabel: 'Group note',
      },
      profile,
      role(
        'Tell us about your Contact Point role for that group. Paste a link that shows you were appointed, such as the 2026 list of role holders or the selection page. A YOUNGO admin or a GCT member will check it. After that, your role appears on the public Representation page.',
      ),
    ],
  },
  {
    slug: 'comms',
    label: 'Communications',
    intro:
      'This page is for the Communications team. Tell us which channels the team uses, and which Hub page should show each link.',
    tasks: [
      ...roleRecord(
        'Say how you were asked to join Communications, and paste a link if you have one.',
        'Name the channels you are responsible for.',
        'Paste the channel links and say which Hub page should show each one.',
      ),
      course,
      {
        id: 'channel-note',
        title: 'Add a note about the channels',
        detail:
          'Paste links for the site, Instagram, mailing list, or other channel the team actually uses. Links should start with https://. In the same note, name the Hub page that should show each link.',
        noteLabel: 'Channel note',
      },
      profile,
      role(
        'Tell us about your Communications role. Choose "Operational Team Liaison", set the team name to Communications, and paste a link that shows you were appointed. A YOUNGO admin or a GCT member will check it. After that, your role appears on the public Representation page.',
      ),
    ],
  },
  {
    slug: 'policy',
    label: 'Policy Team',
    intro:
      'This page is for the Policy Team. Tell us which text, submission, or Global Youth Statement page the team is updating.',
    tasks: [
      ...roleRecord(
        'Name the policy item you work on, and paste a link to your appointment or to that text.',
        'Your title is on the Policy Team. Say which part of the work is yours.',
        'What moved in 2026, including at COP31, and what should continue toward COP32. Paste a link to the text, the submission, or the statement.',
      ),
      course,
      {
        id: 'policy-note',
        title: 'Add a note about the text',
        detail:
          'Name the policy item. Paste links to the current text, the submission, or the Global Youth Statement page. Links should start with https://. Say which Hub page should show those links.',
        noteLabel: 'Policy note',
      },
      profile,
      role(
        'Tell us about your Policy Team role. Choose "Operational Team Liaison", set the team name to Policy Team, and paste a link that shows you were appointed. A YOUNGO admin or a GCT member will check it. After that, your role appears on the public Representation page.',
      ),
    ],
  },
  {
    slug: 'coy',
    label: 'LCOY, RCOY, and COY representatives',
    intro:
      'This page is for LCOY, RCOY, and COY representatives. Tell us the public details that should appear on that conference card.',
    tasks: [
      ...roleRecord(
        'Say whether this is an LCOY, an RCOY, or COY, name the country or region, and paste a public link.',
        'Write the title you hold for that conference.',
        'Add the city, dates, website, Instagram, and the youth statement link. Do not put a personal email here.',
      ),
      course,
      {
        id: 'coy-note',
        title: 'Add a note about the conference',
        detail:
          'Say whether this is an LCOY, an RCOY, or COY, and name the country or region. Add the city, dates, and links for the website, Instagram, and youth statement. Links should start with https://. Do not put a personal email in the note. A shared role inbox is fine when it is already public.',
        noteLabel: 'Conference note',
      },
      profile,
      role(
        'Tell us about your conference role. In the title, include LCOY, RCOY, or COY, plus the country or region. Paste one of the public links that shows this. A YOUNGO admin or a GCT member will check it. After that, your role appears on the public Representation page.',
      ),
    ],
  },
]

export function cohortBySlug(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
  return MANDATE_COHORTS.find((item) => item.slug === slug) || null
}

export function mandateSlugFromPath(path) {
  const match = String(path || '').match(/^\/join\/mandate\/([a-z0-9-]+)\/?$/)
  return match ? match[1] : ''
}

export function mandateJoinPath(slug) {
  return `/join/mandate/${slug}`
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi

export function linksInNote(note) {
  const found = []
  const seen = new Set()
  for (const match of String(note || '').matchAll(URL_RE)) {
    let url = match[0].replace(/[),.;]+$/, '')
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue
      url = parsed.toString().slice(0, 500)
    } catch {
      continue
    }
    if (seen.has(url)) continue
    seen.add(url)
    found.push(url)
    if (found.length >= 12) break
  }
  return found
}

export function cleanMandateNote(value) {
  return String(value || '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 2000)
}
