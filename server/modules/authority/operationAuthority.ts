import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'

type Client = Pick<PoolClient, 'query'>
export type AuthorityActor = {
  accountId: string
  credentialId: string
  binding: {
    credentialId: string
    credentialVersion: string
    grantId: string
    grantVersion: string
  }
}
export function authorityTokenHash(token: unknown) {
  if (typeof token !== 'string' || !/^authority_[a-f0-9]{64}$/.test(token))
    throw new Error('Invalid offline authority credential.')
  return createHash('sha256').update(token).digest('hex')
}

export async function requireEligibleAuthorityAccount(
  client: Client,
  accountId: string,
) {
  const {
    rows: [account],
  } = await client.query(
    `SELECT entity_type,hub_access_status,membership_status FROM hub_accounts WHERE id=$1 FOR SHARE`,
    [accountId],
  )
  if (
    !account ||
    account.entity_type !== 'individual' ||
    account.hub_access_status !== 'active' ||
    !['active', 'renewal_due'].includes(account.membership_status)
  )
    throw new Error('Authority account is not eligible.')
}

// Only a trusted offline adapter supplies token/instance. No browser, role or
// personal agent credential is accepted. Rechecks use persisted credential IDs.
export async function loadAuthorityOperationActor(
  client: Client,
  identity: { token?: unknown; credentialId?: string },
  instanceId: string,
  targetAccountId: string,
  capability: string,
): Promise<AuthorityActor> {
  const byToken = identity.token !== undefined
  const selector = byToken
    ? authorityTokenHash(identity.token)
    : identity.credentialId
  const {
    rows: [credential],
  } = await client.query(
    `SELECT id,account_id,version FROM authority_operator_credentials WHERE ${byToken ? 'token_hash' : 'id'}=$1 AND principal_type='human' AND state='active' AND expires_at>clock_timestamp() FOR SHARE`,
    [selector],
  )
  if (!credential)
    throw new Error('Offline authority credential is not active.')
  await requireEligibleAuthorityAccount(client, credential.account_id)
  const {
    rows: [grant],
  } = await client.query(
    `SELECT id,version FROM authority_operation_grants WHERE credential_id=$1 AND instance_id=$2 AND target_account_id=$3 AND capability=$4 AND state='active' AND starts_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE`,
    [credential.id, instanceId, targetAccountId, capability],
  )
  if (!grant)
    throw new Error(
      'Actor is not authorized for this instance/account operation.',
    )
  return {
    accountId: credential.account_id,
    credentialId: credential.id,
    binding: {
      credentialId: credential.id,
      credentialVersion: credential.version,
      grantId: grant.id,
      grantVersion: grant.version,
    },
  }
}

export async function loadTechnicalAccess(
  client: Client,
  accountId: string,
  instanceId: string,
) {
  await requireEligibleAuthorityAccount(client, accountId)
  const { rows } = await client.query(
    `SELECT capabilities FROM authority_technical_grants WHERE target_account_id=$1 AND instance_id=$2 AND state='active' AND expires_at>clock_timestamp() FOR SHARE`,
    [accountId, instanceId],
  )
  return {
    capabilities: [...new Set<string>(rows.flatMap((row) => row.capabilities))]
      .filter((cap) =>
        ['technical.access.repair', 'technical.audit.inspect'].includes(cap),
      )
      .sort(),
  }
}
