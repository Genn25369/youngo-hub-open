import { BASELINE_FAQS } from './publicPageDefaults.js'

export const PUBLIC_PAGE_KEYS = Object.freeze(['faq', 'contact'])
export const PUBLIC_PAGE_DEFAULTS = {
  faq: {
    slug: 'faq',
    title: 'Frequently asked questions',
    intro:
      'Everything newcomers usually want to know about YOUNGO — how it works, who can join, and how it fits into the UN climate process.',
    sections: BASELINE_FAQS.map(({ q, a }, index) => ({
      id: `faq-${index}`,
      title: q,
      body: a,
    })),
    sourceCredits: ['Existing YOUNGO Hub public FAQ editorial baseline'],
    baseRevisionId: null,
  },
  contact: {
    slug: 'contact',
    title: 'Contact',
    intro:
      'YOUNGO is volunteer-run, so the fastest answer usually comes from the right channel. Pick the route that matches your question below.',
    sections: [
      {
        id: 'membership',
        title: 'Joining YOUNGO & membership',
        body: 'Registration, the membership course, verification, and organisation seats are all handled in the Hub.',
        linkLabel: 'Join or sign in',
        linkUrl: '/',
      },
      {
        id: 'groups',
        title: 'Working groups & policy work',
        body: 'Each working group is coordinated by its own contact points. Join the Hub, open a group, and its contacts and channels are listed there.',
        linkLabel: 'Explore working groups',
        linkUrl: '/about/working-groups',
      },
      {
        id: 'official',
        title: 'Focal Points & official matters',
        body: 'The two Global Focal Points are the constituency’s contact for the UNFCCC Secretariat and official partners. Current Focal Points are listed on the official UNFCCC YOUNGO page.',
        linkLabel: 'YOUNGO on UNFCCC',
        linkUrl:
          'https://unfccc.int/topics/action-for-climate-empowerment-children-and-youth/youth/youngo',
      },
      {
        id: 'support',
        title: 'Something wrong with the Hub',
        body: 'Members can report bugs and blockers straight from any page in the Hub — reports carry the page and context so the team can reproduce them.',
        linkLabel: 'Help & support',
        linkUrl: '/help',
      },
    ],
    sourceCredits: ['Existing YOUNGO Hub public contact editorial baseline'],
    baseRevisionId: null,
  },
}

const text = (value, min, max) =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max
const object = (value) =>
  value && typeof value === 'object' && !Array.isArray(value)
const only = (value, keys) =>
  object(value) && Object.keys(value).every((key) => keys.includes(key))
function safeLink(value) {
  if (/^\/(?:[a-z0-9/-]*)$/.test(value) && !value.startsWith('//')) return true
  try {
    const url = new URL(value)
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

export function validatePublicPage(input) {
  const errors = {}
  if (
    !only(input, [
      'slug',
      'title',
      'intro',
      'sections',
      'sourceCredits',
      'baseRevisionId',
      'basePublicationStatus',
    ])
  )
    errors.payload = 'Only public page content fields are allowed.'
  const value = object(input) ? input : {}
  if (!PUBLIC_PAGE_KEYS.includes(value.slug))
    errors.slug = 'Choose FAQ or Contact.'
  if (!text(value.title, 3, 160))
    errors.title = 'Enter a title between 3 and 160 characters.'
  if (!text(value.intro, 10, 1000))
    errors.intro = 'Enter an introduction between 10 and 1,000 characters.'
  if (
    !Array.isArray(value.sections) ||
    value.sections.length < 1 ||
    value.sections.length > 30 ||
    value.sections.some(
      (section) =>
        !only(section, ['id', 'title', 'body', 'linkLabel', 'linkUrl']) ||
        !text(section.id, 1, 80) ||
        !/^[a-z0-9-]+$/.test(section.id) ||
        !text(section.title, 3, 160) ||
        !text(section.body, 10, 4000) ||
        (section.linkUrl != null &&
          (!safeLink(section.linkUrl) || !text(section.linkLabel, 1, 80))) ||
        (section.linkLabel != null && !section.linkUrl),
    ) ||
    new Set(value.sections?.map((section) => section?.id)).size !==
      value.sections?.length
  )
    errors.sections =
      'Add 1–30 distinct public sections with valid text and links.'
  if (
    !Array.isArray(value.sourceCredits) ||
    value.sourceCredits.length < 1 ||
    value.sourceCredits.length > 20 ||
    value.sourceCredits.some((credit) => !text(credit, 3, 240))
  )
    errors.sourceCredits = 'Retain 1–20 source credits.'
  if (
    value.baseRevisionId != null &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value.baseRevisionId,
    )
  )
    errors.baseRevisionId = 'The source revision must be a UUID or null.'
  const basePublicationStatus =
    value.basePublicationStatus ??
    (value.baseRevisionId ? 'published' : 'baseline')
  if (
    !['baseline', 'published', 'unpublished'].includes(basePublicationStatus) ||
    (basePublicationStatus === 'baseline') !== (value.baseRevisionId == null)
  )
    errors.baseRevisionId =
      'The source revision and publication state must match.'
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: Object.keys(errors).length
      ? null
      : {
          ...value,
          baseRevisionId: value.baseRevisionId ?? null,
          basePublicationStatus,
        },
  }
}

export function publicPageDocument(payload) {
  const result = validatePublicPage(payload)
  if (!result.ok) throw new Error('Invalid public page document.')
  const { slug, title, intro, sections, sourceCredits } = result.value
  return { slug, title, intro, sections, sourceCredits }
}
