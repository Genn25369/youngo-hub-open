// Taskforces: campaigns of joinable workstreams, and "joined via Hub" records.
// Public views carry counts only, never names. Names are for admins.
import { getPool, hasDb } from './db.js'
import {
  isTaskforceKey,
  taskforceMembersCsv,
} from '../../shared/taskforceModel.js'

export class TaskforceError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function missingTables(error) {
  // 42P01 undefined_table: migration 069 not applied yet. Behave as "no taskforces".
  return error?.code === '42P01'
}

function iso(value) {
  return value ? new Date(value).toISOString() : null
}

function subItems(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((item) => item && typeof item.label === 'string')
    .map((item) => ({ label: item.label, url: item.url || null }))
}

/**
 * Campaigns attached to cards, keyed by card slug, with public join counts.
 * viewerId (optional) adds the viewer's own joined state.
 */
export async function taskforcesForCards(viewerId = null) {
  if (!hasDb()) return {}
  const pool = getPool()
  try {
    const { rows } = await pool.query(
      `SELECT c.key AS campaign_key, c.title AS campaign_title, c.card_slug,
              c.status AS campaign_status, c.show_counts,
              t.key, t.source_stream_id, t.title, t.description, t.sub_items,
              t.join_url, t.join_label, t.icon, t.status, t.position,
              (SELECT count(*)::int FROM taskforce_memberships m
                 JOIN hub_accounts a ON a.id = m.account_id
                WHERE m.taskforce_id = t.id AND m.left_at IS NULL) AS joined_count,
              EXISTS (SELECT 1 FROM taskforce_memberships m
                       WHERE m.taskforce_id = t.id AND m.account_id = $1
                         AND m.left_at IS NULL) AS viewer_joined
         FROM taskforce_campaigns c
         JOIN taskforces t ON t.campaign_id = c.id
        WHERE c.card_slug IS NOT NULL
        ORDER BY c.key, t.position, t.title`,
      [viewerId],
    )
    const cards = {}
    for (const row of rows) {
      const card = (cards[row.card_slug] ||= {
        campaignKey: row.campaign_key,
        title: row.campaign_title,
        status: row.campaign_status,
        showCounts: row.show_counts,
        taskforces: [],
      })
      card.taskforces.push({
        key: row.key,
        streamId: row.source_stream_id,
        title: row.title,
        description: row.description,
        subItems: subItems(row.sub_items),
        joinUrl: row.join_url,
        joinLabel: row.join_label,
        icon: row.icon,
        status: row.campaign_status === 'closed' ? 'closed' : row.status,
        joinedCount: row.show_counts ? row.joined_count : null,
        ...(viewerId ? { joined: row.viewer_joined } : {}),
      })
    }
    return cards
  } catch (error) {
    if (missingTables(error)) return {}
    throw error
  }
}

async function loadTaskforce(client, key) {
  if (!isTaskforceKey(key))
    throw new TaskforceError(404, 'not_found', 'No such taskforce.')
  const { rows } = await client.query(
    `SELECT t.id, t.key, t.title, t.status, t.join_url, c.status AS campaign_status,
            c.key AS campaign_key, c.show_counts
       FROM taskforces t JOIN taskforce_campaigns c ON c.id = t.campaign_id
      WHERE t.key = $1`,
    [key],
  )
  if (!rows[0]) throw new TaskforceError(404, 'not_found', 'No such taskforce.')
  return rows[0]
}

async function countActive(client, taskforceId) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS n FROM taskforce_memberships
      WHERE taskforce_id = $1 AND left_at IS NULL`,
    [taskforceId],
  )
  return rows[0].n
}

/** Record "joined via Hub". Idempotent per member and taskforce. */
export async function joinTaskforce(
  accountId,
  key,
  { source = 'hub_join' } = {},
) {
  const pool = getPool()
  const tf = await loadTaskforce(pool, key)
  if (tf.status === 'closed' || tf.campaign_status === 'closed')
    throw new TaskforceError(409, 'closed', 'This taskforce is closed.')
  const src = source === 'hub_confirm' ? 'hub_confirm' : 'hub_join'
  await pool.query(
    `INSERT INTO taskforce_memberships (taskforce_id, account_id, source)
     VALUES ($1, $2, $3)
     ON CONFLICT (taskforce_id, account_id) DO UPDATE
       SET joined_at = CASE WHEN taskforce_memberships.left_at IS NULL
                            THEN taskforce_memberships.joined_at ELSE now() END,
           source = CASE WHEN taskforce_memberships.left_at IS NULL
                         THEN taskforce_memberships.source ELSE EXCLUDED.source END,
           left_at = NULL,
           updated_at = now()`,
    [tf.id, accountId, src],
  )
  return {
    key: tf.key,
    joined: true,
    joinUrl: tf.join_url,
    joinedCount: tf.show_counts ? await countActive(pool, tf.id) : null,
  }
}

/** Mark "I left". Idempotent; does nothing if the member never joined. */
export async function leaveTaskforce(accountId, key) {
  const pool = getPool()
  const tf = await loadTaskforce(pool, key)
  await pool.query(
    `UPDATE taskforce_memberships SET left_at = now(), updated_at = now()
      WHERE taskforce_id = $1 AND account_id = $2 AND left_at IS NULL`,
    [tf.id, accountId],
  )
  return {
    key: tf.key,
    joined: false,
    joinedCount: tf.show_counts ? await countActive(pool, tf.id) : null,
  }
}

/** The member's own taskforces (active and left). */
export async function myTaskforces(accountId) {
  if (!hasDb()) return []
  try {
    const { rows } = await getPool().query(
      `SELECT t.key, t.title, t.status, t.join_url, c.key AS campaign_key,
              c.title AS campaign_title, c.card_slug, m.joined_at, m.left_at, m.source
         FROM taskforce_memberships m
         JOIN taskforces t ON t.id = m.taskforce_id
         JOIN taskforce_campaigns c ON c.id = t.campaign_id
        WHERE m.account_id = $1
        ORDER BY m.left_at IS NOT NULL, c.title, t.position`,
      [accountId],
    )
    return rows.map((r) => ({
      key: r.key,
      title: r.title,
      status: r.status,
      joinUrl: r.join_url,
      campaignKey: r.campaign_key,
      campaignTitle: r.campaign_title,
      cardSlug: r.card_slug,
      joinedAt: iso(r.joined_at),
      leftAt: iso(r.left_at),
      source: r.source,
    }))
  } catch (error) {
    if (missingTables(error)) return []
    throw error
  }
}

/** Admin overview: every campaign and taskforce with counts. */
export async function adminTaskforceOverview() {
  const { rows } = await getPool().query(
    `SELECT c.key AS campaign_key, c.title AS campaign_title, c.card_slug,
            c.status AS campaign_status,
            t.key, t.title, t.status, t.join_url, t.position,
            count(m.account_id) FILTER (WHERE m.left_at IS NULL)::int AS active_count,
            count(m.account_id) FILTER (WHERE m.left_at IS NOT NULL)::int AS left_count,
            max(m.joined_at) FILTER (WHERE m.left_at IS NULL) AS last_joined_at
       FROM taskforce_campaigns c
       LEFT JOIN taskforces t ON t.campaign_id = c.id
       LEFT JOIN taskforce_memberships m ON m.taskforce_id = t.id
      GROUP BY c.id, t.id
      ORDER BY c.title, t.position, t.title`,
  )
  const campaigns = new Map()
  for (const r of rows) {
    const c = campaigns.get(r.campaign_key) || {
      key: r.campaign_key,
      title: r.campaign_title,
      cardSlug: r.card_slug,
      status: r.campaign_status,
      taskforces: [],
    }
    if (r.key)
      c.taskforces.push({
        key: r.key,
        title: r.title,
        status: r.status,
        joinUrl: r.join_url,
        activeCount: r.active_count,
        leftCount: r.left_count,
        lastJoinedAt: iso(r.last_joined_at),
      })
    campaigns.set(r.campaign_key, c)
  }
  return [...campaigns.values()]
}

/** Admin list of who joined, optionally one taskforce or campaign. */
export async function adminTaskforceMembers({
  taskforce,
  campaign,
  includeLeft = true,
} = {}) {
  const params = []
  const where = []
  if (taskforce) {
    if (!isTaskforceKey(taskforce))
      throw new TaskforceError(404, 'not_found', 'No such taskforce.')
    params.push(taskforce)
    where.push(`t.key = $${params.length}`)
  }
  if (campaign) {
    if (!isTaskforceKey(campaign))
      throw new TaskforceError(404, 'not_found', 'No such campaign.')
    params.push(campaign)
    where.push(`c.key = $${params.length}`)
  }
  if (!includeLeft) where.push('m.left_at IS NULL')
  const { rows } = await getPool().query(
    `SELECT c.key AS campaign_key, t.key AS taskforce_key, t.title AS taskforce_title,
            a.id AS account_id, COALESCE(NULLIF(p.display_name, ''), a.name) AS name,
            a.email, a.country, m.joined_at, m.left_at, m.source
       FROM taskforce_memberships m
       JOIN taskforces t ON t.id = m.taskforce_id
       JOIN taskforce_campaigns c ON c.id = t.campaign_id
       JOIN hub_accounts a ON a.id = m.account_id
       LEFT JOIN member_profiles p ON p.account_id = a.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY c.title, t.position, m.left_at IS NOT NULL, m.joined_at`,
    params,
  )
  return rows.map((r) => ({
    campaign_key: r.campaign_key,
    taskforce_key: r.taskforce_key,
    taskforce_title: r.taskforce_title,
    accountId: r.account_id,
    name: r.name,
    email: r.email,
    country: r.country,
    status: r.left_at ? 'left' : 'joined',
    joined_at: iso(r.joined_at),
    left_at: iso(r.left_at),
    source: r.source,
  }))
}

export async function adminTaskforceCsv(options) {
  const rows = await adminTaskforceMembers(options)
  const stamp = new Date().toISOString().slice(0, 10)
  const scope = options.taskforce || options.campaign || 'all'
  return {
    filename: `taskforce-joins-${scope}-${stamp}.csv`,
    body: taskforceMembersCsv(rows),
  }
}
