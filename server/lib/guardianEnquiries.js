import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { getPool } from './db.js'
import { readJson, writeJson } from './jsonFile.js'
import {
  retentionCutoff,
  validateGuardianEnquiry,
} from '../../shared/guardianEnquiry.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const enquiriesPath = path.join(here, '../../data/guardian-enquiries.json')

function publicEnquiry(row) {
  if (!row) return null
  return {
    id: row.id,
    guardianName: row.guardian_name ?? row.guardianName,
    guardianEmail: row.guardian_email ?? row.guardianEmail,
    relationship: row.relationship,
    consentStatement: row.consent_statement ?? row.consentStatement,
    consentedAt: row.consented_at ?? row.consentedAt,
    createdAt: row.created_at ?? row.createdAt,
  }
}

function expired(row, now = new Date()) {
  const created = new Date(row.created_at ?? row.createdAt ?? 0)
  return Number.isNaN(created.getTime()) || created < retentionCutoff(now)
}

export async function purgeExpiredGuardianEnquiries(client = null) {
  const pool = client || getPool()
  const cutoff = retentionCutoff()
  if (pool) {
    await pool.query('DELETE FROM guardian_enquiries WHERE created_at < $1', [
      cutoff.toISOString(),
    ])
    return
  }
  const list = readJson(enquiriesPath, [])
  const kept = list.filter((row) => !expired(row))
  if (kept.length !== list.length) writeJson(enquiriesPath, kept)
}

export async function createGuardianEnquiry(data) {
  await purgeExpiredGuardianEnquiries()
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `INSERT INTO guardian_enquiries (
        guardian_name, guardian_email, relationship, consent_statement, consented_at
      ) VALUES ($1,$2,$3,$4,$5)
      RETURNING id, guardian_name, guardian_email, relationship,
        consent_statement, consented_at, created_at`,
      [
        data.guardianName,
        data.guardianEmail,
        data.relationship,
        data.consentStatement,
        data.consentedAt,
      ],
    )
    return publicEnquiry(rows[0])
  }

  const row = {
    id: randomUUID(),
    guardian_name: data.guardianName,
    guardian_email: data.guardianEmail,
    relationship: data.relationship,
    consent_statement: data.consentStatement,
    consented_at: data.consentedAt,
    created_at: new Date().toISOString(),
  }
  const list = readJson(enquiriesPath, [])
  list.push(row)
  writeJson(enquiriesPath, list)
  return publicEnquiry(row)
}

export async function listOpenGuardianEnquiries() {
  await purgeExpiredGuardianEnquiries()
  const pool = getPool()
  if (pool) {
    const { rows } = await pool.query(
      `SELECT id, guardian_name, guardian_email, relationship,
        consent_statement, consented_at, created_at
       FROM guardian_enquiries
       ORDER BY created_at ASC`,
    )
    return rows.map(publicEnquiry)
  }
  return readJson(enquiriesPath, [])
    .filter((row) => !expired(row))
    .sort((a, b) =>
      String(a.created_at || '').localeCompare(String(b.created_at || '')),
    )
    .map(publicEnquiry)
}

export async function closeGuardianEnquiry(id) {
  const enquiryId = String(id || '').trim()
  if (!enquiryId) return false
  await purgeExpiredGuardianEnquiries()
  const pool = getPool()
  if (pool) {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM guardian_enquiries WHERE id = $1',
        [enquiryId],
      )
      return rowCount > 0
    } catch (error) {
      if (error.code === '22P02') return false
      throw error
    }
  }
  const list = readJson(enquiriesPath, [])
  const next = list.filter((row) => row.id !== enquiryId)
  if (next.length === list.length) return false
  writeJson(enquiriesPath, next)
  return true
}

export { validateGuardianEnquiry }
