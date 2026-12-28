import { PUBLIC_PAGE_DEFAULTS } from '../../../shared/publicPages.js'

export const EMPTY_EVENT = {
  slug: '',
  title: '',
  type: 'wg_call',
  startsAt: '',
  endsAt: '',
  description: '',
  wg: '',
  meetingUrl: '',
  recordingUrl: '',
  imageUrl: '',
  remindAllMembers: false,
}

export const EMPTY_ANNOUNCEMENT = {
  slug: '',
  title: '',
  body: '',
  pinned: false,
  ctaUrl: '',
  ctaLabel: '',
  ctaDeadlineAt: '',
  imageUrl: '',
}

export const TYPE_LABELS = {
  constituency_call: 'Constituency call',
  wg_call: 'Working-group call',
  wgf: 'Working-group forum',
  unfccc_session: 'UNFCCC session',
  webinar: 'Webinar',
  coordination: 'Coordination',
}

/** What each content kind is called in the UI. */
export const KIND_LABELS = {
  event: 'Event',
  announcement: 'Announcement',
  page: 'Public page',
  resource: 'Resource',
}

/** Draft/review states: chip tone and label. Unknown states fall back to neutral. */
export const REVIEW_STATUS = {
  draft: ['chip-neutral', 'Draft'],
  in_review: ['chip-warn', 'In review'],
  changes_requested: ['chip-info', 'Changes requested'],
  approved: ['chip-accent', 'Approved'],
  published: ['chip-accent', 'Published'],
  rejected: ['chip-danger', 'Rejected'],
}

export function localDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function eventForm(payload = {}) {
  return {
    ...EMPTY_EVENT,
    ...payload,
    wg: payload.wg?.slug || payload.wg || '',
    startsAt: localDateTime(payload.startsAt),
    endsAt: localDateTime(payload.endsAt),
  }
}

export function announcementForm(payload = {}) {
  return {
    ...EMPTY_ANNOUNCEMENT,
    ...payload,
    ctaUrl: payload.ctaUrl || '',
    ctaLabel: payload.ctaLabel || '',
    ctaDeadlineAt: localDateTime(payload.ctaDeadlineAt),
  }
}

/** Starting payload for a content type. */
export function blankPayload(type) {
  return type === 'page'
    ? structuredClone(PUBLIC_PAGE_DEFAULTS.faq)
    : type === 'event'
      ? EMPTY_EVENT
      : EMPTY_ANNOUNCEMENT
}

/** Form values for editing an existing payload of a content type. */
export function formFromPayload(type, value) {
  return type === 'page'
    ? structuredClone(value)
    : type === 'event'
      ? eventForm(value)
      : announcementForm(value)
}

const toIso = (value) => (value ? new Date(value).toISOString() : '')

/** Request body for saving a draft: local date-times become ISO strings. */
export function draftBody(contentType, payload) {
  return {
    contentType,
    payload:
      contentType === 'page'
        ? payload
        : contentType === 'event'
          ? {
              ...payload,
              startsAt: toIso(payload.startsAt),
              endsAt: toIso(payload.endsAt),
            }
          : { ...payload, ctaDeadlineAt: toIso(payload.ctaDeadlineAt) },
  }
}

/**
 * What the signed-in user may do with one queue item. This is the single
 * source for the row buttons, the "awaiting your review" counts and the
 * "Needs my action" filter, so none of them can drift apart.
 */
export function queueActions(item, permissions, accountId) {
  const own = item.createdBy === accountId
  // Authors can keep editing while their item is in review; it stays in
  // review and reviewers see the new version.
  const editable =
    own && ['draft', 'changes_requested', 'in_review'].includes(item.status)
  const submittable =
    own && ['draft', 'changes_requested'].includes(item.status)
  const reviewable =
    Boolean(permissions.canReview) && !own && item.status === 'in_review'
  const publishable =
    Boolean(permissions.canPublish) && !own && item.status === 'approved'
  // A draft sitting with its author is work in progress, not a pending
  // action. Only changes that a reviewer asked for send it back to them.
  const needsRevision = own && item.status === 'changes_requested'
  return {
    own,
    editable,
    submittable,
    reviewable,
    publishable,
    actionable: reviewable || publishable || needsRevision,
  }
}
