// The Membership Team's application queue, one page at a time. Views, search
// and counts cover every account, however many there are.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool } from './db.js'
import { readJson } from './jsonFile.js'
import { REVIEW_COLUMNS, membershipReviewAccount } from './membershipReview.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const accountsPath = path.join(here, '../../data/hub-accounts.json')
const appealsPath = path.join(here, '../../data/membership-appeals.json')

const VIEW_SQL = {
  // Every status except active: awaiting a decision, rejected, ended,
  // expired and renewal due.
  inactive: `COALESCE(membership_status,'') <> 'active'`,
  appeals: `EXISTS (SELECT 1 FROM membership_appeals ap WHERE ap.account_id=hub_accounts.id AND ap.status='submitted')`,
  rejected: `membership_status='rejected'`,
  verified: `membership_status='active'`,
  all: 'true',
}

const SEARCH_COLUMNS = [
  'name',
  'first_name',
  'last_name',
  'email',
  'country',
  'organization_name',
  'motivation',
  'gender',
  'gender_other',
  'nationality',
  'region',
  'phone',
  'date_of_birth',
  'minority_other',
  'org_mission',
  'org_operate_in',
  'org_website',
  'org_social',
  'dcp_name',
  'dcp_email',
  'dcp_phone',
  'ycp_name',
  'ycp_email',
  'ycp_phone',
  'guardian_name',
  'guardian_email',
]
const SEARCH_SQL = `concat_ws(' ', ${SEARCH_COLUMNS.join(', ')}, array_to_string(minority_groups, ' '))`

function searchText(row) {
  return SEARCH_COLUMNS.map((column) => row[column])
    .concat(row.minority_groups || [])
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

const statusOf = (row) => row.membership_status ?? row.membershipStatus

function count(value, fallback, max) {
  const number = Number.parseInt(value, 10)
  return Number.isFinite(number) ? Math.min(max, Math.max(1, number)) : fallback
}

export async function queryMembershipQueue({
  view,
  search,
  page,
  pageSize,
} = {}) {
  const cleanView = Object.hasOwn(VIEW_SQL, view || '') ? view : 'all'
  const cleanSearch = String(search || '')
    .trim()
    .slice(0, 120)
  const size = count(pageSize, 50, 100)
  const wanted = count(page, 1, 100_000)
  const pool = getPool()

  if (pool) {
    const counters = Object.entries(VIEW_SQL).map(
      ([key, sql]) => `count(*) FILTER (WHERE ${sql})::int AS "${key}"`,
    )
    const summary = await pool.query(
      `SELECT ${counters.join(', ')},
              count(*) FILTER (WHERE membership_status='renewal_due')::int AS renewals
       FROM hub_accounts`,
    )
    // strpos keeps % and _ in a search literal.
    const values = cleanSearch ? [cleanSearch.toLowerCase()] : []
    const where = cleanSearch
      ? `${VIEW_SQL[cleanView]} AND strpos(lower(${SEARCH_SQL}), $1) > 0`
      : VIEW_SQL[cleanView]
    const matches = await pool.query(
      `SELECT count(*)::int AS total FROM hub_accounts WHERE ${where}`,
      values,
    )
    const total = matches.rows[0].total
    const pages = Math.max(1, Math.ceil(total / size))
    const current = Math.min(wanted, pages)
    const { rows } = await pool.query(
      `SELECT ${REVIEW_COLUMNS},
              (SELECT mp.bio FROM member_profiles mp WHERE mp.account_id = hub_accounts.id) AS profile_bio
       FROM hub_accounts
       WHERE ${where}
       ORDER BY created_at DESC, id
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, size, (current - 1) * size],
    )
    return {
      items: rows.map(membershipReviewAccount),
      counts: summary.rows[0],
      total,
      page: current,
      pages,
    }
  }

  const accounts = readJson(accountsPath, [])
  const appealing = new Set(
    readJson(appealsPath, [])
      .filter((row) => row.status === 'submitted')
      .map((row) => row.account_id ?? row.accountId),
  )
  const inView = {
    inactive: (row) => statusOf(row) !== 'active',
    appeals: (row) => appealing.has(row.id),
    rejected: (row) => statusOf(row) === 'rejected',
    verified: (row) => statusOf(row) === 'active',
    all: () => true,
  }
  const counts = { renewals: 0 }
  for (const [key, matches] of Object.entries(inView))
    counts[key] = accounts.filter(matches).length
  counts.renewals = accounts.filter(
    (row) => statusOf(row) === 'renewal_due',
  ).length
  const needle = cleanSearch.toLowerCase()
  const found = accounts.filter(
    (row) => inView[cleanView](row) && searchText(row).includes(needle),
  )
  const pages = Math.max(1, Math.ceil(found.length / size))
  const current = Math.min(wanted, pages)
  const profiles = readJson(
    path.join(here, '../../data/member-profiles.json'),
    [],
  )
  const bioByAccount = new Map(
    profiles.map((profile) => [profile.account_id, profile.bio || null]),
  )
  return {
    items: found.slice((current - 1) * size, current * size).map((row) =>
      membershipReviewAccount({
        ...row,
        profile_bio: bioByAccount.get(row.id) || null,
      }),
    ),
    counts,
    total: found.length,
    page: current,
    pages,
  }
}
