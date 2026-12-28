// Compare an organisation's registration with UNFCCC's public list of admitted
// NGOs, for the Membership Team's review only. The result is a lead: a match
// does not prove the account belongs to that organisation, and it never
// changes an account or a member-facing label.
//
// UNFCCC_ADMITTED_NGOS_FILE names the downloaded list. Without it, or while it
// cannot be read, reviews work as before and show no result.
import { readFileSync, statSync } from 'node:fs'
import { findAdmitted, indexOf, verdict } from './unfcccMatch.js'

const OLD_AFTER_DAYS = 21
let cached = null

let lastWarning = ''

/** Log a problem once, not once for every card in the queue. */
function warn(message) {
  if (message === lastWarning) return
  lastWarning = message
  console.warn(JSON.stringify({ event: 'unfccc_list_unavailable', message }))
}

/** The list, read again only when the file changes. */
function loadList(env) {
  const file = env.UNFCCC_ADMITTED_NGOS_FILE
  if (!file) return null
  try {
    const { mtimeMs } = statSync(file)
    if (cached?.file === file && cached.mtimeMs === mtimeMs) return cached
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(data.organisations) || !data.organisations.length)
      throw new Error('The list is empty.')
    cached = {
      file,
      mtimeMs,
      index: indexOf(data.organisations),
      updatedAt: data.sourceUpdatedAt || data.downloadedAt || null,
      downloadedAt: data.downloadedAt || null,
    }
    lastWarning = ''
    return cached
  } catch (error) {
    // A half-written or missing file must not empty the review queue.
    warn(error.code || error.name)
    return cached?.file === file ? cached : null
  }
}

/**
 * What the list says about one organisation, or null when there is no list.
 * @param {{name?: string|null, website?: string|null, claimsAdmission?: boolean}} organisation
 */
export function unfcccListCheck(
  { name, website, claimsAdmission },
  { env = process.env, now = Date.now() } = {},
) {
  const list = loadList(env)
  if (!list || !name) return null
  const found = findAdmitted({ name, website }, list.index)
  const age = (now - Date.parse(list.downloadedAt)) / 86400000
  return {
    verdict: verdict(Boolean(claimsAdmission), found),
    matchedBy: found.by || null,
    organisation: found.org
      ? {
          name: found.org.name,
          country: found.org.country || null,
          constituency: found.org.constituency || null,
        }
      : null,
    listUpdatedAt: list.updatedAt,
    // An unknown age counts as old: nobody can tell that it is current.
    listIsOld: !(age <= OLD_AFTER_DAYS),
  }
}
