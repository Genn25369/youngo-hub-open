/** Requests an organisation can write. Reminders are never sent to YOUNGO. */
export const NGO_REQUEST_KINDS = [
  { value: 'endorse', label: 'Endorse document' },
  { value: 'submit', label: 'UNFCCC / constituency submission' },
  { value: 'badge_support', label: 'Support badge allocation' },
  { value: 'represent', label: 'Represent NGO' },
  { value: 'other', label: 'Other' },
  { value: 'deadline', label: 'Private reminder (not sent to YOUNGO)' },
]

export const PRIVATE_REQUEST_KIND = 'deadline'

export const NGO_REQUEST_STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In progress',
  done: 'Done',
  declined: 'Declined',
}

export function ngoRequestKindLabel(kind) {
  if (kind === PRIVATE_REQUEST_KIND) return 'Private reminder'
  return NGO_REQUEST_KINDS.find((item) => item.value === kind)?.label || kind
}
