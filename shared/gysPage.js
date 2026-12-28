// Public Global Youth Statement page: cycle copy, process, archive, and updates.
// Policy Team members publish this directly. Signup links never grant that role.

export const GYS_SITE_HOSTS = ['gys.youngohub.org', 'www.gys.youngohub.org']
export const GYS_SITE_ORIGIN = 'https://gys.youngohub.org'
export const COP31_OUTCOMES_PATH = '/cop31.html'

const text = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

const multiline = (value, max) =>
  String(value ?? '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)

export function httpUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    return url.toString().slice(0, 500)
  } catch {
    return null
  }
}

function optionalIso(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (!/^\d{4}-\d{2}-\d{2}T/.test(raw) || !Number.isFinite(Date.parse(raw)))
    return undefined
  return new Date(raw).toISOString()
}

export const GYS_2026_PAGE = {
  year: 2026,
  edition: 'COY21',
  title: 'The Global Youth Statement 2026',
  location: 'Antalya, Türkiye',
  targetSession: 'COP31',
  intro:
    'The Global Youth Statement brings together policy priorities developed by children and young people through YOUNGO consultations, working groups, LCOYs, RCOYs, and the Global Conference of Youth.',
  note: 'The 2026 statement was developed for COY21 ahead of COP31 in Antalya. The call for inputs closed on 31 July 2026.',
  fullUrl: 'https://youngoclimate.org/',
  inputsUrl: 'https://forms.gle/Example0000000015',
  inputsDeadlineAt: '2026-07-31T23:59:00.000Z',
  releaseUrl: 'https://unfccc.int/topics/education-and-youth/youngo/coy',
  priorities: [
    {
      title: 'Science-aligned NDCs',
      group: 'Climate ambition',
      body: 'Nationally Determined Contributions that match the 1.5°C pathway and centre justice for young people and frontline communities.',
    },
    {
      title: 'Just energy transition',
      group: 'Climate ambition',
      body: 'A full, fair, and fast phase-out of fossil fuels with renewables scale-up and energy access for all.',
    },
    {
      title: 'Meaningful youth inclusion',
      group: 'Participation and rights',
      body: 'Intergenerational equity and the meaningful inclusion of children and youth in climate policymaking at every level.',
    },
    {
      title: 'Climate finance',
      group: 'Justice and resilience',
      body: 'Reforming climate finance so it is rooted in justice and accessible to the most vulnerable communities.',
    },
    {
      title: 'Adaptation & loss and damage',
      group: 'Justice and resilience',
      body: 'Prioritising adaptation and loss-and-damage responses as moral and political imperatives.',
    },
  ],
  process: [
    {
      step: 'Collection of inputs',
      body: 'Collect submissions from young people, working groups, and regional COYs.',
    },
    {
      step: 'Regional & thematic synthesis',
      body: 'Combine regional outputs and working-group policy drafts.',
    },
    {
      step: 'Editing & endorsement',
      body: 'The draft was endorsed at COY21 in Antalya.',
    },
    {
      step: 'Advocacy & handover',
      body: 'The statement was presented at COP31. The outcomes comparison is on the Global Youth Statement site.',
    },
  ],
}

export const GYS_2027_PAGE = {
  year: 2027,
  edition: 'COY22',
  title: 'The Global Youth Statement 2027',
  location: '',
  targetSession: 'COP32',
  intro:
    'The Global Youth Statement brings together policy priorities developed by children and young people through YOUNGO consultations, working groups, LCOYs, RCOYs, and the Global Conference of Youth.',
  note: 'The 2027 statement process is being set up. Dates, the call for inputs, and the drafting timeline will be published here by the Policy Team.',
  fullUrl: 'https://gys.youngohub.org/',
  inputsUrl: '',
  inputsDeadlineAt: null,
  releaseUrl: 'https://unfccc.int/topics/education-and-youth/youngo/coy',
  priorities: [],
  process: [
    {
      step: 'Collection of inputs',
      body: 'Collect submissions from young people, working groups, and regional COYs.',
    },
    {
      step: 'Regional & thematic synthesis',
      body: 'Combine regional outputs and working-group policy drafts.',
    },
    {
      step: 'Editing & endorsement',
      body: 'Edit a balanced draft and seek endorsement at the Conference of Youth.',
    },
    {
      step: 'Advocacy & handover',
      body: 'Present the final statement at COP32 and use it in YOUNGO advocacy.',
    },
  ],
}

export const GYS_LEGACY_ARCHIVE = [
  {
    year: 2026,
    edition: 'COY21',
    host: 'ahead of COP31, Antalya',
    links: [
      {
        label: 'COP31 outcomes comparison',
        url: `${GYS_SITE_ORIGIN}${COP31_OUTCOMES_PATH}`,
      },
      {
        label: 'Statement (youngoclimate.org)',
        url: 'https://youngoclimate.org/',
      },
    ],
  },
  {
    year: 2025,
    edition: 'COY20',
    host: 'ahead of COP30, Belém',
    links: [
      {
        label: 'Statement (Drive)',
        url: 'https://drive.google.com/file/d/Example00000000000000000000000017/view',
      },
      {
        label: 'COY background',
        url: 'https://unfccc.int/topics/education-and-youth/youngo/coy',
      },
    ],
  },
  {
    year: 2024,
    edition: 'COY19',
    host: 'ahead of COP29, Baku',
    links: [
      {
        label: 'Statement (NADs)',
        url: 'https://cdn.prod.website-files.com/65fec76b4b8a99e1c56af7ec/67ebe12619efc40d74fdadd9_The%20Global%20Youth%20Statement%20NADs%2003102024%20_compressed.pdf',
      },
    ],
  },
  {
    year: 2022,
    edition: 'COY17',
    host: 'ahead of COP27, Egypt',
    links: [
      { label: 'Statement', url: 'https://coy17eg.com/globalyouthstatement/' },
    ],
  },
  {
    year: 2021,
    edition: 'COY16',
    host: 'ahead of COP26, Glasgow',
    links: [
      {
        label: 'Statement (PDF)',
        url: 'https://unfccc.int/sites/default/files/resource/YOUNGO_COY16_Global%20Youth%20Statement_October%202021.pdf',
      },
      { label: 'Host site', url: 'https://ukcoy16.org/global-youth-statement' },
    ],
  },
]

export const GYS_2027_CYCLE = {
  code: 'gys-2027',
  title: 'Global Youth Statement 2027',
  year: 2027,
  status: 'planning',
}

export const GYS_2026_CYCLE = {
  code: 'gys-2026',
  title: 'Global Youth Statement 2026',
  year: 2026,
  status: 'archived',
}

function cleanLink(input) {
  const label = text(input?.label, 80)
  const url = httpUrl(input?.url)
  if (!label || url === null || !url) return null
  return { label, url }
}

function cleanPriority(input) {
  const title = text(input?.title, 120)
  const body = multiline(input?.body, 800)
  if (!title || !body) return null
  return {
    title,
    group: text(input?.group, 80),
    body,
  }
}

function cleanStep(input) {
  const step = text(input?.step, 120)
  const body = multiline(input?.body, 800)
  if (!step || !body) return null
  return { step, body }
}

function cleanArchiveItem(input) {
  const year = Number(input?.year)
  const edition = text(input?.edition, 80)
  if (!Number.isInteger(year) || year < 1990 || year > 2100 || !edition)
    return null
  const links = Array.isArray(input?.links)
    ? input.links.map(cleanLink).filter(Boolean).slice(0, 8)
    : []
  return {
    year,
    edition,
    host: text(input?.host, 120),
    links,
  }
}

export function validateGysPage(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: { page: 'Page content must be an object.' } }
  }
  const errors = {}
  const title = text(input.title, 200)
  if (title.length < 8) errors.title = 'Write a title for this edition.'
  const intro = multiline(input.intro, 2000)
  if (intro.length < 20) errors.intro = 'Write a short introduction.'
  const note = multiline(input.note, 2000)
  const fullUrl = httpUrl(input.fullUrl)
  if (fullUrl === null)
    errors.fullUrl = 'Use an http(s) link, or leave it blank.'
  const inputsUrl = httpUrl(input.inputsUrl)
  if (inputsUrl === null)
    errors.inputsUrl = 'Use an http(s) link, or leave it blank.'
  const releaseUrl = httpUrl(input.releaseUrl)
  if (releaseUrl === null)
    errors.releaseUrl = 'Use an http(s) link, or leave it blank.'
  const deadline = optionalIso(input.inputsDeadlineAt)
  if (deadline === undefined)
    errors.inputsDeadlineAt = 'Use an ISO timestamp, or leave it blank.'
  const year = Number(input.year)
  if (!Number.isInteger(year) || year < 1990 || year > 2100)
    errors.year = 'Set a valid year.'
  if (!Array.isArray(input.priorities) || input.priorities.length > 20)
    errors.priorities = 'Add up to 20 policy priorities.'
  if (!Array.isArray(input.process) || input.process.length > 12)
    errors.process = 'Add up to 12 process steps.'
  if (input.archive && !Array.isArray(input.archive))
    errors.archive = 'Archive must be a list.'
  else if (Array.isArray(input.archive) && input.archive.length > 20)
    errors.archive = 'Add up to 20 archived editions.'
  const priorities = (input.priorities || []).map(cleanPriority)
  if (priorities.some((item) => !item))
    errors.priorities = 'Each priority needs a title and a short body.'
  const process = (input.process || []).map(cleanStep)
  if (process.some((item) => !item))
    errors.process = 'Each process step needs a title and a short body.'
  const archive = (input.archive || GYS_LEGACY_ARCHIVE)
    .map(cleanArchiveItem)
    .filter(Boolean)
  if (Object.keys(errors).length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      year,
      edition: text(input.edition, 80),
      title,
      location: text(input.location, 120),
      targetSession: text(input.targetSession, 80),
      intro,
      note,
      fullUrl: fullUrl || '',
      inputsUrl: inputsUrl || '',
      inputsDeadlineAt: deadline,
      releaseUrl: releaseUrl || '',
      priorities: priorities.filter(Boolean),
      process: process.filter(Boolean),
      archive,
    },
  }
}

export function validateGysUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: { update: 'Update must be an object.' } }
  }
  const errors = {}
  const title = text(input.title, 200)
  if (title.length < 3) errors.title = 'Write a title for this update.'
  const body = multiline(input.body, 8000)
  if (body.length < 8) errors.body = 'Write the update itself.'
  const status = String(input.status || 'published')
  if (!['published', 'unpublished'].includes(status))
    errors.status = 'Choose published or unpublished.'
  if (Object.keys(errors).length) return { ok: false, errors }
  return { ok: true, value: { title, body, status } }
}

export function canManageGys(account, access) {
  if (account?.role === 'admin') return true
  const roles =
    access?.teamRoles || account?.teamRoles || account?.team_roles || []
  return roles.includes('gys_policy_team')
}

export function isGysPublicHost(hostHeader) {
  const host = String(hostHeader || '')
    .split(':')[0]
    .trim()
    .toLowerCase()
  return GYS_SITE_HOSTS.includes(host)
}

export function defaultPublicGys(updates = []) {
  const current = {
    ...GYS_2027_PAGE,
    archive: GYS_LEGACY_ARCHIVE,
    code: GYS_2027_CYCLE.code,
    status: GYS_2027_CYCLE.status,
  }
  return {
    current,
    priorities: current.priorities,
    process: current.process,
    archive: current.archive,
    updates: updates.filter((item) => item.status === 'published'),
  }
}

export function assemblePublicGys({ current, archive, updates = [] }) {
  const page = current?.page || current || GYS_2027_PAGE
  const published = (updates || []).filter(
    (item) => (item.status || 'published') === 'published',
  )
  const archiveItems =
    Array.isArray(page.archive) && page.archive.length
      ? page.archive
      : archive || GYS_LEGACY_ARCHIVE
  return {
    current: {
      ...page,
      code: current?.code || GYS_2027_CYCLE.code,
      status: current?.status || GYS_2027_CYCLE.status,
      id: current?.id || null,
      opensAt: current?.opensAt ?? current?.opens_at ?? page.opensAt ?? null,
      closesAt:
        current?.closesAt ?? current?.closes_at ?? page.closesAt ?? null,
    },
    priorities: page.priorities || [],
    process: page.process || [],
    archive: archiveItems,
    updates: published.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      publishedAt: item.publishedAt || item.published_at || item.createdAt,
    })),
  }
}

// A 2027 cycle that is still only a planning shell must not replace the
// finished 2026 statement on the Hub pages or the statement-host fallback.
export function statementForDisplay(gys) {
  const current = gys?.current || {}
  const priorities = Array.isArray(gys?.priorities)
    ? gys.priorities
    : current.priorities || []
  const planningShell =
    current.status === 'planning' &&
    priorities.length === 0 &&
    !String(current.inputsUrl || '').trim()
  if (!planningShell) return gys
  const statement = {
    ...GYS_2026_PAGE,
    fullUrl: `${GYS_SITE_ORIGIN}/`,
    inputsUrl: '',
    inputsDeadlineAt: null,
    code: 'gys-2026',
    status: 'published',
  }
  return {
    ...gys,
    current: statement,
    priorities: statement.priorities,
    process: statement.process,
    archive: GYS_LEGACY_ARCHIVE.filter((item) => item.year !== 2026),
    updates: [],
  }
}

export function currentIsStale2026(gys) {
  const current = gys?.current || {}
  return (
    Number(current.year) === 2026 &&
    String(current.inputsDeadlineAt || '').startsWith('2026-07-31')
  )
}
