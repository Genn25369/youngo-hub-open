// Scoped tokens for agents that submit WG negotiation briefings.
//
// A token has the scope "briefing:submit", belongs to one named agent, can be
// limited to some working groups, and can be revoked. Only a SHA-256 hash is
// stored. The secret is printed once, by the issuing script, to a 0600 file.
import { createHash, randomBytes } from 'node:crypto'
import { getPool } from './db.js'
import { negotiationTrackFor } from './briefing/tracks.js'

export const BRIEFING_TOKEN_PREFIX = 'yhb_'
export const BRIEFING_SUBMIT_SCOPE = 'briefing:submit'
const AGENT_NAME = /^[a-z0-9][a-z0-9._-]{1,63}$/

function fail(status, code, message) {
  return Object.assign(new Error(message), { status, code })
}

export function hashBriefingToken(secret) {
  return createHash('sha256')
    .update(String(secret || ''))
    .digest('hex')
}

export async function issueBriefingToken({
  agentName,
  wgSlugs = null,
  expiresDays = null,
  createdBy = null,
}) {
  const name = String(agentName || '')
    .trim()
    .toLowerCase()
  if (!AGENT_NAME.test(name))
    throw fail(
      400,
      'invalid_agent',
      'Agent name: 2-64 chars, lowercase letters, digits, dot, dash, underscore.',
    )
  let groups = null
  if (Array.isArray(wgSlugs) && wgSlugs.length) {
    for (const slug of wgSlugs)
      if (!negotiationTrackFor(slug))
        throw fail(400, 'unknown_group', `${slug} has no negotiation track.`)
    groups = [...new Set(wgSlugs)]
  }
  const secret = `${BRIEFING_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  const expires =
    expiresDays && Number(expiresDays) > 0
      ? new Date(Date.now() + Number(expiresDays) * 86400000)
      : null
  const { rows } = await getPool().query(
    `INSERT INTO briefing_agent_tokens(
       agent_name, token_hash, prefix, scopes, wg_slugs, created_by, expires_at
     ) VALUES ($1, $2, $3, ARRAY[$4], $5, $6, $7)
     RETURNING id, agent_name, prefix, scopes, wg_slugs, created_at, expires_at`,
    [
      name,
      hashBriefingToken(secret),
      secret.slice(0, BRIEFING_TOKEN_PREFIX.length + 6),
      BRIEFING_SUBMIT_SCOPE,
      groups,
      createdBy,
      expires,
    ],
  )
  return { token: rows[0], secret }
}

export async function revokeBriefingTokens({
  id = null,
  agentName = null,
  reason = 'revoked',
}) {
  if (!id && !agentName)
    throw fail(400, 'invalid_request', 'Give a token id or an agent name.')
  const { rows } = await getPool().query(
    `UPDATE briefing_agent_tokens
        SET revoked_at = now(), revoked_reason = $3
      WHERE revoked_at IS NULL
        AND ($1::uuid IS NULL OR id = $1::uuid)
        AND ($2::text IS NULL OR agent_name = $2::text)
      RETURNING id, agent_name, prefix`,
    [id, agentName ? String(agentName).toLowerCase() : null, reason],
  )
  return rows
}

export async function listBriefingTokens() {
  const { rows } = await getPool().query(
    `SELECT id, agent_name, prefix, scopes, wg_slugs, created_at, expires_at,
            last_used_at, revoked_at, revoked_reason
       FROM briefing_agent_tokens
      ORDER BY created_at DESC`,
  )
  return rows
}

/** Returns the token row if the secret is valid for the scope, else null. */
export async function authenticateBriefingToken(secret, scope) {
  const value = String(secret || '').trim()
  if (!value.startsWith(BRIEFING_TOKEN_PREFIX)) return null
  const { rows } = await getPool().query(
    `UPDATE briefing_agent_tokens
        SET last_used_at = now()
      WHERE token_hash = $1
        AND revoked_at IS NULL
        AND (expires_at IS NULL OR expires_at > now())
        AND $2 = ANY(scopes)
      RETURNING id, agent_name, scopes, wg_slugs`,
    [hashBriefingToken(value), scope],
  )
  return rows[0] || null
}
