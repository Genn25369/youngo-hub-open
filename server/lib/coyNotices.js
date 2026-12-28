import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool } from './db.js'
import { readJson, writeJson } from './jsonFile.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data',
)
const noticesPath = path.join(dataDir, 'coy-notices.json')
const MAX_NOTICES = 40

function publicNotice(row) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    authorId: row.author_id ?? row.authorId,
    createdAt: row.created_at ?? row.createdAt,
    channels: row.channels || [],
  }
}

export async function listCoyNotices({ limit = 12 } = {}) {
  const pool = getPool()
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT id, title, body, author_id, created_at, channels
           FROM coy_notices
          ORDER BY created_at DESC
          LIMIT $1`,
        [Math.min(Math.max(Number(limit) || 12, 1), MAX_NOTICES)],
      )
      return rows.map(publicNotice)
    } catch (error) {
      // Table may not exist yet on older databases; fall back to JSON.
      if (error?.code !== '42P01') throw error
    }
  }
  return readJson(noticesPath, [])
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, Math.min(Math.max(Number(limit) || 12, 1), MAX_NOTICES))
    .map(publicNotice)
}

export async function createCoyNotice({
  authorId,
  title,
  body,
  channels = [],
}) {
  const now = new Date().toISOString()
  const row = {
    id: randomUUID(),
    title: String(title || '')
      .trim()
      .slice(0, 160),
    body: String(body || '')
      .trim()
      .slice(0, 4000),
    authorId,
    createdAt: now,
    channels: [...new Set((channels || []).map(String))],
  }
  if (row.title.length < 4) {
    throw Object.assign(new Error('Give the announcement a title.'), {
      code: 'validation',
    })
  }
  if (row.body.length < 8) {
    throw Object.assign(new Error('Write a short announcement body.'), {
      code: 'validation',
    })
  }

  const pool = getPool()
  if (pool) {
    try {
      const { rows } = await pool.query(
        `INSERT INTO coy_notices(id, title, body, author_id, created_at, channels)
         VALUES ($1,$2,$3,$4,$5::timestamptz,$6::text[])
         RETURNING id, title, body, author_id, created_at, channels`,
        [row.id, row.title, row.body, authorId, now, row.channels],
      )
      return publicNotice(rows[0])
    } catch (error) {
      if (error?.code !== '42P01') throw error
    }
  }

  const list = readJson(noticesPath, [])
  list.unshift(row)
  writeJson(noticesPath, list.slice(0, MAX_NOTICES))
  return publicNotice(row)
}
