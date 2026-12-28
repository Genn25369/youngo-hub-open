// 2026 group record filed on the Hub by a roster-matched mandate holder.
// Mitigation and Technology file on the Energy record, with a track label.

export const STOCKTAKE_PATH = '/2026'
export const STOCKTAKE_URL = 'https://www.youngohub.org/2026'
export const SUBMISSION_MISSION_TITLE =
  'Collect your group’s 2026 submission links'

const ENERGY_TRACKS = {
  mitigation: 'mitigation',
  technology: 'technology',
}

export function cleanStocktakeText(value, max) {
  return String(value || '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

export function stocktakeTargets(mandates) {
  const targets = []
  const seen = new Set()
  for (const item of mandates || []) {
    if (item.kind !== 'wg_contact' || !item.wgSlug) continue
    const track = ENERGY_TRACKS[item.wgSlug] || ''
    const slug = track ? 'energy' : item.wgSlug
    const label = track ? 'Energy' : item.wgName || item.wgSlug
    const key = `${slug}:${track}`
    if (seen.has(key)) continue
    seen.add(key)
    targets.push({
      slug,
      label,
      track,
      trackLabel: track ? item.wgName || track : '',
    })
  }
  return targets
}

export function targetKey(target) {
  return `${target.slug}:${target.track || ''}`
}

export function submissionMissionAccess(account) {
  const mandate = account?.mandate
  if (
    !account?.isVerified ||
    account.isNgo ||
    mandate?.sourceYear !== 2026 ||
    !mandate.emailVerified ||
    mandate.blocked
  ) {
    return { targets: [], focalPoint: false }
  }
  const claims = (mandate.claims || []).filter(
    (claim) => claim.status === 'active',
  )
  return {
    targets: stocktakeTargets(claims),
    focalPoint: claims.some((claim) => claim.kind === 'focal_point'),
  }
}

export function parseSubmissionLinks(value, noSubmissions) {
  if (typeof value !== 'string' || typeof noSubmissions !== 'boolean') {
    return {
      error: 'Enter links or confirm that your group had no submissions.',
    }
  }
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (noSubmissions) {
    return lines.length
      ? { error: 'Choose either submission links or no submissions.' }
      : { links: [] }
  }
  if (!lines.length) {
    return {
      error:
        'Add at least one link or confirm that your group had no submissions.',
    }
  }
  if (lines.length > 100) return { error: 'Enter up to 100 links.' }

  const links = new Set()
  for (const [index, line] of lines.entries()) {
    const error = `Check link ${index + 1}. Use a public HTTP or HTTPS URL.`
    if (
      !/^https?:\/\//i.test(line) ||
      /[\s\\]/.test(line) ||
      !URL.canParse(line)
    )
      return { error }
    const url = new URL(line)
    if (url.href.length > 2048 || url.username || url.password) return { error }
    links.add(url.href)
  }
  return { links: [...links] }
}

export function validateStocktake(input, targets) {
  const fields = {}
  const key = String(input?.target || '')
  const target = (targets || []).find((item) => targetKey(item) === key)
  if (!target) fields.target = 'Choose the group this record is for.'
  const confirmer = cleanStocktakeText(input?.confirmer, 120)
  if (confirmer.length < 2)
    fields.confirmer = 'Name who can confirm this record.'
  const focus = cleanStocktakeText(input?.focus, 4000)
  if (focus.length < 10) fields.focus = 'Say what the group focused on in 2026.'
  const links = cleanStocktakeText(input?.links, 4000)
  const cop31 = cleanStocktakeText(input?.cop31, 4000)
  const towardCop32 = cleanStocktakeText(input?.towardCop32, 4000)
  return {
    ok: Object.keys(fields).length === 0,
    fields,
    value: target
      ? {
          slug: target.slug,
          label: target.label,
          track: target.track,
          confirmer,
          focus,
          links,
          cop31,
          towardCop32,
        }
      : null,
  }
}
