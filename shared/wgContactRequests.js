// Member → working-group Contact Point messages and requests (in-app only).

export const CONTACT_REQUEST_KINDS = Object.freeze([
  {
    value: 'message',
    label: 'Message',
    hint: 'A question or a note for the contact points.',
  },
  {
    value: 'request',
    label: 'Request',
    hint: 'Ask them to do something, such as adding you to a call or reviewing an input.',
  },
])

export const CONTACT_REQUEST_LIMITS = Object.freeze({
  subjectMin: 3,
  subjectMax: 120,
  bodyMin: 10,
  bodyMax: 2000,
  replyMax: 2000,
  perHour: 5,
})

export const CONTACT_REQUEST_STATUS_LABELS = Object.freeze({
  open: 'Waiting for a reply',
  answered: 'Answered',
  closed: 'Closed',
})

const KIND_VALUES = new Set(CONTACT_REQUEST_KINDS.map((item) => item.value))

/** Single-line text: collapse control characters and surrounding space. */
function oneLine(value) {
  return (
    String(value ?? '')
      // eslint-disable-next-line no-control-regex -- strip control characters
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** Multi-line text: keep line breaks, drop other control characters. */
export function cleanMultiline(value) {
  return (
    String(value ?? '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex -- strip control characters
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

/**
 * Validate a new contact request. Returns { value } or { fields } with
 * per-field messages; the same rules run in the browser and on the server.
 */
export function validateContactRequest(input) {
  const L = CONTACT_REQUEST_LIMITS
  const kind = String(input?.kind || '')
  const subject = oneLine(input?.subject)
  const body = cleanMultiline(input?.body)
  const clientRequestId = oneLine(input?.clientRequestId).slice(0, 64)
  const fields = {}
  if (!KIND_VALUES.has(kind)) fields.kind = 'Choose a message or a request.'
  if (subject.length < L.subjectMin)
    fields.subject = `Add a short subject (at least ${L.subjectMin} characters).`
  else if (subject.length > L.subjectMax)
    fields.subject = `Keep the subject under ${L.subjectMax} characters.`
  if (body.length < L.bodyMin)
    fields.body = `Write a little more (at least ${L.bodyMin} characters).`
  else if (body.length > L.bodyMax)
    fields.body = `Keep the message under ${L.bodyMax} characters.`
  if (Object.keys(fields).length) return { fields }
  return {
    value: {
      kind,
      subject,
      body,
      clientRequestId: clientRequestId.length >= 8 ? clientRequestId : null,
    },
  }
}

export function validateContactReply(input) {
  const body = cleanMultiline(input?.body)
  const status = String(input?.status || 'answered')
  const fields = {}
  if (!['answered', 'closed'].includes(status))
    fields.status = 'Choose answered or closed.'
  if (status === 'answered' && !body) fields.body = 'Write a reply.'
  if (body.length > CONTACT_REQUEST_LIMITS.replyMax)
    fields.body = `Keep the reply under ${CONTACT_REQUEST_LIMITS.replyMax} characters.`
  if (Object.keys(fields).length) return { fields }
  return { value: { body: body || null, status } }
}
