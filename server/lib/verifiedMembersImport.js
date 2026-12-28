// Load the verified membership list and the people taken off it into
// constituency_members. Used by scripts/admin/import-verified-members.mjs.
//
// list CSV:     email,source            (the verified list as received)
// removals CSV: email,kind,reason,source,requested_at,name
//               kind = unsubscribed | leaving_request | admin
//
// Idempotent: addresses already loaded are left as they are, and an address
// already off the list keeps its first removal record.
import { parseCsv } from './gysImport.js'
import { addressKeyOf, REMOVAL_KINDS } from './verifiedMembers.js'

export function planVerifiedImport({ listCsv, removalsCsv = '' }) {
  const errors = []
  const list = parseCsv(listCsv)
  if (!list.headers.includes('email'))
    errors.push('The list file needs an email column.')
  const members = new Map()
  let duplicates = 0
  for (const row of list.rows) {
    const key = addressKeyOf(row.email)
    if (!key || !key.includes('@')) {
      errors.push(`Not an email address in the list: ${row.email}`)
      continue
    }
    if (members.has(key)) {
      duplicates += 1
      continue
    }
    members.set(key, {
      key,
      email: String(row.email).trim(),
      source: row.source || '',
    })
  }
  const removals = new Map()
  if (removalsCsv) {
    const parsed = parseCsv(removalsCsv)
    for (const header of ['email', 'kind', 'reason'])
      if (!parsed.headers.includes(header))
        errors.push(`The removals file needs a ${header} column.`)
    for (const row of parsed.rows) {
      const key = addressKeyOf(row.email)
      if (!REMOVAL_KINDS.includes(row.kind))
        errors.push(`Unknown removal kind for ${row.email}: ${row.kind}`)
      if (!members.has(key))
        errors.push(`Removal is not on the list: ${row.email}`)
      if (!row.reason) errors.push(`Removal needs a reason: ${row.email}`)
      const requestedAt = row.requested_at ? new Date(row.requested_at) : null
      if (requestedAt && Number.isNaN(requestedAt.getTime()))
        errors.push(`Bad requested_at for ${row.email}: ${row.requested_at}`)
      removals.set(key, {
        key,
        kind: row.kind,
        reason: row.reason,
        source: row.source || '',
        requestedAt: requestedAt ? requestedAt.toISOString() : null,
        name: row.name || '',
      })
    }
  }
  return {
    errors,
    members: [...members.values()],
    removals: [...removals.values()],
    counts: {
      listRows: list.rows.length,
      unique: members.size,
      duplicates,
      removals: removals.size,
      current: members.size - removals.size,
    },
  }
}

/** Apply a plan inside the caller's transaction. Returns what changed. */
export async function applyVerifiedImport(client, plan, { batch }) {
  if (plan.errors.length) throw new Error('The import plan has errors.')
  if (!/^[a-z0-9][a-z0-9_.-]{2,80}$/i.test(String(batch || '')))
    throw new Error('Give the import a batch name, e.g. verified-20261216.')
  let inserted = 0
  for (let i = 0; i < plan.members.length; i += 500) {
    const chunk = plan.members.slice(i, i + 500)
    const { rowCount } = await client.query(
      `INSERT INTO constituency_members (address_key, email, list_source, import_batch)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])
       ON CONFLICT (address_key) DO NOTHING`,
      [
        chunk.map((m) => m.key),
        chunk.map((m) => m.email),
        chunk.map((m) => m.source),
        chunk.map(() => batch),
      ],
    )
    inserted += rowCount
  }
  let removed = 0
  for (const r of plan.removals) {
    const { rowCount } = await client.query(
      `UPDATE constituency_members
          SET removed_at = now(), removal_kind = $2, removal_reason = $3,
              removal_source = $4, removal_requested_at = $5::timestamptz,
              removal_batch = $6,
              display_name = CASE WHEN display_name = '' THEN $7 ELSE display_name END
        WHERE address_key = $1 AND removed_at IS NULL`,
      [r.key, r.kind, r.reason, r.source, r.requestedAt, batch, r.name],
    )
    removed += rowCount
  }
  const { rows } = await client.query(
    `SELECT count(*) FILTER (WHERE removed_at IS NULL)::int AS current,
            count(*) FILTER (WHERE removed_at IS NOT NULL)::int AS removed
       FROM constituency_members`,
  )
  return {
    inserted,
    removed,
    current: rows[0].current,
    removedTotal: rows[0].removed,
  }
}
