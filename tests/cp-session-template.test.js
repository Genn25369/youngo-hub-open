import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { QA_GROUP } from '../shared/cpSessions.js'
import { parseSessionText } from '../shared/sessionLayout.js'

const future = (days) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

test(
  'template sessions render the same fields on the event, announcement and email, and old sessions still work',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    process.env.SMTP_HOST = process.env.SMTP_HOST || 'smtp.invalid'
    process.env.EMAIL_FROM = process.env.EMAIL_FROM || 'hub@example.org'
    const { getPool } = await import('../server/lib/db.js')
    const { createSession } = await import('../server/lib/accounts.js')
    const { createApp } = await import('../server/app.js')
    const { initializeContentWorkflow } =
      await import('../server/lib/contentWorkflow.js')
    const pool = getPool()
    const cp = randomUUID(),
      member = randomUUID(),
      groupMember = randomUUID()
    const actors = [cp, member, groupMember]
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
        'SELECT id,event_slug,announcement_slug FROM cp_sessions WHERE created_by=ANY($1::uuid[])',
        [actors],
      )
      const slugs = rows.flatMap((r) => [r.event_slug, r.announcement_slug])
      const ids = rows.map((r) => r.id)
      await pool.query(
        'DELETE FROM event_notification_jobs WHERE event_slug=ANY($1::text[])',
        [slugs],
      )
      await pool.query(
        "DELETE FROM notification_outbox WHERE source_type='cp_session' AND source_id=ANY($1::text[])",
        [ids],
      )
      await pool.query('DELETE FROM cp_sessions WHERE id=ANY($1::uuid[])', [
        ids,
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
        'DELETE FROM governance_audit WHERE actor_id=ANY($1::uuid[])',
        [actors],
      )
      await pool.query('DELETE FROM hub_accounts WHERE id=ANY($1::uuid[])', [
        actors,
      ])
      await initializeContentWorkflow()
      await pool.end()
    })
    const roles = {
      [cp]: ['wg_contact', []],
      [member]: ['member', []],
      [groupMember]: ['member', [wg]],
    }
    for (const id of actors) {
      const [role, interests] = roles[id]
      await pool.query(
        `INSERT INTO hub_accounts(id,email,password_hash,password_salt,name,entity_type,membership_track,country,membership_policy_version,role,member_status,hub_access_status,membership_status,constituency_work_status,course_passed_at,email_verified_at,wg_interests)
         VALUES($1,$2,'unused','unused','Template test','individual','constituency_work','Kenya','test',$3,'verified','active','active','active',now(),now(),$4)`,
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
      "INSERT INTO account_assignments(account_id,scope_type,scope_id,role) VALUES($1,'working_group',$2,'contact')",
      [cp, wg],
    )
    async function call(actor, path, body, expected = 200) {
      const response = await fetch(`${origin}/api${path}`, {
        method: body ? 'POST' : 'GET',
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
        `${path}: ${JSON.stringify(data).slice(0, 500)}`,
      )
      return data
    }
    const layout = {
      template: 'energy',
      hook: '🎬 A hook line',
      intro: 'A short intro about the session.',
      agenda: [
        { emoji: '⚡', text: 'First point' },
        { emoji: '', text: 'Second point' },
      ],
      closing: 'See you there!',
      signOff: '',
    }
    const base = {
      title: 'Template QA session',
      date: future(3),
      time: '16:00',
      timeZone: 'UTC',
      durationMinutes: 90,
      registerUrl: 'https://zoom.us/meeting/register/template-qa',
    }

    // Preview is for Contact Points of the group only and sends nothing.
    await call(
      member,
      `/member/cp/${wg}/sessions/preview`,
      { ...base, layout },
      403,
    )
    const preview = await call(cp, `/member/cp/${wg}/sessions/preview`, {
      ...base,
      layout,
      description: 'Extra line.',
    })
    assert.match(preview.email.html, /First point/)
    assert.match(preview.email.html, /Register to join/)
    assert.match(preview.eventText, /^🎬 A hook line/)
    assert.match(preview.announcementText, /UTC \(23:00 ICT/)
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int n FROM cp_sessions WHERE created_by=$1',
          [cp],
        )
      ).rows[0].n,
      0,
    )

    // A template session publishes one set of fields everywhere.
    const created = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      { ...base, layout, description: 'Extra line.' },
      201,
    )
    const session = created.session
    assert.equal(
      session.layout.signOff,
      '— YOUNGO Hub QA (test only) Working Group',
    )
    const event = await call(null, `/events/${session.eventSlug}`)
    const parsed = parseSessionText(event.description)
    assert.equal(parsed.rich, true)
    assert.deepEqual(
      parsed.blocks.map((b) => b.type),
      ['hook', 'para', 'agenda', 'para', 'para', 'signoff'],
    )
    assert.ok(
      !/UTC/.test(event.description),
      'event page keeps its own date card',
    )
    const pub = await pool.query(
      "SELECT payload FROM hub_content_publications WHERE content_type='announcement' AND content_key=$1",
      [session.announcementSlug],
    )
    const announcement = pub.rows[0].payload
    assert.equal(announcement.ctaLabel, 'Register to join')
    assert.match(announcement.body, /UTC \(\d\d:\d\d ICT\)/)
    assert.ok(
      parseSessionText(announcement.body).blocks.some((b) => b.type === 'when'),
    )
    const outbox = await pool.query(
      "SELECT payload FROM notification_outbox WHERE source_type='cp_session' AND source_id=$1",
      [session.id],
    )
    assert.equal(outbox.rows[0].payload.hook, '🎬 A hook line')
    assert.equal(outbox.rows[0].payload.agenda.length, 2)
    assert.equal(outbox.rows[0].payload.closing, 'See you there!')

    // Editing the fields republishes the same text.
    const response = await fetch(
      `${origin}/api/member/cp/${wg}/sessions/${session.id}`,
      {
        method: 'PATCH',
        headers: {
          'x-session-token': tokens[cp],
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          ...base,
          layout: { ...layout, hook: '🎬 A new hook' },
          description: 'Extra line.',
          version: session.version,
        }),
      },
    )
    assert.equal(response.status, 200)
    assert.match(
      (await call(null, `/events/${session.eventSlug}`)).description,
      /^🎬 A new hook/,
    )

    // A session without the template fields still renders and mails fine.
    const legacy = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      { ...base, title: 'Legacy style session', description: 'Just text.' },
      201,
    )
    assert.equal(legacy.session.layout, null)
    const legacyEvent = await call(null, `/events/${legacy.session.eventSlug}`)
    assert.equal(legacyEvent.description, 'Just text.')
    assert.equal(parseSessionText(legacyEvent.description).rich, false)

    // Invalid fields come back as field errors.
    const bad = await call(
      cp,
      `/member/cp/${wg}/sessions`,
      { ...base, layout: { ...layout, agenda: [{ emoji: 'zz', text: 'x' }] } },
      400,
    )
    assert.ok(bad.error.fields.agenda)
  },
)
