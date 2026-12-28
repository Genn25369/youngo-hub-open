#!/usr/bin/env node
// Backfill structured call-to-action fields on published call announcements.
//
// Some call posts keep their deadline and application link only in the post
// text. This copies them into payload.ctaDeadlineAt, payload.ctaUrl and
// payload.ctaLabel on the live publication (and its published revision), so
// Action points and reminders can read them.
//
//   node --import tsx scripts/admin/backfill-call-deadlines.mjs            # dry run (default)
//   node --import tsx scripts/admin/backfill-call-deadlines.mjs --yes      # apply, writes a rollback file
//   node --import tsx scripts/admin/backfill-call-deadlines.mjs --rollback <file>          # dry run of rollback
//   node --import tsx scripts/admin/backfill-call-deadlines.mjs --rollback <file> --yes    # restore
//
// Options: --rollback-file <path> to choose where the rollback file is written.
// Only fills fields that are empty. Never overwrites an existing value.
import fs from 'node:fs'
import pg from 'pg'
import {
  deadlineFromText,
  applyLinkFromText,
  isCallAnnouncement,
} from '../../server/lib/actionPoints.js'

const args = process.argv.slice(2)
const yes = args.includes('--yes')
const rollbackIndex = args.indexOf('--rollback')
const rollbackPath = rollbackIndex >= 0 ? args[rollbackIndex + 1] : null
const outIndex = args.indexOf('--rollback-file')
const outPath =
  outIndex >= 0
    ? args[outIndex + 1]
    : 'backfill-call-deadlines-rollback-' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '.json'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required.')
  process.exit(2)
}

const FIELDS = ['ctaDeadlineAt', 'ctaUrl', 'ctaLabel']
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()

function pick(payload) {
  return Object.fromEntries(FIELDS.map((f) => [f, payload?.[f] ?? null]))
}

try {
  const db = (await client.query('SELECT current_database() AS db')).rows[0].db
  console.log('Database:', db)
  if (rollbackPath) {
    const saved = JSON.parse(fs.readFileSync(rollbackPath, 'utf8'))
    console.log(yes ? 'ROLLBACK (apply)' : 'ROLLBACK (dry run)')
    await client.query('BEGIN')
    for (const row of saved.rows) {
      const cur = (
        await client.query(
          "SELECT payload, revision_id FROM hub_content_publications WHERE content_type='announcement' AND content_key=$1 FOR UPDATE",
          [row.contentKey],
        )
      ).rows[0]
      if (!cur) {
        console.log('skip (missing):', row.contentKey)
        continue
      }
      const next = { ...cur.payload }
      for (const f of FIELDS) {
        // Only undo fields that still hold what the backfill wrote.
        if ((cur.payload?.[f] ?? null) === (row.after[f] ?? null)) {
          if (row.before[f] === null || row.before[f] === undefined)
            delete next[f]
          else next[f] = row.before[f]
        } else {
          console.log(
            '  changed since backfill, left alone:',
            row.contentKey,
            f,
          )
        }
      }
      console.log(
        row.contentKey,
        JSON.stringify(pick(cur.payload)),
        '->',
        JSON.stringify(pick(next)),
      )
      if (yes) {
        await client.query(
          "UPDATE hub_content_publications SET payload=$2 WHERE content_type='announcement' AND content_key=$1",
          [row.contentKey, next],
        )
        if (cur.revision_id) {
          const rev = (
            await client.query(
              'SELECT payload FROM hub_content_revisions WHERE id=$1 FOR UPDATE',
              [cur.revision_id],
            )
          ).rows[0]
          if (rev) {
            const rnext = { ...rev.payload }
            for (const f of FIELDS) {
              if ((rev.payload?.[f] ?? null) === (row.after[f] ?? null)) {
                if (row.before[f] === null || row.before[f] === undefined)
                  delete rnext[f]
                else rnext[f] = row.before[f]
              }
            }
            await client.query(
              'UPDATE hub_content_revisions SET payload=$2 WHERE id=$1',
              [cur.revision_id, rnext],
            )
          }
        }
      }
    }
    await client.query(yes ? 'COMMIT' : 'ROLLBACK')
    console.log(
      yes ? 'Rollback applied.' : 'Dry run only. Add --yes to restore.',
    )
  } else {
    const { rows } = await client.query(
      "SELECT content_key, revision_id, payload FROM hub_content_publications WHERE content_type='announcement' AND status='published' ORDER BY content_key",
    )
    const changes = []
    for (const row of rows) {
      const p = row.payload || {}
      const a = { slug: row.content_key, title: p.title, body: p.body }
      if (!isCallAnnouncement(a)) continue
      const before = pick(p)
      const after = { ...before }
      const notes = []
      if (!p.ctaDeadlineAt) {
        const d = deadlineFromText(p.body)
        if (d) after.ctaDeadlineAt = d
        else notes.push('no deadline found in text')
      }
      if (!p.ctaUrl) {
        const u = applyLinkFromText(p.body)
        if (u) {
          after.ctaUrl = u
          if (!p.ctaLabel) after.ctaLabel = 'Apply'
        } else notes.push('no application link found in text')
      }
      const changed = FIELDS.some(
        (f) => (before[f] ?? null) !== (after[f] ?? null),
      )
      console.log(
        (changed ? 'CHANGE ' : 'keep   ') + row.content_key,
        JSON.stringify(before),
        changed ? '-> ' + JSON.stringify(after) : '',
        notes.length ? '(' + notes.join('; ') + ')' : '',
      )
      if (changed)
        changes.push({
          contentKey: row.content_key,
          revisionId: row.revision_id,
          before,
          after,
        })
    }
    console.log(changes.length + ' row(s) would change.')
    if (!yes) {
      console.log('Dry run only. Add --yes to apply.')
    } else if (changes.length) {
      await client.query('BEGIN')
      for (const c of changes) {
        const cur = (
          await client.query(
            "SELECT payload FROM hub_content_publications WHERE content_type='announcement' AND content_key=$1 FOR UPDATE",
            [c.contentKey],
          )
        ).rows[0]
        const next = { ...cur.payload }
        for (const f of FIELDS)
          if ((c.before[f] ?? null) !== (c.after[f] ?? null))
            next[f] = c.after[f]
        await client.query(
          "UPDATE hub_content_publications SET payload=$2 WHERE content_type='announcement' AND content_key=$1",
          [c.contentKey, next],
        )
        if (c.revisionId) {
          const rev = (
            await client.query(
              'SELECT payload FROM hub_content_revisions WHERE id=$1 FOR UPDATE',
              [c.revisionId],
            )
          ).rows[0]
          if (rev) {
            const rnext = { ...rev.payload }
            for (const f of FIELDS)
              if (
                !rev.payload?.[f] &&
                (c.before[f] ?? null) !== (c.after[f] ?? null)
              )
                rnext[f] = c.after[f]
            await client.query(
              'UPDATE hub_content_revisions SET payload=$2 WHERE id=$1',
              [c.revisionId, rnext],
            )
          }
        }
      }
      fs.writeFileSync(
        outPath,
        JSON.stringify(
          { database: db, createdAt: new Date().toISOString(), rows: changes },
          null,
          2,
        ),
      )
      await client.query('COMMIT')
      console.log('Applied. Rollback file:', outPath)
    }
  }
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error(error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
