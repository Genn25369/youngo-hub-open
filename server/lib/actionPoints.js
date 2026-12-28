// Action points: a read-only, personal list of what a signed-in member can do
// next, assembled from content and records the Hub already keeps.
import { getPool } from './db.js'
import { listAnnouncements, listEvents } from './store.js'
import { listContentPublications } from './contentWorkflow.js'
import { announcementView } from '../../shared/announcementEngagement.js'
import { listOpenFilings } from '../../shared/unfcccFilings.js'
import { overview } from '../modules/platform/service.ts'
import { myTaskforces, taskforcesForCards } from './taskforces.js'
import { listMandateJoin } from './mandateJoin.js'
import { joinedWorkingGroups } from './wgMembership.js'
import { workingGroupLabel } from '../../shared/workingGroups.js'

const DAY = 86400000
const DUE_SOON_DAYS = 14

const MONTHS = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
}
const ZONE_OFFSET_HOURS = { utc: 0, gmt: 0, cet: 1, cest: 2, bst: 1 }

// Deadlines written only in the post text, e.g.
// "Application deadline: 30 December 2026, 23:59 CET" or
// "Applications are open until the 25th December 2026 at 23:59 hrs UTC".
const TEXT_DEADLINE =
  /(?:deadline|until|by|closes?(?:\s+on)?)[^\n\d]{0,40}?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})(?:\s*,?\s*(?:at\s+)?(\d{1,2})[:.](\d{2})\s*(?:hrs?\s*)?(utc|gmt|cet|cest|bst)?)?/i

export function deadlineFromText(text) {
  const m = TEXT_DEADLINE.exec(String(text || ''))
  if (!m) return null
  const [, day, month, year, hour, minute, zone] = m
  const offset = zone ? ZONE_OFFSET_HOURS[zone.toLowerCase()] : 0
  // Without a time, treat the deadline as the end of that day (UTC).
  const h = hour === undefined ? 23 : Number(hour)
  const min = minute === undefined ? 59 : Number(minute)
  const ms = Date.UTC(
    Number(year),
    MONTHS[month.toLowerCase()],
    Number(day),
    h - offset,
    min,
  )
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

const LINK = /https?:\/\/[^\s<>"')\]]+/g

export function applyLinkFromText(text) {
  const body = String(text || '')
  const lines = body.split(/\n/)
  for (const line of lines) {
    if (
      /apply|application form|register|expression of interest|form/i.test(line)
    ) {
      const found = line.match(LINK)
      if (found) return found[0].replace(/[.,;]+$/, '')
    }
  }
  const all = body.match(LINK) || []
  const form = all.find((u) =>
    /forms\.gle|docs\.google\.com\/forms|jotform|typeform/i.test(u),
  )
  return form ? form.replace(/[.,;]+$/, '') : null
}

export function isCallAnnouncement(a) {
  const text = ((a.slug || '') + ' ' + (a.title || '')).toLowerCase()
  if (/\bdmp\b/.test(text)) return false
  if (/\bcalls?\b/.test(text) || /expression of interest/.test(text))
    return true
  // Invitations to join a team are calls too, e.g.
  // "JTWG Contact Points: join the Selection Team".
  return /\bjoin (?:the|our|a)\b[^\n]{0,40}\bteam\b/.test(text)
}

function iso(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

function announcementHref(a) {
  return a.wg ? '/groups/' + (a.wg.slug || a.wg) : '/'
}

export function openCalls(announcements, now = new Date()) {
  const t = now.getTime()
  return announcements
    .filter(isCallAnnouncement)
    .map((a) => {
      const structured = iso(a.ctaDeadlineAt)
      const deadlineAt = structured || deadlineFromText(a.body)
      const applyUrl = a.ctaUrl || applyLinkFromText(a.body)
      return {
        id: 'call:' + a.slug,
        kind: 'call',
        slug: a.slug,
        title: a.title,
        deadlineAt,
        deadlineSource: structured ? 'field' : deadlineAt ? 'text' : null,
        applyUrl: applyUrl || null,
        applyLabel: a.ctaLabel || 'Apply',
        href: announcementHref(a),
        wg: a.wg ? a.wg.slug || a.wg : null,
        wgLabel: a.wg ? workingGroupLabel(a.wg.slug || a.wg) : null,
      }
    })
    .filter((c) => !c.deadlineAt || Date.parse(c.deadlineAt) > t)
    .sort(byDeadline)
}

function byDeadline(a, b) {
  if (!a.deadlineAt && !b.deadlineAt) return 0
  if (!a.deadlineAt) return 1
  if (!b.deadlineAt) return -1
  return Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt)
}

export function unfcccDeadlines(events, now = new Date()) {
  return listOpenFilings(events, now).map((f) => ({
    id: 'unfccc:' + f.slug,
    kind: 'unfccc',
    slug: f.slug,
    title: f.title,
    deadlineAt: iso(f.deadlineAt),
    owner: f.owner || null,
    // Assigned to the whole relevant working group (the owner, 26 Dec).
    wg: f.wg?.slug || null,
    wgLabel: f.wg?.name || f.owner || null,
    assignedTo: 'working_group',
    href: f.calendarHref || (f.wg?.slug ? '/groups/' + f.wg.slug : '/calendar'),
    linkUrl: f.portalUrl || null,
    linkLabel: f.linkLabel || 'Open',
    onCalendar: Boolean(events?.some?.((e) => e.slug === f.slug)),
  }))
}

async function publishedContent() {
  if (!getPool()) return null
  const items = await listContentPublications()
  const announcements = []
  const events = []
  for (const item of items) {
    if (item.status === 'unpublished') continue
    const payload = item.payload || {}
    if (item.contentType === 'announcement')
      announcements.push(
        announcementView(payload, {
          slug: item.contentKey,
          publishedAt: item.publishedAt,
        }),
      )
    if (item.contentType === 'event')
      events.push({
        slug: item.contentKey,
        title: payload.title,
        meetingUrl: payload.meetingUrl || null,
      })
  }
  return { announcements, events }
}

async function safe(promise, fallback) {
  try {
    return await promise
  } catch {
    return fallback
  }
}

async function query(sql, values) {
  const pool = getPool()
  if (!pool) return []
  return (await pool.query(sql, values)).rows
}

async function setupState(account) {
  const id = account.id
  const [push, photo, wg, tf, bio, rsvps] = await Promise.all([
    safe(
      query('SELECT 1 FROM push_subscriptions WHERE account_id=$1 LIMIT 1', [
        id,
      ]),
      [],
    ),
    safe(
      query('SELECT 1 FROM member_profile_photos WHERE account_id=$1 LIMIT 1', [
        id,
      ]),
      [],
    ),
    safe(
      query(
        "SELECT status FROM wg_workspace_progress WHERE account_id=$1 AND status IN ('active','pending_approval') LIMIT 1",
        [id],
      ),
      [],
    ),
    safe(
      query(
        'SELECT 1 FROM taskforce_memberships WHERE account_id=$1 AND left_at IS NULL LIMIT 1',
        [id],
      ),
      [],
    ),
    safe(
      query(
        "SELECT 1 FROM member_profiles WHERE account_id=$1 AND coalesce(trim(bio), '') <> '' LIMIT 1",
        [id],
      ),
      [],
    ),
    safe(
      query(
        `SELECT c.id, c.title, c.starts_at,
              EXISTS (SELECT 1 FROM consult_call_rsvps r WHERE r.call_id=c.id AND r.account_id=$1) AS rsvped
         FROM consult_calls c
        WHERE c.starts_at > now() AND c.is_demo = false
        ORDER BY c.starts_at LIMIT 5`,
        [id],
      ),
      [],
    ),
  ])
  return {
    push: push.length > 0,
    photo: photo.length > 0,
    wg: wg.length > 0,
    taskforce: tf.length > 0,
    bio: bio.length > 0,
    rsvps,
  }
}

function filled(v) {
  return typeof v === 'string'
    ? v.trim() !== '' && v.trim() !== '—'
    : Boolean(v)
}

export function setupChecklist(account, state) {
  const items = []
  const nameOk =
    filled(account.name) ||
    (filled(account.firstName) && filled(account.lastName))
  const missing = []
  if (!nameOk) missing.push('name')
  if (!filled(account.country)) missing.push('country')
  items.push({
    id: 'profile',
    title: 'Complete your profile info',
    detail: missing.length
      ? 'Add your ' + missing.join(' and ') + '.'
      : 'Your name and country are filled in.',
    href: '/profile',
    done: missing.length === 0,
  })
  items.push({
    id: 'photo',
    title: 'Add a profile picture',
    detail: 'A photo helps other members recognise you.',
    href: '/profile',
    done: state.photo,
  })
  items.push({
    id: 'notifications',
    title: 'Turn on notifications on at least one device',
    detail: 'Get deadline and call alerts on your phone or computer.',
    href: '/profile',
    done: state.push,
  })
  items.push({
    id: 'email',
    title: 'Verify your email',
    detail: 'Confirm your email address from your Profile.',
    href: '/profile',
    done: Boolean(account.emailVerifiedAt),
  })
  items.push({
    id: 'bio',
    title: 'Add a short bio',
    detail: 'Tell other members a little about yourself.',
    href: '/profile',
    done: state.bio,
  })
  items.push({
    id: 'working-group',
    title: 'Apply to or join a working group',
    detail: 'Find a working group and complete its onboarding.',
    href: '/groups',
    done: state.wg,
  })
  items.push({
    id: 'taskforce',
    title: 'Join a taskforce',
    detail: 'Pick a Reforms taskforce to contribute to.',
    href: '/groups/teams',
    done: state.taskforce,
  })
  for (const call of state.rsvps || []) {
    items.push({
      id: 'rsvp:' + call.id,
      title: 'RSVP to ' + call.title,
      detail: 'Let the organisers know if you will join.',
      href: '/2026',
      done: Boolean(call.rsvped),
    })
  }
  // Phone-only, decided in the browser: added by the page when not installed.
  items.push({
    id: 'home-screen',
    title: 'Add the Hub to your home screen',
    detail: 'Open the Hub like an app from your phone.',
    href: '/help',
    done: false,
    clientOnly: 'phone-standalone',
  })
  return items
}

function onboardingItems(account, mandate) {
  const items = []
  if (!account.isVerified || account.memberStatus === 'pending_course') {
    items.push({
      id: 'course',
      kind: 'onboarding',
      title: 'Complete the membership course',
      detail: 'Finish the course to unlock the Hub.',
      href: '/onboarding/course',
    })
  }
  if (
    account.membershipTrack === 'constituency_work' &&
    account.constituencyWorkStatus === 'pending_onboarding'
  ) {
    items.push({
      id: 'constituency-onboarding',
      kind: 'onboarding',
      title: 'Awaiting onboarding for constituency work',
      detail: 'The Membership Team will confirm your onboarding.',
      href: '/onboarding',
    })
  }
  for (const cohort of mandate || []) {
    const open = (cohort.tasks || []).filter((t) => !t.done)
    if (!open.length) continue
    items.push({
      id: 'mandate:' + cohort.slug,
      kind: 'onboarding',
      title:
        cohort.label +
        ': ' +
        open.length +
        (open.length === 1 ? ' step left' : ' steps left'),
      detail: open.map((t) => t.title).join(', '),
      href: '/mandate',
    })
  }
  return items
}

export async function actionPointsFor(account, now = new Date()) {
  const [work, mine, cards, mandate, setup, myGroups] = await Promise.all([
    safe(overview(account), {
      tasks: [],
      decisions: [],
      bodies: [],
      notices: [],
    }),
    safe(myTaskforces(account.id), []),
    safe(taskforcesForCards(account.id), {}),
    safe(listMandateJoin(account.id), []),
    setupState(account),
    safe(joinedWorkingGroups(getPool(), account.id), []),
  ])
  const t = now.getTime()
  // Read published content straight from the database so a post published by
  // another process is never missed by this process's cache.
  const live = await safe(publishedContent(), null)
  const calls = openCalls(live ? live.announcements : listAnnouncements(), now)
  const unfccc = unfcccDeadlines(
    live ? live.events : listEvents({ type: 'all' }),
    now,
  )

  const tasks = (work.tasks || [])
    .filter((task) => task.status !== 'done')
    .map((task) => ({
      id: 'task:' + task.id,
      kind: 'task',
      title: task.title,
      detail:
        task.ownerId === account.id
          ? 'Assigned to you'
          : task.ownerName
            ? 'Owner: ' + task.ownerName
            : null,
      mine: task.ownerId === account.id,
      deadlineAt: iso(task.dueAt),
      href: '/work',
      bodyId: task.bodyId,
    }))
    .sort(byDeadline)

  const taskforces = (mine || [])
    .filter((m) => !m.leftAt && m.status !== 'closed')
    .map((m) => ({
      id: 'taskforce:' + m.key,
      kind: 'taskforce',
      title: m.title,
      detail: m.campaignTitle || null,
      href: '/groups/teams',
      joinedAt: m.joinedAt,
    }))

  const participating = new Set(
    (work.bodies || []).filter((b) => b.canParticipate).map((b) => b.id),
  )
  const decisions = (work.decisions || [])
    .filter((d) =>
      ['consultation', 'revision', 'decision', 'voting'].includes(d.stage),
    )
    .filter((d) => participating.has(d.bodyId))
    .map((d) => ({
      id: 'decision:' + d.id,
      kind: 'decision',
      title: d.title,
      detail: d.bodyName ? d.bodyName + ' · ' + d.stage : d.stage,
      deadlineAt: iso(d.deadlineAt),
      href: '/platform',
    }))
    .sort(byDeadline)

  const renewal = []
  if (account.renewalDueAt) {
    renewal.push({
      id: 'renewal',
      kind: 'renewal',
      title: 'Renew your membership',
      deadlineAt: iso(account.renewalDueAt),
      href: '/profile',
    })
  }

  const organisation = []
  for (const card of Object.values(cards || {})) {
    if (card.status === 'closed') continue
    const open = (card.taskforces || []).filter(
      (tf) => tf.status !== 'closed' && !tf.joined,
    )
    if (!open.length) continue
    organisation.push({
      id: 'org:' + card.campaignKey,
      kind: 'organisation',
      title:
        card.title +
        ': ' +
        open.length +
        (open.length === 1 ? ' taskforce open' : ' taskforces open') +
        ' to join',
      detail: open.map((tf) => tf.title).join(', '),
      href: card.taskforces?.[0]?.cardSlug ? '/' : '/groups/teams',
    })
  }

  const dated = [
    ...calls,
    ...tasks,
    ...decisions,
    ...renewal,
    ...unfccc,
  ].filter(
    (item) =>
      item.deadlineAt && Date.parse(item.deadlineAt) <= t + DUE_SOON_DAYS * DAY,
  )
  const overdue = [...tasks, ...decisions, ...renewal].filter(
    (item) => item.deadlineAt && Date.parse(item.deadlineAt) <= t,
  )
  const dueSoon = [
    ...new Map([...overdue, ...dated].map((i) => [i.id, i])).values(),
  ].sort(byDeadline)

  const checklist = setupChecklist(account, setup)
  return {
    generatedAt: now.toISOString(),
    accountId: account.id,
    myGroups: Array.isArray(myGroups) ? myGroups : [],
    dueSoon,
    calls,
    onboarding: onboardingItems(account, mandate),
    taskforces,
    tasks,
    unfccc,
    renewal,
    decisions,
    organisation,
    setup: {
      items: checklist,
      done: checklist.filter((i) => !i.clientOnly && i.done).length,
      total: checklist.filter((i) => !i.clientOnly).length,
    },
  }
}
