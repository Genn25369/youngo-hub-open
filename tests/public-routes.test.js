import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { publicRouter } from '../server/routes/public.js'
import { icsRouter } from '../server/routes/ics.js'
import { compareGroupsByActivity } from '../shared/groupActivity.js'

async function withServer(run) {
  const app = express()
  app.use(express.json())
  app.use('/api', publicRouter)
  app.use('/ics', icsRouter)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address()
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    )
  }
}

test('anonymous JSON routes omit private meeting and WG channel links', async () => {
  await withServer(async (origin) => {
    const events = await fetch(`${origin}/api/events`).then((res) => res.json())
    assert.ok(events.items.length > 0)
    assert.ok(
      events.items.every((event) => !Object.hasOwn(event, 'meetingUrl')),
    )

    const groups = await fetch(`${origin}/api/groups`).then((res) => res.json())
    assert.ok(groups.items.length > 0)
    assert.ok(
      groups.items.every(
        (group) =>
          !Object.hasOwn(group, 'whatsappUrl') &&
          !Object.hasOwn(group, 'groupUrl') &&
          !Object.hasOwn(group, 'driveUrl'),
      ),
    )
    assert.ok(
      groups.items.every(
        (group) =>
          group.activity &&
          typeof group.activity === 'object' &&
          'latestActivityAt' in group.activity &&
          'nextSubmissionAt' in group.activity,
      ),
    )
    const sortedSlugs = [...groups.items]
      .sort(compareGroupsByActivity)
      .map((group) => group.slug)
    assert.deepEqual(
      groups.items.map((group) => group.slug),
      sortedSlugs,
    )
  })
})

test('anonymous ICS routes omit private meeting URLs', async () => {
  await withServer(async (origin) => {
    const calendar = await fetch(`${origin}/ics/all.ics`).then((res) =>
      res.text(),
    )
    assert.doesNotMatch(calendar, /https?:\/\/(?:meet|zoom|teams)\./i)
    assert.doesNotMatch(calendar, /^URL:/m)
  })
})

test('calendar list, detail and download share the public filing instant and UID', async () => {
  await withServer(async (origin) => {
    const slug = 'finance-work-programme-portal-close-2027'
    const { items } = await fetch(origin + '/api/events?type=all').then((r) =>
      r.json(),
    )
    assert.ok(items.every((e) => !Object.hasOwn(e, 'meetingUrl')))
    assert.equal(items.filter((e) => e.slug === slug).length, 1)
    const entry = items.find((e) => e.slug === slug)
    assert.equal(entry.startsAt, '2027-02-27T23:00:00.000Z')
    assert.equal(entry.type, 'deadline')
    assert.deepEqual(
      await fetch(origin + '/api/events/' + slug).then((r) => r.json()),
      entry,
    )
    const calendar = await fetch(origin + '/ics/event/' + slug + '.ics').then(
      (r) => r.text(),
    )
    assert.ok(calendar.includes('UID:' + slug + '@youngohub'))
    assert.match(calendar, /DTSTART:20270227T230000Z/)
    assert.doesNotMatch(calendar, /DTEND:|LOCATION:/)
    assert.deepEqual(
      items.filter((e) => e.filingSlug === slug).map((e) => e.label),
      ['Draft due', 'Sign-off', 'Portal closes'],
    )
    assert.ok(!items.some((e) => e.filingSlug === 'ace-action-plan-sb66'))
  })
})
