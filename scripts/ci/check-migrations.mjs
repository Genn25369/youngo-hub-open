// Guards migration naming. Every file in migrations/ must be NNN_name.sql and
// carry a numeric prefix no other migration uses. The runner applies files in
// filename order and records the full filename, so already-applied duplicates
// below must never be renamed; they are allowlisted, and nothing new may join
// them.
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))

export const LEGACY_DUPLICATE_MIGRATIONS = new Set([
  '009_invite_hardening.sql',
  '009_member_messaging.sql',
  '041_coy_notices.sql',
  '041_mail_individuals.sql',
  '042_collective_brain.sql',
  '042_coy_participant_allowlist.sql',
])

const NAME_PATTERN = /^(\d{3,})_[a-z0-9_]+\.sql$/

export function checkMigrationNames(
  files,
  allowlist = LEGACY_DUPLICATE_MIGRATIONS,
) {
  const errors = []
  const byPrefix = new Map()
  for (const file of files.filter((name) => name.endsWith('.sql')).sort()) {
    const match = NAME_PATTERN.exec(file)
    if (!match) {
      errors.push(`${file}: use the form NNN_snake_case_name.sql`)
      continue
    }
    const prefix = Number(match[1])
    byPrefix.set(prefix, [...(byPrefix.get(prefix) || []), file])
  }
  for (const [prefix, group] of byPrefix) {
    if (group.length < 2) continue
    const unlisted = group.filter((file) => !allowlist.has(file))
    if (unlisted.length)
      errors.push(
        `prefix ${String(prefix).padStart(3, '0')} is shared by ${group.join(', ')}; ` +
          `${unlisted.join(', ')} must use a new unique prefix`,
      )
  }
  return errors
}

export function checkMigrations(root = projectRoot) {
  return checkMigrationNames(readdirSync(path.join(root, 'migrations')))
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const errors = checkMigrations()
  if (errors.length) {
    console.error('Migration check failed:')
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.log('Migration check passed: prefixes are unique.')
  }
}
