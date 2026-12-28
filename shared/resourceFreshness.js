// Link-health states for the Resource Hub. A link check is not an
// endorsement. States derive from the existing review workflow
// (resource_reviews + resource_issues via listResourceCatalogue).
export const FRESHNESS_STATES = Object.freeze([
  'unknown',
  'checked',
  'attention',
  'retired',
])

export const REVIEW_INTERVALS = [30, 90, 180]
export const DEFAULT_REVIEW_DAYS = 90
export function reviewTiming(checkedAt, interval, now = Date.now()) {
  const days = REVIEW_INTERVALS.includes(interval)
    ? interval
    : DEFAULT_REVIEW_DAYS
  const checked = Date.parse(checkedAt)
  if (!Number.isFinite(checked)) return { recheckAt: null, recheckDue: true }
  const due = checked + days * 86400000
  return {
    recheckAt: new Date(due).toISOString(),
    recheckDue: Number(now) >= due,
  }
}

function day(value) {
  if (!value) return null
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return null
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(at)
}

export function freshnessState(verification = {}) {
  const status = verification?.status || 'needs_verification'
  const checked = day(verification?.checkedAt)
  const issues = Number(verification?.openIssues || 0)
  if (status === 'retired')
    return { state: 'retired', label: 'Retired', checkedOn: checked }
  if (status === 'needs_changes' || issues > 0)
    return {
      state: 'attention',
      label: `Needs attention${issues > 0 ? ' · issue reported' : ''} · ${
        checked ? `last checked ${checked}` : 'not checked yet'
      }`,
      checkedOn: checked,
    }
  if (status === 'verified' && verification.recheckDue)
    return {
      state: 'attention',
      label: checked ? 'Recheck due · last checked ' + checked : 'Recheck due',
      checkedOn: checked,
    }
  if (status === 'verified')
    return {
      state: 'checked',
      label: `Link checked ${checked}`,
      checkedOn: checked,
    }
  return { state: 'unknown', label: 'Link not checked yet', checkedOn: null }
}

export function freshnessCounts(items = []) {
  const counts = { total: 0, unknown: 0, checked: 0, attention: 0, retired: 0 }
  for (const item of items) {
    counts.total += 1
    counts[freshnessState(item.verification).state] += 1
  }
  return counts
}

/**
 * Empty-state copy when the filtered list is empty. checkedOnly is the
 * "Only checked links" filter. Returns { title, body, action } where action
 * is 'clear_checked' | 'clear_all' | null.
 */
export function catalogueEmptyState({ counts, checkedOnly, otherFilters }) {
  if (!counts?.total)
    return {
      title: 'The reviewed collection starts here',
      body: 'Members can suggest a resource below. It appears here only after independent review and publication.',
      action: null,
    }
  if (checkedOnly && !counts.checked && counts.attention)
    return {
      title: 'No current checks',
      body: 'Some resources need another review. Clear this filter to see their status and report a problem.',
      action: 'clear_checked',
    }
  if (checkedOnly && counts.checked === 0)
    return {
      title: 'No links have been checked yet',
      body: `All ${counts.total} resources are listed, but none has been through link review yet, so the checked-only view is empty. A link check confirms the destination, description and tags; it is not an endorsement.`,
      action: 'clear_checked',
    }
  if (checkedOnly && !otherFilters)
    return {
      title: 'No checked links without open issues',
      body: `${counts.checked} of ${counts.total} links have been checked, but each has an open issue report right now.`,
      action: 'clear_checked',
    }
  if (checkedOnly)
    return {
      title: 'No checked links match these filters',
      body: `Only ${counts.checked} of ${counts.total} links have been checked so far. Show unchecked links too, or loosen the other filters.`,
      action: 'clear_checked',
    }
  return {
    title: 'No matching resources',
    body: 'Try clearing a filter or using fewer search terms.',
    action: 'clear_all',
  }
}
