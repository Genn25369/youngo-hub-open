import type { PoolClient } from 'pg'
import {
  derivePlatformAuthority,
  type AssignmentRecord,
  type PlatformMembership,
} from './policy.ts'

// The caller supplies the current transaction so authority locks and mutation
// locks remain in the same transaction. There is no fixture write fallback.
export async function loadPlatformAuthority(
  accountId: string,
  client: Pick<PoolClient, 'query'>,
) {
  const { rows: accounts } = await client.query<PlatformMembership>(
    `SELECT role,membership_track,constituency_work_status,membership_status,hub_access_status FROM hub_accounts WHERE id=$1 FOR SHARE`,
    [accountId],
  )
  // Preserve rejection before any assignment lookup for an inactive account.
  if (!derivePlatformAuthority(accounts[0], [])) return null
  const { rows } = await client.query<AssignmentRecord>(
    `SELECT scope_type,scope_id,role FROM account_assignments WHERE account_id=$1 AND status='active' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now()) FOR SHARE`,
    [accountId],
  )
  return derivePlatformAuthority(accounts[0], rows)
}
