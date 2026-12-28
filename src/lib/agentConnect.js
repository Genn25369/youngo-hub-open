/** Client helpers for the mandate-holder connector pipeline. */

export const TOOL_COPY = {
  whoami: 'See this account and its mandate claims',
  list_my_groups: 'List working groups on this mandate',
  list_wg_activity: 'Read recent activity in those groups',
  add_wg_activity: 'Add a call, submission, campaign, or action point',
  list_representation: 'Read the public representation portal',
  propose_role_claim: 'File a draft role claim for a person to confirm',
  propose_meeting: 'File a draft meeting and its action points',
  propose_selection: 'File a draft selection round for GCT to publish',
  list_wg_joiners: 'See joiner names, roles, and status (no email)',
  constituency_status: 'See contact counts for each working group',
  mandate_gaps: 'See which roster rows cannot mint a key yet',
  mandate_gap_email: 'Look up one roster email by its ref',
}

export const GATE_COPY = {
  demo_account: 'This demo account cannot connect an agent.',
  membership_blocked: 'This membership cannot connect an agent.',
  pending_email:
    'Confirm the inbox on this account before connecting an agent.',
  operator_required:
    'Operator keys are limited to the named Hub operator accounts.',
  not_on_roster:
    'This connector is for mandate holders, verified members, and the two Hub operators.',
  not_verified_member:
    'Pass the membership course and hold an active membership before connecting an agent.',
}

export function shouldOfferAgentConnect(account) {
  if (!account) return false
  const access = account.access || {}
  return (
    account.role === 'admin' ||
    account.role === 'focal_point' ||
    account.role === 'wg_contact' ||
    Boolean(account.isVerified) ||
    Boolean(account.isWgContact) ||
    Boolean(account.isFocalPoint) ||
    (access.wgAssignments || []).length > 0
  )
}

export function tomlSnippet(mcpUrl, secret) {
  const token = secret || 'yk_live_…'
  return `[mcp_servers.youngo]
url = "${mcpUrl}"

[mcp_servers.youngo.headers]
Authorization = "Bearer ${token}"`
}

export function jsonSnippet(mcpUrl, secret) {
  const token = secret || 'yk_live_…'
  return `{
  "mcpServers": {
    "youngo": {
      "url": "${mcpUrl}",
      "headers": {
        "Authorization": "Bearer ${token}"
      }
    }
  }
}`
}

export function pipelineSteps({ signedIn, payload }) {
  const gate = payload?.gate || ''
  const eligible = Boolean(payload?.eligible)
  const operator = payload?.connectorRole === 'operator'
  const member = payload?.connectorRole === 'member'
  const matched =
    operator ||
    eligible ||
    gate === 'pending_email' ||
    gate === 'membership_blocked'
  const emailDone = operator || eligible
  const keys = (payload?.keys || []).filter((item) => !item.revokedAt)
  const hasKey = keys.length > 0

  const rosterState = !signedIn ? 'waiting' : matched ? 'done' : 'blocked'
  const emailState = !signedIn
    ? 'waiting'
    : emailDone
      ? 'done'
      : gate === 'pending_email'
        ? 'current'
        : matched
          ? 'blocked'
          : 'waiting'
  const keyState = !signedIn
    ? 'waiting'
    : eligible
      ? hasKey
        ? 'done'
        : 'current'
      : 'waiting'
  const connectState = !signedIn
    ? 'waiting'
    : hasKey
      ? 'done'
      : eligible
        ? 'current'
        : 'waiting'

  return [
    {
      id: 'sign-in',
      title: 'Sign in to the Hub',
      body: signedIn
        ? 'This browser session is signed in.'
        : 'Use the Hub account that holds the 2026 mandate.',
      state: signedIn ? 'done' : 'current',
    },
    {
      id: 'roster',
      title: operator
        ? 'Named Hub operator'
        : member
          ? 'Verified Hub member'
          : 'Match the 2026 mandate roster',
      body: operator
        ? 'This account is on the operator allowlist.'
        : member
          ? 'This verified member can file drafts. A person confirms roles and publishes selections.'
          : matched
            ? 'This inbox matches a focal point or working-group contact.'
            : GATE_COPY[gate] ||
              'The connector opens after the roster email is confirmed.',
      state: member ? 'done' : rosterState,
    },
    {
      id: 'email',
      title: 'Confirm the inbox',
      body: member
        ? 'This membership is active.'
        : emailDone
          ? 'The mandate email is confirmed.'
          : gate === 'pending_email'
            ? 'Open the confirmation mail for this account, then return here.'
            : gate === 'membership_blocked'
              ? GATE_COPY.membership_blocked
              : 'A confirmed roster email is required before a key can be minted.',
      state: emailState,
    },
    {
      id: 'key',
      title: 'Create a personal key',
      body: hasKey
        ? 'An active key is on this account. The secret is shown only at creation.'
        : eligible
          ? 'Enter the current password to mint a key. It lasts 90 days.'
          : 'This step unlocks when the roster claim is active.',
      state: keyState,
    },
    {
      id: 'connect',
      title: 'Paste the snippet into your agent',
      body: hasKey
        ? 'The agent calls the YOUNGO connector as this mandate. Create a new key if the secret was lost.'
        : 'After the key is shown once, copy the snippet into your agent’s MCP settings and reload it.',
      state: connectState,
    },
  ]
}
