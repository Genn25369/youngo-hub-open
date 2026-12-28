// Where feedback is about. One registry names every Hub and public-site page,
// and section headings are read from the page itself when the form opens, so a
// new Section anywhere is covered without registering it here.

// Order matters: the first pattern that matches wins.
const PAGES = [
  [/^\/$/, 'home', 'Home'],
  [/^\/policy-news(?:\/|$)/, 'policy-news', 'Policy news'],
  [/^\/calendar\/.+/, 'calendar-event', 'Calendar event'],
  [/^\/calendar(?:\/|$)/, 'calendar', 'Calendar'],
  [/^\/coys\/.+/, 'coy-detail', 'COY page'],
  [/^\/coys(?:\/|$)/, 'coys', 'COY tracker'],
  [/^\/opportunities(?:\/|$)/, 'opportunities', 'Opportunities and calls'],
  [/^\/book(?:\/|$)/, 'book-call', 'Book a call'],
  [/^\/resources\/issues(?:\/|$)/, 'resource-issues', 'Resource issues'],
  [/^\/resources(?:\/|$)/, 'resources', 'Resources'],
  [/^\/library(?:\/|$)/, 'library', 'Library'],
  [/^\/policies\/.+/, 'policy-detail', 'Policy page'],
  [/^\/policies(?:\/|$)/, 'policies', 'YOUNGO Policies & Guidelines'],
  [/^\/workspace\/.+/, 'workspace', 'Group workspace'],
  [/^\/work(?:\/|$)/, 'tasks', 'Tasks'],
  [/^\/role(?:\/|$)/, 'my-role', 'My role'],
  [/^\/meetings(?:\/|$)/, 'meetings', 'Meetings'],
  [/^\/gct\/selections(?:\/|$)/, 'selections', 'Selections'],
  [/^\/2026(?:\/|$)/, 'stocktake-2026', 'YOUNGO 2026 stocktake'],
  [/^\/council\/.+/, 'decision-detail', 'Decision page'],
  [/^\/council(?:\/|$)/, 'decisions', 'Decisions'],
  [/^\/negotiations\/.+/, 'negotiation-detail', 'Negotiation page'],
  [/^\/negotiations(?:\/|$)/, 'negotiations', 'Negotiations'],
  [/^\/submissions\/.+/, 'submission-detail', 'Submission page'],
  [/^\/submissions(?:\/|$)/, 'submissions', 'Policy and statements'],
  [/^\/gys(?:\/|$)/, 'gys', 'Global Youth Statement'],
  [/^\/groups\/teams\/?$/, 'operational-teams', 'Operational teams'],
  [/^\/groups\/[^/]+\/[^/]+/, 'task-force', 'Task force page'],
  [/^\/groups\/.+/, 'group-detail', 'Working group page'],
  [/^\/groups(?:\/|$)/, 'groups', 'Working groups'],
  [/^\/directory\/people(?:\/|$)/, 'members', 'Member directory'],
  [/^\/directory(?:\/|$)/, 'contacts', 'Contacts directory'],
  [/^\/platform(?:\/|$)/, 'bodies', 'Bodies and mandates'],
  [/^\/feedback(?:\/|$)/, 'my-feedback', 'Your feedback'],
  [/^\/profile(?:\/|$)/, 'profile', 'Profile'],
  [/^\/help(?:\/|$)/, 'help', 'Help and support'],
  [/^\/search(?:\/|$)/, 'search', 'Search'],
  [/^\/notifications(?:\/|$)/, 'notifications', 'Notifications'],
  [/^\/onboarding(?:\/|$)/, 'onboarding', 'Onboarding'],
  [/^\/mandate(?:\/|$)/, 'mandate', 'Mandate tasks'],
  [/^\/cp\/.+/, 'cp-manage', 'Contact Point workspace'],
  [/^\/cp(?:\/|$)/, 'cp-overview', 'WG Contact Point'],
  [/^\/focal(?:\/|$)/, 'focal-point', 'Global Focal Point'],
  [/^\/team\/membership(?:\/|$)/, 'membership-team', 'Membership Team'],
  [/^\/team\/gys(?:\/|$)/, 'gys-policy-team', 'GYS Policy Team'],
  [/^\/staff\/content(?:\/|$)/, 'content-studio', 'Content studio'],
  [/^\/staff\/review(?:\/|$)/, 'improvement-tickets', 'Improvement tickets'],
  [/^\/admin(?:\/|$)/, 'admin', 'Admin'],
  [/^\/ngo(?:\/|$)/, 'ngo', 'NGO platform'],
  [/^\/mail(?:\/|$)/, 'mail-drafts', 'Mail drafts'],
  [/^\/account\/agent(?:\/|$)/, 'agent-connect', 'Connect an agent'],
  [/^\/privacy(?:\/|$)/, 'privacy', 'Privacy notice'],
  [
    /^\/about\/working-groups(?:\/|$)/,
    'site-working-groups',
    'Public site: Working groups',
  ],
  [/^\/about\/resources(?:\/|$)/, 'site-resources', 'Public site: Resources'],
  [/^\/about\/gys(?:\/|$)/, 'site-gys', 'Public site: GYS'],
  [/^\/about\/coy(?:\/|$)/, 'site-coy', 'Public site: COY'],
  [
    /^\/about\/representation(?:\/|$)/,
    'site-representation',
    'Public site: Representation',
  ],
  [/^\/about\/faq(?:\/|$)/, 'site-faq', 'Public site: FAQs'],
  [
    /^\/about\/organisation(?:\/|$)/,
    'site-organisation',
    'Public site: Organisation and partners',
  ],
  [/^\/about\/contact(?:\/|$)/, 'site-contact', 'Public site: Contact'],
  [/^\/about(?:\/|$)/, 'site-home', 'Public site: Home'],
]

export const FEEDBACK_PAGES = PAGES.map(([, id, title]) => ({ id, title }))

/** The page a path belongs to. Unknown paths still get a stable id. */
export function pageForPath(path) {
  const clean = String(path || '/').split(/[?#]/)[0] || '/'
  const hit = PAGES.find(([pattern]) => pattern.test(clean))
  if (hit) return { id: hit[1], title: hit[2] }
  const first = clean.split('/').filter(Boolean)[0] || 'page'
  const id = `page-${first.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(
    0,
    60,
  )
  return { id, title: 'Hub page' }
}

/** A heading as a stable id: "Your groups" becomes "your-groups". */
export function slugifySection(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Only the path: query strings can carry tokens and never belong in a ticket. */
export function routeOnly(path) {
  const clean = String(path || '/').split(/[?#]/)[0] || '/'
  return /^\/(?!\/)[\w\-/.%]*$/.test(clean) ? clean.slice(0, 300) : '/'
}

/**
 * Section headings currently on the page, for the "Which section?" menu. Only
 * headings that opted in are listed: the shared Section component and
 * FeedbackHeading. Card titles and member names are not sections.
 */
export function collectSections(root = document) {
  const scope = root.querySelector?.('#main-content, #site-main, main') || root
  const seen = new Set()
  const sections = []
  scope
    .querySelectorAll?.('.sectionHeading, [data-feedback-section]')
    .forEach((heading) => {
      if (heading.closest('dialog')) return
      let title = heading.getAttribute('data-feedback-title')
      if (!title) {
        const clone = heading.cloneNode(true)
        clone.querySelectorAll('.sectionHeadingMeta').forEach((n) => n.remove())
        title = (clone.textContent || '').replace(/\s+/g, ' ').trim()
      }
      const id =
        heading.getAttribute('data-feedback-section') || slugifySection(title)
      if (!title || !id || seen.has(id) || title.length > 120) return
      seen.add(id)
      sections.push({ id, title })
    })
  return sections.slice(0, 40)
}
