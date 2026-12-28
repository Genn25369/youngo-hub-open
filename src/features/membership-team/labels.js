export const STATUS_LABELS = {
  registered: 'Registered',
  course_passed: 'Course passed',
  awaiting_onboarding: 'Awaiting onboarding',
  active: 'Active member',
  renewal_due: 'Renewal due',
  expired: 'Expired',
  terminated: 'Terminated',
  rejected: 'Rejected',
}

export const IDENTITY_LABELS = {
  passport: 'Passport',
  national_id: 'National ID / residence card',
  organisational_letter: 'Organisation letterhead',
  other: 'Other identity proof',
}

export const AGE_LABELS = {
  under_18: 'Under 18',
  '18_35': '18–35',
  '35_plus': '35+',
}

export const ENTITY_LABELS = {
  individual: 'Individual',
  organization: 'Organisation',
}

export const RELATIONSHIP_LABELS = {
  parent: 'Parent',
  legal_guardian: 'Legal guardian',
}

export const TRACK_LABELS = {
  network: 'Network',
  constituency_work: 'Constituency work',
}

export const YOUTH_AFFILIATION_LABELS = {
  primary: 'Yes — Primary',
  secondary: 'Yes — Secondary',
  no: 'No',
}

/** Turn a stored enum such as `not_granted` into readable text. */
export function readable(value) {
  return String(value ?? '').replaceAll('_', ' ')
}

export function yesNo(value) {
  if (value === true || value === 'yes') return 'Yes'
  if (value === false || value === 'no') return 'No'
  return null
}

export function formatDateOnly(value) {
  if (!value) return null
  const text = String(value)
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/)
  if (!match) return text
  const date = new Date(`${match[1]}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return match[1]
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
