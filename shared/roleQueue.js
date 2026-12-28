// Organising the "Roles waiting to be checked" queue for reviewers.
// Pure helpers so grouping and merging can be unit tested.

export const QUEUE_TABS = [
  ['new', 'New'],
  ['sent_back', 'Sent back'],
  ['done', 'Done'],
]

/**
 * Which tab a claim belongs to.
 * claimed -> new; returned -> sent back; denied, confirmed and ended -> done.
 * Older denials recorded as a send-back with the note "Denied" also count as
 * done, in case any remain.
 */
export function queueTab(claim) {
  if (claim.status === 'claimed') return 'new'
  if (claim.status === 'denied') return 'done'
  if (claim.status === 'returned')
    return isLegacyDenial(claim) ? 'done' : 'sent_back'
  return 'done'
}

export function isLegacyDenial(claim) {
  return (
    claim.status === 'returned' &&
    /^denied\b/i.test(String(claim.returnNote || '').trim())
  )
}

export function doneOutcome(claim) {
  if (claim.status === 'confirmed') return 'Approved'
  if (claim.status === 'denied' || claim.status === 'ended') return 'Denied'
  if (isLegacyDenial(claim)) return 'Denied'
  return claim.status
}

const norm = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

/** Same person asking for the same role in the same team. */
export function duplicateKey(claim) {
  return [claim.accountId, claim.kind, claim.bodySlug, norm(claim.title)].join(
    '|',
  )
}

/**
 * Merge duplicate claims (same person, role and team, same tab) into one card.
 * The oldest claim leads; every merged id is kept in ids.
 */
export function mergeDuplicates(claims) {
  const groups = new Map()
  for (const claim of claims) {
    const key = queueTab(claim) + '|' + duplicateKey(claim)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(claim)
  }
  return [...groups.values()].map((items) => {
    const sorted = [...items].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    )
    const lead = sorted[0]
    const notes = [
      ...new Set(
        sorted.map((c) => (c.originNote || '').trim()).filter(Boolean),
      ),
    ]
    const returnNotes = [
      ...new Set(
        sorted.map((c) => (c.returnNote || '').trim()).filter(Boolean),
      ),
    ]
    return {
      ...lead,
      ids: sorted.map((c) => c.id),
      requestCount: sorted.length,
      originNote: notes.join('\n'),
      returnNote: returnNotes.join('\n'),
      tab: queueTab(lead),
    }
  })
}

/** Group merged cards by team / working group, teams sorted by name. */
export function groupByTeam(cards) {
  const teams = new Map()
  for (const card of cards) {
    const key = card.bodySlug || card.bodyLabel || 'other'
    if (!teams.has(key))
      teams.set(key, { key, label: card.bodyLabel || 'Other', cards: [] })
    teams.get(key).cards.push(card)
  }
  return [...teams.values()]
    .map((team) => ({
      ...team,
      cards: team.cards.sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
      ),
    }))
    .sort((a, b) => String(a.label).localeCompare(String(b.label)))
}

export function splitQueue(claims) {
  const merged = mergeDuplicates(claims)
  const tabs = { new: [], sent_back: [], done: [] }
  for (const card of merged) tabs[card.tab].push(card)
  return {
    counts: {
      new: tabs.new.length,
      sent_back: tabs.sent_back.length,
      done: tabs.done.length,
    },
    groups: {
      new: groupByTeam(tabs.new),
      sent_back: groupByTeam(tabs.sent_back),
      done: groupByTeam(tabs.done),
    },
  }
}
