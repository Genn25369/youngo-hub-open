import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { getPool } from './db.js'
import {
  GYS_2026_PAGE,
  GYS_2027_CYCLE,
  GYS_2027_PAGE,
  GYS_LEGACY_ARCHIVE,
  assemblePublicGys,
  defaultPublicGys,
  validateGysPage,
  validateGysUpdate,
} from '../../shared/gysPage.js'

const file = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data/gys-public.json',
)

function readState() {
  try {
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    /* empty */
  }
  return {
    cycles: [
      {
        id: 'fixture-gys-2026',
        code: 'gys-2026',
        title: 'Global Youth Statement 2026',
        year: 2026,
        status: 'archived',
        page: GYS_2026_PAGE,
      },
      {
        id: 'fixture-gys-2027',
        code: GYS_2027_CYCLE.code,
        title: GYS_2027_CYCLE.title,
        year: 2027,
        status: 'planning',
        page: { ...GYS_2027_PAGE, archive: GYS_LEGACY_ARCHIVE },
      },
    ],
    updates: [],
  }
}

function writeState(data) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(data, null, 2))
}

function parsePage(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed
    } catch {
      /* empty */
    }
  }
  return {}
}

function publicUpdate(row) {
  if (!row) return null
  return {
    id: row.id,
    cycleId: row.cycle_id ?? row.cycleId,
    title: row.title,
    body: row.body,
    status: row.status,
    authorId: row.author_id ?? row.authorId ?? null,
    publishedAt: row.published_at ?? row.publishedAt ?? null,
    unpublishedAt: row.unpublished_at ?? row.unpublishedAt ?? null,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  }
}

function publicCycleRow(row) {
  if (!row) return null
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    year: row.year,
    status: row.status,
    opensAt: row.opens_at ?? row.opensAt ?? null,
    closesAt: row.closes_at ?? row.closesAt ?? null,
    page: parsePage(row.page),
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  }
}

export async function listGysCycles() {
  const pool = getPool()
  if (pool) {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM gys_cycles ORDER BY year DESC, created_at DESC`,
      )
      return rows.map(publicCycleRow)
    } catch (error) {
      if (error?.code === '42703') return []
      throw error
    }
  }
  return readState().cycles.map(publicCycleRow)
}

async function activeCycleFrom(cycles) {
  return (
    cycles.find((item) => item.status !== 'archived') ||
    cycles.sort((a, b) => b.year - a.year)[0] ||
    null
  )
}

export async function getPublicGys() {
  const pool = getPool()
  if (pool) {
    try {
      const cycles = await listGysCycles()
      if (!cycles.length) return defaultPublicGys()
      const current = await activeCycleFrom(cycles)
      const updates = current
        ? (
            await pool.query(
              `SELECT * FROM gys_updates WHERE cycle_id=$1 ORDER BY COALESCE(published_at, created_at) DESC`,
              [current.id],
            )
          ).rows.map(publicUpdate)
        : []
      const page = {
        ...(current?.page && Object.keys(current.page).length
          ? current.page
          : GYS_2027_PAGE),
      }
      if (!page.archive?.length) page.archive = GYS_LEGACY_ARCHIVE
      return assemblePublicGys({
        current: { ...current, page },
        archive: page.archive,
        updates,
      })
    } catch (error) {
      // Pre-migration databases still serve the built-in 2027 defaults.
      if (error?.code === '42P01' || error?.code === '42703')
        return defaultPublicGys()
      throw error
    }
  }
  const state = readState()
  const current = await activeCycleFrom(state.cycles.map(publicCycleRow))
  if (!current) return defaultPublicGys(state.updates)
  const updates = state.updates
    .filter((item) => item.cycleId === current.id)
    .map(publicUpdate)
  const page = {
    ...(current.page && Object.keys(current.page).length
      ? current.page
      : { ...GYS_2027_PAGE, archive: GYS_LEGACY_ARCHIVE }),
  }
  return assemblePublicGys({ current: { ...current, page }, updates })
}

export async function getGysPageWorkspace() {
  const cycles = await listGysCycles()
  const current = await activeCycleFrom(cycles)
  const publicGys = await getPublicGys()
  const pool = getPool()
  let updates = []
  if (current) {
    if (pool) {
      updates = (
        await pool.query(
          `SELECT * FROM gys_updates WHERE cycle_id=$1 ORDER BY created_at DESC`,
          [current.id],
        )
      ).rows.map(publicUpdate)
    } else {
      updates = readState()
        .updates.filter((item) => item.cycleId === current.id)
        .map(publicUpdate)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    }
  }
  return {
    publicGys,
    current,
    cycles,
    updates,
    page: publicGys.current,
  }
}

export async function saveGysPage({ page, actorId }) {
  const checked = validateGysPage(page)
  if (!checked.ok) {
    const error = new Error(Object.values(checked.errors)[0])
    error.code = 'validation'
    error.fields = checked.errors
    throw error
  }
  const pool = getPool()
  if (pool) {
    const current = await activeCycleFrom(await listGysCycles())
    if (!current) {
      const error = new Error('No active GYS cycle.')
      error.code = 'not_found'
      throw error
    }
    const before = current.page
    const { rows } = await pool.query(
      `UPDATE gys_cycles SET page=$2, title=COALESCE(NULLIF($3, ''), title), year=$4, updated_at=now()
       WHERE id=$1 RETURNING *`,
      [
        current.id,
        JSON.stringify(checked.value),
        checked.value.title,
        checked.value.year,
      ],
    )
    return { before, cycle: publicCycleRow(rows[0]) }
  }
  const state = readState()
  const current = await activeCycleFrom(state.cycles.map(publicCycleRow))
  if (!current) {
    const error = new Error('No active GYS cycle.')
    error.code = 'not_found'
    throw error
  }
  const before = current.page
  const row = state.cycles.find((item) => item.id === current.id)
  row.page = checked.value
  row.title = checked.value.title || row.title
  row.year = checked.value.year
  row.updatedAt = new Date().toISOString()
  row.updatedBy = actorId || null
  writeState(state)
  return { before, cycle: publicCycleRow(row) }
}

export async function createGysUpdate({ title, body, status, actorId }) {
  const checked = validateGysUpdate({
    title,
    body,
    status: status || 'published',
  })
  if (!checked.ok) {
    const error = new Error(Object.values(checked.errors)[0])
    error.code = 'validation'
    error.fields = checked.errors
    throw error
  }
  const now = new Date().toISOString()
  const publishedAt = checked.value.status === 'published' ? now : null
  const pool = getPool()
  if (pool) {
    const current = await activeCycleFrom(await listGysCycles())
    if (!current) {
      const error = new Error('No active GYS cycle.')
      error.code = 'not_found'
      throw error
    }
    const { rows } = await pool.query(
      `INSERT INTO gys_updates(cycle_id,title,body,status,author_id,published_at)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        current.id,
        checked.value.title,
        checked.value.body,
        checked.value.status,
        actorId || null,
        publishedAt,
      ],
    )
    return publicUpdate(rows[0])
  }
  const state = readState()
  const current = await activeCycleFrom(state.cycles.map(publicCycleRow))
  if (!current) {
    const error = new Error('No active GYS cycle.')
    error.code = 'not_found'
    throw error
  }
  const row = {
    id: randomUUID(),
    cycleId: current.id,
    title: checked.value.title,
    body: checked.value.body,
    status: checked.value.status,
    authorId: actorId || null,
    publishedAt,
    unpublishedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  state.updates.unshift(row)
  writeState(state)
  return publicUpdate(row)
}

export async function updateGysUpdate({ id, title, body, status, actorId }) {
  const existing = await loadUpdate(id)
  if (!existing) return null
  const checked = validateGysUpdate({
    title: title ?? existing.title,
    body: body ?? existing.body,
    status: status ?? existing.status,
  })
  if (!checked.ok) {
    const error = new Error(Object.values(checked.errors)[0])
    error.code = 'validation'
    error.fields = checked.errors
    throw error
  }
  const now = new Date().toISOString()
  let publishedAt = existing.publishedAt
  let unpublishedAt = existing.unpublishedAt
  if (checked.value.status === 'published' && existing.status !== 'published') {
    publishedAt = now
    unpublishedAt = null
  }
  if (
    checked.value.status === 'unpublished' &&
    existing.status === 'published'
  ) {
    unpublishedAt = now
  }
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `UPDATE gys_updates
          SET title=$2, body=$3, status=$4, published_at=$5, unpublished_at=$6, updated_at=now()
        WHERE id=$1 RETURNING *`,
      [
        id,
        checked.value.title,
        checked.value.body,
        checked.value.status,
        publishedAt,
        unpublishedAt,
      ],
    )
    return { before: existing, update: publicUpdate(rows[0]), actorId }
  }
  const state = readState()
  const row = state.updates.find((item) => item.id === id)
  if (!row) return null
  Object.assign(row, {
    title: checked.value.title,
    body: checked.value.body,
    status: checked.value.status,
    publishedAt,
    unpublishedAt,
    updatedAt: now,
  })
  writeState(state)
  return { before: existing, update: publicUpdate(row), actorId }
}

async function loadUpdate(id) {
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(`SELECT * FROM gys_updates WHERE id=$1`, [
      id,
    ])
    return publicUpdate(rows[0])
  }
  return publicUpdate(readState().updates.find((item) => item.id === id))
}

export { defaultPublicGys }
