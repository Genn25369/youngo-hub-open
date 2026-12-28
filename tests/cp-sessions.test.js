import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  GROUP_EMAILS_PER_DAY,
  QA_GROUP,
  formatUtcRange,
  localHint,
  registerLinkStatus,
  validateSessionInput,
  zonedTimeToUtc,
} from '../shared/cpSessions.js'
import {
  plannedEventReminderJobs,
  remindableEvent,
} from '../server/lib/notifications/eventReminders.js'

test('register links publish directly only on allowlisted https hosts', () => {
  for (const url of [
    'https://us06web.zoom.us/meeting/register/abc',
    'https://form.jotform.com/000000000000001',
    'https://forms.gle/xyz',
    'https://docs.google.com/forms/d/e/abc/viewform',
    'https://meet.google.com/exa-mple-aaf',
    'https://teams.microsoft.com/l/meetup-join/x',
    'https://lu.ma/event',
    'https://www.eventbrite.com/e/123',
    'https://www.youngohub.org/calendar/x',
  ])
    assert.equal(registerLinkStatus(url).allowlisted, true, url)
  for (const url of [
    'https://docs.google.com/document/d/abc',
    'https://zoom.us.evil.example/register',
    'https://example.org/register',
    'https://notzoom.us/x',
  ]) {
    const status = registerLinkStatus(url)
    assert.equal(status.ok, true, url)
    assert.equal(status.allowlisted, false, url)
  }
  for (const url of [
    'http://zoom.us/x',
    'javascript:alert(1)',
    'https://user:pw@zoom.us/x',
    '',
  ])
    assert.equal(registerLinkStatus(url).ok, false, url)
})

test('session times convert from the chosen zone to UTC with a local hint', () => {
  assert.equal(
    zonedTimeToUtc('2026-12-06', '23:00', 'Asia/Bangkok'),
    '2026-12-06T16:00:00.000Z',
  )
  assert.equal(
    zonedTimeToUtc('2026-12-06', '16:00', 'UTC'),
    '2026-12-06T16:00:00.000Z',
  )
  // 02:30 does not exist in New York on the spring-forward day.
  assert.equal(zonedTimeToUtc('2027-03-14', '02:30', 'America/New_York'), null)
  assert.equal(
    formatUtcRange('2026-12-06T16:00:00.000Z', '2026-12-06T17:30:00.000Z'),
    'Sun 6 Dec 2026, 16:00–17:30 UTC',
  )
  assert.match(
    localHint('2026-12-06T16:00:00.000Z', 'Asia/Bangkok'),
    /^23:00 Bangkok time/,
  )
  const now = new Date('2026-12-03T00:00:00Z')
  const ok = validateSessionInput(
    {
      title: 'Energy debrief',
      date: '2026-12-06',
      time: '16:00',
      timeZone: 'UTC',
      durationMinutes: 90,
      registerUrl: 'https://example.org/x',
    },
    { now },
  )
  assert.equal(ok.ok, true)
  assert.equal(ok.value.endsAt, '2026-12-06T17:30:00.000Z')
  assert.equal(ok.value.linkAllowlisted, false)
  const past = validateSessionInput(
    { title: 'Too late', date: '2026-12-01', time: '10:00', registerUrl: '' },
    { now },
  )
  assert.equal(past.ok, false)
  assert.ok(past.errors.date)
  assert.ok(past.errors.registerUrl)
})

test('published working-group sessions get group-only reminders', () => {
  const item = {
    contentType: 'event',
    contentKey: 'energy-debrief-20261206',
    status: 'published',
    payload: {
      title: 'Energy debrief',
      type: 'wg_call',
      wg: 'energy',
      startsAt: '2026-12-06T16:00:00.000Z',
      endsAt: '2026-12-06T17:30:00.000Z',
      meetingUrl: 'https://zoom.us/x',
    },
  }
  assert.equal(remindableEvent(item), null)
  const event = remindableEvent(item, {
    wgSessions: new Map([['energy-debrief-20261206', 'energy']]),
  })
  assert.equal(event.audience, 'working_group')
  assert.equal(event.audienceWg, 'energy')
  const jobs = plannedEventReminderJobs(event, '2026-12-03T00:00:00Z')
  assert.deepEqual(
    jobs.map((job) => [job.kind, job.audience, job.audienceWg]),
    [
      ['tomorrow', 'working_group', 'energy'],
      ['one_hour', 'working_group', 'energy'],
      ['starting', 'working_group', 'energy'],
    ],
  )
  const everyone = remindableEvent(
    { ...item, payload: { ...item.payload, remindAllMembers: true } },
    { wgSessions: new Map([['energy-debrief-20261206', 'energy']]) },
  )
  assert.equal(everyone.audience, 'all_members')
})

test('posters are re-encoded to bounded JPEG without metadata', async () => {
  const sharp = (await import('sharp')).default
  const { preparePoster } = await import('../server/lib/media.js')
  const source = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: '#2a7' },
  })
    .withMetadata({ exif: { IFD0: { Copyright: 'secret-gps-owner' } } })
    .png()
    .toBuffer()
  const poster = await preparePoster(source, 'image/png')
  assert.equal(poster.width, 1600)
  const meta = await sharp(poster.bytes).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.equal(meta.exif, undefined)
  assert.equal(poster.bytes.includes(Buffer.from('secret-gps-owner')), false)
  await assert.rejects(preparePoster(source, 'image/gif'), { status: 415 })
  await assert.rejects(
    preparePoster(Buffer.from('not an image'), 'image/png'),
    {
      status: 400,
    },
  )
})

function futureDate(days) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

test(
  'Contact Points publish sessions for their own group, with staff gates, limits and reminders',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    process.env.SMTP_HOST = process.env.SMTP_HOST || 'smtp.invalid'
    process.env.EMAIL_FROM = process.env.EMAIL_FROM || 'hub@example.org'
    const { getPool } = await import('../server/lib/db.js')
    const { createSession } = await import('../server/lib/accounts.js')
    const { createApp } = await import('../server/app.js')
    const { initializeContentWorkflow: refreshLiveContent } =
      await import('../server/lib/contentWorkflow.js')
    const pool = getPool()
    const cp = randomUUID(),
      otherCp = randomUUID(),
      member = randomUUID(),
      groupMember = randomUUID(),
      publisher = randomUUID(),
      staff = randomUUID()
    const actors = [cp, otherCp, member, groupMember, publisher, staff]
    const wg = QA_GROUP.slug
    const server = createApp({ env: { NODE_ENV: 'test' } }).listen(
      0,
      '127.0.0.1',
    )
    await new Promise((resolve) => server.once('listening', resolve))
    const origin = `http://127.0.0.1:${server.address().port}`
    const tokens = {}
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve))
      const { rows } = await pool.query(
        'SELECT event_slug, announcement_slug, id FROM cp_sessions WHERE created_by=ANY($1::uuid[])',
        [actors],
      )
      const slugs = rows.flatMap((r) => [r.event_slug, r.announcement_slug])
      await pool.query(
        'DELETE FROM event_notification_jobs WHERE event_slug=ANY($1::text[])',
        [slugs],
      )
      await pool.query(
        "DELETE FROM notification_outbox WHERE source_type='cp_session' AND source_id=ANY($1::text[])",
        [rows.map((r) => r.id)],
      )
      await pool.query('DELETE FROM cp_sessions WHERE id=ANY($1::uuid[])', [
        rows.map((r) => r.id),
      ])
      await pool.query(
        'DELETE FROM hub_content_publications WHERE content_key=ANY($1::text[])',
        [slugs],
      )
      await pool.query(
        'DELETE FROM hub_content_revisions WHERE content_key=ANY($1::text[])',
        [slugs],
      )
      await pool.query(
        'DELETE FROM hub_media WHERE created_by=ANY($1::uuid[])',
        [actors],
      )
      await pool.query(
        'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
        [actors],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
        actors,
      ])
      await refreshLiveContent()
      await pool.end()
    })
    const roles = {
      [cp]: ['wg_contact', []],
      [otherCp]: ['wg_contact', []],
      [member]: ['member', []],
      [groupMember]: ['member', [wg]],
      [publisher]: ['member', []],
      [staff]: ['admin', []],
    }
    for (const id of actors) {
      const [role, interests] = roles[id]
      await pool.query(
        `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,role,member_status,hub_access_status,membership_status,constituency_work_status,course_passed_at,email_verified_at,wg_interests)
         VALUES($1,$2,'unused','unused','Session test','individual','constituency_work','Kenya','test',$3,'verified','active','active','active',now(),now(),$4)`,
        [id, `${id}@example.org`, role, interests],
      )
      if (interests.length)
        await pool.query(
          `INSERT INTO wg_workspace_progress(account_id,wg_slug,status,role_in_wg)
           SELECT $1, unnest($2::text[]), 'active', 'member' ON CONFLICT DO NOTHING`,
          [id, interests],
        )
      tokens[id] = (await createSession(id)).token
    }
    await pool.query(
      "INSERT INTO account_assignments(account_id,scope_type,scope_id,role) VALUES($1,'working_group',$2,'contact'),($3,'working_group','energy','contact'),($4,'working_group',$2,'session_publisher')",
      [cp, wg, otherCp, publisher],
    )
    async function call(actor, path, body, expected = 200, method) {
      const response = await fetch(`${origin}/api${path}`, {
        method: method || (body ? 'POST' : 'GET'),
        headers: {
          ...(actor ? { 'x-session-token': tokens[actor] } : {}),
          'content-type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      const data = await response.json()
      assert.equal(
        response.status,
        expected,
        `${method || (body ? 'POST' : 'GET')} ${path}: ${JSON.stringify(data).slice(0, 600)}`,
      )
      return data
    }
    const input = (overrides = {}) => ({
      title: `QA session ${randomUUID().slice(0, 6)}`,
      description: 'Test only.',
      date: futureDate(3),
      time: '16:00',
      timeZone: 'UTC',
      durationMinutes: 60,
      registerUrl: 'https://zoom.us/meeting/register/qa',
      ...overrides,
    })

    // Permissions: only this group's Contact Points can post.
    await call(null, `/member/cp/${wg}/sessions`, input(), 401)
    await call(member, `/member/cp/${wg}/sessions`, input(), 403)
    await call(groupMember, `/member/cp/${wg}/sessions`, input(), 403)
    await call(otherCp, `/member/cp/${wg}/sessions`, input(), 403)
    await call(cp, '/member/cp/energy/sessions', input(), 403)
    await call(cp, '/member/staff/sessions', null, 403)
    await call(cp, `/member/cp/${wg}/sessions`, { title: 'x' }, 400)

    // Poster upload, served publicly.
    const png = await (
      await import('sharp')
    )
      .default({
        create: { width: 800, height: 600, channels: 3, background: '#135' },
      })
      .png()
      .toBuffer()
    const upload = async (actor, expected) => {
      const response = await fetch(`${origin}/api/member/cp/${wg}/posters`, {
        method: 'POST',
        headers: {
          'x-session-token': tokens[actor],
          'content-type': 'image/png',
        },
        body: png,
      })
      assert.equal(response.status, expected)
      return response.json()
    }
    await upload(otherCp, 403)
    const { poster } = await upload(cp, 201)
    const served = await fetch(`${origin}${poster.url}`)
    assert.equal(served.status, 200)
    assert.equal(served.headers.get('content-type'), 'image/jpeg')

    // An allowlisted link publishes right away to the group.
    const first = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      input({ imageUrl: poster.url }),
      201,
    )
    assert.equal(first.session.imageUrl, poster.url)
    assert.equal(first.session.status, 'published')
    assert.equal(first.reach.members, 1)
    assert.equal(first.reach.inApp, 1)
    assert.equal(first.reach.emailQueued, 1)
    const event = await call(null, `/events/${first.session.eventSlug}`)
    assert.equal((event.item || event).wg?.slug || (event.item || event).wg, wg)
    const outbox = await pool.query(
      "SELECT template_key, category, payload FROM notification_outbox WHERE source_type='cp_session' AND source_id=$1",
      [first.session.id],
    )
    assert.equal(outbox.rows.length, 1)
    assert.equal(outbox.rows[0].template_key, 'wg_session')
    assert.equal(outbox.rows[0].category, 'group_mail')
    const inbox = await pool.query(
      "SELECT title FROM member_notifications WHERE account_id=$1 AND source_type='cp_session'",
      [groupMember],
    )
    assert.equal(inbox.rows.length, 1)
    // Hidden QA content stays out of public listings.
    const feed = await call(null, '/events')
    assert.equal(JSON.stringify(feed).includes(first.session.eventSlug), false)

    // Group-only reminders were scheduled.
    const jobs = async (slug) =>
      (
        await pool.query(
          'SELECT kind, status, audience, audience_wg, fire_at FROM event_notification_jobs WHERE event_slug=$1 ORDER BY fire_at',
          [slug],
        )
      ).rows
    let scheduled = await jobs(first.session.eventSlug)
    assert.deepEqual(
      scheduled.map((j) => [j.kind, j.status, j.audience, j.audience_wg]),
      [
        ['tomorrow', 'scheduled', 'working_group', wg],
        ['one_hour', 'scheduled', 'working_group', wg],
        ['starting', 'scheduled', 'working_group', wg],
      ],
    )

    // Editing the time reschedules the reminders.
    const moved = await call(
      cp,
      `/member/cp/${wg}/sessions/${first.session.id}`,
      {
        ...input(),
        title: first.session.title,
        date: futureDate(4),
        time: '09:30',
      },
      200,
      'PATCH',
    )
    assert.equal(moved.session.time, '09:30')
    scheduled = await jobs(first.session.eventSlug)
    assert.equal(
      new Date(scheduled[2].fire_at).toISOString(),
      moved.session.startsAt,
    )
    // A published session cannot switch to an unchecked link.
    await call(
      cp,
      `/member/cp/${wg}/sessions/${first.session.id}`,
      { ...input(), registerUrl: 'https://example.org/register' },
      400,
      'PATCH',
    )

    // Off-allowlist links wait for staff.
    const held = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      input({ registerUrl: 'https://example.org/register' }),
      201,
    )
    assert.equal(held.session.status, 'pending_review')
    await call(null, `/events/${held.session.eventSlug}`, null, 404)
    const queue = await call(staff, '/member/staff/sessions')
    assert.ok(queue.items.some((item) => item.id === held.session.id))
    await call(
      cp,
      `/member/staff/sessions/${held.session.id}/approve-link`,
      {},
      403,
    )
    const approved = await call(
      staff,
      `/member/staff/sessions/${held.session.id}/approve-link`,
      {},
    )
    assert.equal(approved.session.status, 'published')

    // Notify everyone needs a staff click.
    const wide = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      input({ notifyEveryone: true }),
      201,
    )
    assert.equal(wide.session.notifyEveryone, 'requested')
    assert.equal(
      (await jobs(wide.session.eventSlug))[0].audience,
      'working_group',
    )
    await call(
      staff,
      `/member/staff/sessions/${wide.session.id}/approve-everyone`,
      {},
    )
    assert.ok(
      (await jobs(wide.session.eventSlug)).every(
        (j) => j.audience === 'all_members' && j.status === 'scheduled',
      ),
    )

    // At most three group emails per group per 24 hours; the session still publishes.
    assert.equal(GROUP_EMAILS_PER_DAY, 3)
    const fourth = await call(cp, `/member/cp/${wg}/sessions`, input(), 201)
    assert.equal(fourth.session.status, 'published')
    assert.equal(fourth.reach.emailQueued, 0)
    assert.equal(fourth.reach.emailSkipped, 'rate_limited')
    assert.equal(fourth.reach.inApp, 1)

    // Cancel stops reminders and queued email and tells the group in-app.
    const cancelled = await call(
      cp,
      `/member/cp/${wg}/sessions/${first.session.id}/cancel`,
      { reason: 'Speaker unavailable' },
    )
    assert.equal(cancelled.session.status, 'cancelled')
    assert.ok(
      (await jobs(first.session.eventSlug)).every(
        (j) => j.status === 'cancelled',
      ),
    )
    const mail = await pool.query(
      "SELECT status FROM notification_outbox WHERE source_type='cp_session' AND source_id=$1",
      [first.session.id],
    )
    assert.equal(mail.rows[0].status, 'cancelled')
    await call(null, `/events/${first.session.eventSlug}`, null, 404)

    // Staff can take down any session; a reason is required.
    await call(
      staff,
      `/member/staff/sessions/${fourth.session.id}/take-down`,
      {},
      400,
    )
    const down = await call(
      staff,
      `/member/staff/sessions/${fourth.session.id}/take-down`,
      { reason: 'Test take-down' },
    )
    assert.equal(down.session.status, 'taken_down')

    // A sixth session in 24 hours is refused (two more fit).
    const cpOwn = await call(cp, `/member/cp/${wg}/sessions`, input(), 201)
    // A session publisher posts without review, for one group only, and
    // changes only their own sessions. No roster, activities or staff access.
    const own = await call(publisher, `/member/cp/${wg}/sessions`, input(), 201)
    assert.equal(own.session.status, 'published')
    await call(publisher, '/member/cp/energy/sessions', input(), 403)
    await call(publisher, `/member/cp/${wg}/members`, null, 403)
    await call(publisher, `/member/cp/${wg}/activities`, null, 403)
    await call(publisher, '/member/staff/sessions', null, 403)
    const listed = await call(publisher, `/member/cp/${wg}/sessions`)
    const editable = (id) => listed.items.find((s) => s.id === id)?.canEdit
    assert.equal(editable(own.session.id), true)
    assert.equal(editable(cpOwn.session.id), false)
    await call(
      publisher,
      `/member/cp/${wg}/sessions/${cpOwn.session.id}`,
      input(),
      403,
      'PATCH',
    )
    await call(
      publisher,
      `/member/cp/${wg}/sessions/${cpOwn.session.id}/cancel`,
      { reason: 'Not mine' },
      403,
    )
    await call(cp, `/member/cp/${wg}/sessions`, input(), 429)

    const audit = await pool.query(
      "SELECT DISTINCT action FROM governance_audit WHERE actor_id=ANY($1::uuid[]) AND action LIKE 'cp_session.%'",
      [actors],
    )
    const actions = audit.rows.map((r) => r.action)
    for (const action of [
      'cp_session.created',
      'cp_session.published',
      'cp_session.updated',
      'cp_session.held_for_link_review',
      'cp_session.link_approved',
      'cp_session.everyone_approved',
      'cp_session.cancelled',
      'cp_session.taken_down',
    ])
      assert.ok(actions.includes(action), action)
  },
)
