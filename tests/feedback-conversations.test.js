import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'
import { createSession } from '../server/lib/accounts.js'
import { rotateReporterToken } from '../server/lib/feedback.js'
import { setFeedbackMailerForTests } from '../server/lib/feedbackDelivery.js'
import { renderEmailTemplate } from '../server/lib/notifications/templates.js'
import { parseTicketRef } from '../shared/sectionFeedback.js'
import {
  buildAgentPrompt,
  fileHintsFor,
  maskPersonalData,
} from '../shared/feedbackPrompt.js'
import {
  FEEDBACK_TOOLS,
  HUB_CONTENT_TOOLS,
  callHubContentTool,
} from '../mcp-content/lib/client.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, 'data')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
const files = [
  'hub-accounts.json',
  'hub-sessions.json',
  'governance-audit.json',
  'feedback-tickets.json',
  'member-notifications.json',
  'push-outbox.json',
].map((name) => path.join(dataDir, name))

function account(id, overrides = {}) {
  return {
    id,
    email: `${id}@example.org`,
    password_hash: 'hash',
    password_salt: 'salt',
    name: id,
    entity_type: 'individual',
    membership_track: 'network',
    country: 'Kenya',
    member_status: 'verified',
    hub_access_status: 'active',
    membership_status: 'active',
    role: 'member',
    team_roles: [],
    wg_interests: [],
    course_passed_at: '2026-01-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// Email is "configured" for these tests, but the SMTP sender is replaced by a
// recorder, so nothing leaves the process.
const EMAIL_ENV = {
  SMTP_HOST: 'smtp.test.invalid',
  EMAIL_FROM: 'contact@youngohub.org',
  EMAIL_ENABLED: 'true',
}

async function withApp(accounts, run) {
  mkdirSync(dataDir, { recursive: true })
  const backups = new Map(
    files.map((file) => [
      file,
      existsSync(file) ? readFileSync(file, 'utf8') : null,
    ]),
  )
  for (const file of files) writeFileSync(file, '[]')
  writeFileSync(
    path.join(dataDir, 'hub-accounts.json'),
    JSON.stringify(accounts),
  )
  const savedEnv = Object.fromEntries(
    Object.keys(EMAIL_ENV).map((key) => [key, process.env[key]]),
  )
  Object.assign(process.env, EMAIL_ENV)
  const sent = []
  setFeedbackMailerForTests(async (message) => {
    sent.push(message)
    return { messageId: `test-${sent.length}` }
  })
  const server = createApp({ env: { NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    await run(origin, sent)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    setFeedbackMailerForTests(null)
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    for (const [file, content] of backups) {
      if (content == null) rmSync(file, { force: true })
      else writeFileSync(file, content)
    }
  }
}

function call(origin, token) {
  return async (method, url, body) => {
    const res = await fetch(`${origin}${url}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { 'x-session-token': token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: res.status, data: await res.json().catch(() => ({})) }
  }
}

const valid = {
  type: 'improvement',
  text: 'Working group pages should say when channels are paused after COP.',
  pageId: 'groups',
  pageTitle: 'Working groups',
  sectionId: 'participation-learning',
  sectionTitle: 'Participation & learning',
  route: '/groups',
  links: ['https://drive.google.com/file/d/abc/view'],
}

const notificationsOf = async (as) => {
  const inbox = await as('GET', '/api/member/notifications')
  return inbox.data.items || inbox.data.notifications || []
}

test('ticket references parse in the forms people type', () => {
  assert.equal(parseTicketRef('FB-0005'), 5)
  assert.equal(parseTicketRef('fb5'), 5)
  assert.equal(parseTicketRef('12'), 12)
  assert.equal(parseTicketRef('FB-0'), null)
  assert.equal(parseTicketRef('5; DROP TABLE'), null)
})

test('agent prompt is self-contained and carries no personal data', () => {
  const ticket = {
    id: '6f1c1d36-2a0a-4e36-9c38-8c7c1b1e0a05',
    ref: 'FB-0005',
    ticketNumber: 5,
    kind: 'improvement',
    severity: 'normal',
    status: 'new',
    pageId: 'groups',
    pageTitle: 'Working groups',
    sectionTitle: 'Participation & learning',
    pagePath: '/groups',
    viewport: '1280x551',
    body: 'Show paused channels. Write to me at reporter@example.org or +41 79 123 45 67.',
    links: [
      {
        url: 'https://drive.google.com/file/d/abc/view',
        host: 'drive.google.com',
        kind: 'drive',
      },
    ],
    reporterName: 'Reporter Person',
    reporterEmail: 'reporter@example.org',
    reporterAccountId: 'acc-123',
    userAgent: 'Mozilla/5.0 Secret',
    canContact: true,
    messages: [
      {
        authorRole: 'staff',
        kind: 'question',
        body: 'Which group?',
        createdAt: '2026-12-06T10:00:00Z',
        authorName: 'Staff Name',
      },
    ],
    notes: [
      { body: 'Check wgOnboarding.js', createdAt: '2026-12-06T09:00:00Z' },
    ],
    createdAt: '2026-12-05T20:17:00Z',
  }
  const prompt = buildAgentPrompt(ticket)
  for (const expected of [
    'FB-0005',
    'Improvement idea',
    'Severity: normal',
    '`/groups`',
    'https://www.youngohub.org/groups',
    'Working groups › Participation & learning',
    'example/youngo-hub',
    'https://drive.google.com/file/d/abc/view',
    'Team asked for clarification',
    'Internal team note',
    'src/pages/Groups.jsx',
    'Acceptance criteria',
    'get_feedback_ticket',
    'set_feedback_status',
    'close_feedback_ticket',
    'Reply to the reporter',
  ]) {
    assert.ok(prompt.includes(expected), expected)
  }
  for (const secret of [
    'reporter@example.org',
    '+41 79 123 45 67',
    'Reporter Person',
    'acc-123',
    'Mozilla',
    'Staff Name',
  ]) {
    assert.equal(prompt.includes(secret), false, secret)
  }
  assert.match(prompt, /\[email removed\]/)
  assert.match(prompt, /\[phone removed\]/)
  // Without consent the agent is told not to message the reporter.
  const silent = buildAgentPrompt({ ...ticket, canContact: false })
  assert.match(silent, /did not allow contact/)
  assert.equal(silent.includes('request_feedback_clarification'), false)
  // Masking leaves dates and paths alone.
  assert.equal(
    maskPersonalData('On 2026-12-05 see /groups/energy'),
    'On 2026-12-05 see /groups/energy',
  )
})

test('every file hint in the prompt points at a real file', () => {
  const source = read('shared/feedbackPrompt.js')
  const ids = [...source.matchAll(/^\s+'?([a-z0-9-]+)'?: \[/gm)].map(
    (m) => m[1],
  )
  assert.ok(ids.length > 20)
  for (const id of ids) {
    for (const file of fileHintsFor({ pageId: id })) {
      assert.ok(existsSync(path.join(root, file)), `${id}: ${file}`)
    }
  }
})

test('staff reply, ask, and close; the reporter hears in the Hub and by email and can answer', async () => {
  await withApp(
    [
      account('alice', { name: 'Alice Reporter' }),
      account('mallory', { name: 'Mallory' }),
      account('root', { role: 'admin', name: 'Root Admin' }),
      account('mt', { name: 'Team Member', team_roles: ['membership_team'] }),
    ],
    async (origin, sent) => {
      const alice = call(origin, (await createSession('alice')).token)
      const mallory = call(origin, (await createSession('mallory')).token)
      const admin = call(origin, (await createSession('root')).token)
      const team = call(origin, (await createSession('mt')).token)

      const created = await alice('POST', '/api/member/feedback', {
        ...valid,
        contactConsent: true,
      })
      assert.equal(created.status, 201)
      const id = created.data.item.id

      // Detail by reference, with contact summary and an empty thread.
      const detail = await admin('GET', '/api/member/feedback/FB-0001')
      assert.equal(detail.status, 200)
      assert.equal(detail.data.item.id, id)
      assert.equal(detail.data.item.canContact, true)
      assert.equal(detail.data.item.contactChannel, 'hub_and_email')
      assert.deepEqual(detail.data.item.messages, [])

      // Nothing was sent to the reporter by creating or reading the ticket.
      assert.equal(sent.length, 0)

      // Members cannot use staff routes or read each other's tickets.
      assert.equal(
        (
          await mallory('POST', `/api/member/feedback/${id}/messages`, {
            kind: 'reply',
            body: 'hi',
          })
        ).status,
        403,
      )
      assert.equal(
        (await mallory('GET', `/api/member/feedback/mine/${id}`)).status,
        404,
      )
      // The reporter cannot write before the team has.
      assert.equal(
        (
          await alice('POST', `/api/member/feedback/mine/${id}/messages`, {
            body: 'Any news?',
          })
        ).status,
        409,
      )

      // Reply.
      const reply = await admin(
        'POST',
        `/api/member/feedback/FB-0001/messages`,
        {
          kind: 'reply',
          body: 'Thank you, we are looking at the Participation page.',
        },
      )
      assert.equal(reply.status, 201, JSON.stringify(reply.data))
      assert.equal(reply.data.delivery.inApp, true)
      assert.equal(reply.data.delivery.email, 'sent')
      assert.equal(reply.data.item.status, 'new')
      assert.equal(sent.length, 1)
      assert.equal(sent[0].to, 'alice@example.org')
      assert.equal(sent[0].templateKey, 'feedback-update')
      assert.equal(sent[0].data.kind, 'reply')
      assert.match(
        sent[0].data.actionUrl,
        new RegExp(`/feedback\\?ticket=${id}$`),
      )
      const message = reply.data.item.messages[0]
      assert.equal(message.authorName, 'Root Admin')
      assert.equal(message.emailStatus, 'sent')
      assert.equal(message.deliveredInApp, true)

      const aliceInbox = await notificationsOf(alice)
      const replyNote = aliceInbox.find((n) => n.kind === 'feedback_reply')
      assert.ok(replyNote, JSON.stringify(aliceInbox))
      assert.equal(replyNote.actionUrl, `/feedback?ticket=${id}`)
      assert.match(replyNote.title, /FB-0001/)

      // Assign to the team member, then ask a question.
      await admin('PATCH', `/api/member/feedback/${id}`, { assigneeId: 'mt' })
      const asked = await team('POST', `/api/member/feedback/${id}/messages`, {
        kind: 'question',
        body: 'Which working group did you look at first?',
      })
      assert.equal(asked.status, 201)
      assert.equal(asked.data.item.status, 'needs_info')

      // The reporter sees the open question, without staff names or notes.
      await admin('POST', `/api/member/feedback/${id}/notes`, {
        body: 'internal only',
      })
      const mine = await alice('GET', '/api/member/feedback/mine')
      const own = mine.data.items.find((item) => item.id === id)
      assert.equal(own.status, 'needs_info')
      assert.equal(own.canReply, true)
      assert.equal(
        own.openQuestion.body,
        'Which working group did you look at first?',
      )
      assert.equal(JSON.stringify(own).includes('Root Admin'), false)
      assert.equal(JSON.stringify(own).includes('internal only'), false)
      assert.equal(own.messages[0].authorLabel, 'YOUNGO Hub team')

      // The answer moves the ticket back to triaged and tells the assignee.
      const answered = await alice(
        'POST',
        `/api/member/feedback/mine/${id}/messages`,
        {
          body: 'Energy, then Participation & learning.',
        },
      )
      assert.equal(answered.status, 201)
      assert.equal(answered.data.item.status, 'triaged')
      assert.equal(answered.data.item.messages.at(-1).kind, 'answer')
      const teamInbox = await notificationsOf(team)
      assert.ok(teamInbox.some((n) => n.kind === 'feedback_ticket_answered'))
      // Only the assignee is told, not every administrator.
      assert.equal(
        (await notificationsOf(admin)).some(
          (n) => n.kind === 'feedback_ticket_answered',
        ),
        false,
      )

      // A plain status change never messages anyone.
      const before = sent.length
      await admin('PATCH', `/api/member/feedback/${id}`, {
        status: 'in_progress',
      })
      assert.equal(sent.length, before)

      // Done, with what changed and a link.
      const badLink = await admin(
        'POST',
        `/api/member/feedback/${id}/messages`,
        {
          kind: 'resolution',
          body: 'Done.',
          linkUrl: 'javascript:alert(1)',
        },
      )
      assert.equal(badLink.status, 400)
      const done = await admin('POST', `/api/member/feedback/${id}/messages`, {
        kind: 'resolution',
        body: 'Working group pages now show paused channels and onboarding dates.',
        linkUrl: 'https://www.youngohub.org/groups',
      })
      assert.equal(done.status, 201)
      assert.equal(done.data.item.status, 'resolved')
      const last = sent.at(-1)
      assert.equal(last.data.kind, 'resolution')
      assert.equal(last.data.linkUrl, 'https://www.youngohub.org/groups')

      // Closed: the reporter can read but not write.
      const closed = await alice('GET', `/api/member/feedback/mine/FB-0001`)
      assert.equal(closed.data.item.canReply, false)
      assert.equal(
        closed.data.item.messages.at(-1).linkUrl,
        'https://www.youngohub.org/groups',
      )
      assert.equal(
        (
          await alice('POST', `/api/member/feedback/mine/${id}/messages`, {
            body: 'Thanks!',
          })
        ).status,
        409,
      )

      // Queue counts and the "me" filter.
      const queue = await team('GET', '/api/member/feedback?assignee=me')
      assert.equal(queue.status, 200)
      assert.deepEqual(
        queue.data.items.map((item) => item.id),
        [id],
      )
      assert.equal(queue.data.counts.resolved, 1)
      assert.equal(queue.data.counts.all, 1)

      // The prompt endpoint returns the same markdown the button copies.
      const prompt = await admin('GET', `/api/member/feedback/FB-0001/prompt`)
      assert.equal(prompt.status, 200)
      assert.match(
        prompt.data.markdown,
        /# Work YOUNGO Hub improvement ticket FB-0001/,
      )
      assert.equal(prompt.data.markdown.includes('alice@example.org'), false)
      assert.equal(
        (await mallory('GET', `/api/member/feedback/${id}/prompt`)).status,
        403,
      )
    },
  )
})

test('without "OK to contact" only notes and silent status changes are possible', async () => {
  await withApp(
    [account('bob'), account('root', { role: 'admin', name: 'Root' })],
    async (origin, sent) => {
      const bob = call(origin, (await createSession('bob')).token)
      const admin = call(origin, (await createSession('root')).token)
      const created = await bob('POST', '/api/member/feedback', valid)
      const id = created.data.item.id
      const detail = await admin('GET', `/api/member/feedback/${id}`)
      assert.equal(detail.data.item.canContact, false)
      assert.match(detail.data.item.contactBlockedReason, /OK to contact/)
      for (const kind of ['reply', 'question', 'resolution', 'decline']) {
        const res = await admin('POST', `/api/member/feedback/${id}/messages`, {
          kind,
          body: 'Should not send',
        })
        assert.equal(res.status, 409, kind)
        assert.equal(res.data.error.code, 'no_contact')
      }
      const note = await admin('POST', `/api/member/feedback/${id}/notes`, {
        body: 'fine',
      })
      assert.equal(note.status, 201)
      const closed = await admin('PATCH', `/api/member/feedback/${id}`, {
        status: 'declined',
      })
      assert.equal(closed.data.item.status, 'declined')
      const needsInfo = await admin('PATCH', `/api/member/feedback/${id}`, {
        status: 'needs_info',
      })
      assert.equal(needsInfo.status, 200)
      assert.equal(sent.length, 0)
      assert.equal(
        (await notificationsOf(bob)).some((n) =>
          String(n.kind).startsWith('feedback_'),
        ),
        false,
      )
    },
  )
})

test('signed-out reporters get email only and answer through a private link', async () => {
  await withApp(
    [account('root', { role: 'admin', name: 'Root Admin' })],
    async (origin, sent) => {
      const admin = call(origin, (await createSession('root')).token)
      const anon = call(origin)
      const base = {
        ...valid,
        pageId: 'site-gys',
        pageTitle: 'Public site: GYS',
        sectionId: null,
        route: '/about/gys',
        links: [],
        email: 'visitor@example.org',
        name: 'Visitor',
        elapsedMs: 9000,
      }
      const withConsent = await anon('POST', '/api/feedback', {
        ...base,
        contactConsent: true,
      })
      assert.equal(withConsent.status, 201)
      const noConsent = await anon('POST', '/api/feedback', {
        ...base,
        email: 'quiet@example.org',
        contactConsent: false,
      })
      assert.equal(noConsent.status, 201)
      const id = withConsent.data.item.id

      const detail = await admin('GET', `/api/member/feedback/${id}`)
      assert.equal(detail.data.item.contactChannel, 'email')

      const asked = await admin('POST', `/api/member/feedback/${id}/messages`, {
        kind: 'question',
        body: 'Which statement link did you mean?',
      })
      assert.equal(asked.status, 201)
      assert.equal(asked.data.delivery.inApp, false)
      assert.equal(asked.data.delivery.email, 'sent')
      const mail = sent.at(-1)
      assert.equal(mail.to, 'visitor@example.org')
      const match = /\/feedback\/t\/([^/?#]+)$/.exec(mail.data.actionUrl)
      assert.ok(match, mail.data.actionUrl)
      const token = match[1]

      await admin('POST', `/api/member/feedback/${id}/notes`, {
        body: 'secret note',
      })
      const view = await anon('GET', `/api/feedback/t/${token}`)
      assert.equal(view.status, 200)
      assert.equal(view.data.item.status, 'needs_info')
      assert.equal(view.data.item.canReply, true)
      const text = JSON.stringify(view.data)
      for (const hidden of [
        'secret note',
        'Root Admin',
        'visitor@example.org',
      ]) {
        assert.equal(text.includes(hidden), false, hidden)
      }

      const answer = await anon('POST', `/api/feedback/t/${token}/messages`, {
        body: 'The GYS 2026 statement link.',
      })
      assert.equal(answer.status, 201)
      assert.equal(answer.data.item.status, 'triaged')
      // Unassigned: every administrator hears about the answer in the Hub.
      assert.ok(
        (await notificationsOf(admin)).some(
          (n) => n.kind === 'feedback_ticket_answered',
        ),
      )

      // Tampered, foreign and revoked links fail.
      const [tid, sig] = token.split('.')
      // Always a different character, or a link ending in it would still work.
      const tampered = `${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`
      assert.equal(
        (await anon('GET', `/api/feedback/t/${tid}.${tampered}`)).status,
        404,
      )
      assert.equal(
        (await anon('GET', `/api/feedback/t/${noConsent.data.item.id}.${sig}`))
          .status,
        404,
      )
      await rotateReporterToken(id)
      assert.equal((await anon('GET', `/api/feedback/t/${token}`)).status, 404)

      // No consent: no messages, no link.
      const blocked = await admin(
        'POST',
        `/api/member/feedback/${noConsent.data.item.id}/messages`,
        {
          kind: 'reply',
          body: 'x',
        },
      )
      assert.equal(blocked.status, 409)
    },
  )
})

test('the reporter email renders the message, link, button and why they got it', async () => {
  const rendered = await renderEmailTemplate('feedback-update', {
    ref: 'FB-0007',
    kind: 'resolution',
    message: 'The page now lists paused channels.',
    linkUrl: 'https://www.youngohub.org/groups',
    where: 'Working groups › Participation & learning',
    original: 'Please show paused channels.',
    recipientName: 'Alice',
    actionUrl: 'https://www.youngohub.org/feedback?ticket=x',
    actionLabel: 'View the conversation',
  })
  assert.equal(rendered.subject, 'Done: your feedback FB-0007')
  for (const part of [
    'Your suggestion is done',
    'Hi Alice,',
    'The page now lists paused channels.',
    'https://www.youngohub.org/groups',
    'View the conversation',
    'said the team may contact you',
  ]) {
    assert.ok(rendered.html.includes(part), part)
  }
  assert.match(
    rendered.text,
    /See the change: https:\/\/www.youngohub.org\/groups/,
  )
  const question = await renderEmailTemplate('feedback-update', {
    ref: 'FB-0008',
    kind: 'question',
    message: '<script>x</script>',
    actionUrl: 'https://www.youngohub.org/feedback/t/abc.def',
    actionLabel: 'Answer the question',
  })
  assert.equal(question.subject, 'A question about your feedback (FB-0008)')
  assert.equal(question.html.includes('<script>x</script>'), false)
})

test('content MCP exposes ticket tools that go through the member API', async () => {
  const names = HUB_CONTENT_TOOLS.map((tool) => tool.name)
  for (const tool of FEEDBACK_TOOLS) assert.ok(names.includes(tool.name))
  assert.deepEqual(
    FEEDBACK_TOOLS.map((tool) => tool.name),
    [
      'list_feedback_tickets',
      'get_feedback_ticket',
      'add_feedback_note',
      'reply_to_feedback_reporter',
      'request_feedback_clarification',
      'set_feedback_status',
      'close_feedback_ticket',
    ],
  )
  const calls = []
  const client = {
    memberGet: async (p, q) => (
      calls.push(['GET', p, q]),
      p.endsWith('/prompt')
        ? { markdown: '# prompt' }
        : { item: { ref: 'FB-0005' } }
    ),
    memberPost: async (p, b) => (calls.push(['POST', p, b]), { ok: true }),
    memberPatch: async (p, b) => (calls.push(['PATCH', p, b]), { ok: true }),
  }
  const got = await callHubContentTool(
    'get_feedback_ticket',
    { id: 'FB-0005' },
    client,
  )
  assert.equal(got.agentPrompt, '# prompt')
  await callHubContentTool(
    'list_feedback_tickets',
    { status: 'new', assignee: 'me' },
    client,
  )
  await callHubContentTool(
    'close_feedback_ticket',
    { id: 'FB-0005', outcome: 'resolved' },
    client,
  )
  await callHubContentTool(
    'close_feedback_ticket',
    {
      id: 'FB-0005',
      outcome: 'resolved',
      message: 'Done',
      link: 'https://www.youngohub.org/groups',
    },
    client,
  )
  await callHubContentTool(
    'request_feedback_clarification',
    { id: 'FB-0005', question: 'Which?' },
    client,
  )
  await callHubContentTool(
    'set_feedback_status',
    { id: 'FB-0005', status: 'in_progress' },
    client,
  )
  assert.deepEqual(calls.slice(2), [
    [
      'GET',
      '/api/member/feedback',
      {
        status: 'new',
        kind: undefined,
        page: undefined,
        assignee: 'me',
        limit: undefined,
      },
    ],
    ['PATCH', '/api/member/feedback/FB-0005', { status: 'resolved' }],
    [
      'POST',
      '/api/member/feedback/FB-0005/messages',
      {
        kind: 'resolution',
        body: 'Done',
        linkUrl: 'https://www.youngohub.org/groups',
      },
    ],
    [
      'POST',
      '/api/member/feedback/FB-0005/messages',
      { kind: 'question', body: 'Which?' },
    ],
    ['PATCH', '/api/member/feedback/FB-0005', { status: 'in_progress' }],
  ])
  await assert.rejects(
    callHubContentTool(
      'close_feedback_ticket',
      { id: 'FB-1', outcome: 'deleted' },
      client,
    ),
    /resolved or declined/,
  )
  const docs = read('README.md')
  for (const tool of FEEDBACK_TOOLS)
    assert.ok(docs.includes(tool.name), tool.name)
})

test('migration 062 ships with rollback SQL the runner never applies', () => {
  const up = read('migrations/062_feedback_conversations.sql')
  assert.match(up, /'needs_info'/)
  assert.match(up, /CREATE TABLE IF NOT EXISTS feedback_ticket_messages/)
  assert.match(up, /reporter_token_version/)
  const down = read('migrations/rollback/062_feedback_conversations.down.sql')
  assert.match(down, /SET status = 'triaged'/)
  assert.match(down, /DROP TABLE IF EXISTS feedback_ticket_messages/)
  assert.match(down, /DELETE FROM schema_migrations/)
  // The runner reads top-level *.sql only.
  const topLevel = readdirSync(path.join(root, 'migrations')).filter((f) =>
    f.endsWith('.sql'),
  )
  assert.equal(
    topLevel.some((f) => f.includes('.down.')),
    false,
  )
  assert.match(
    read('scripts/database/migrate.js'),
    /readdirSync\(migrationsDir\)/,
  )
})

test('queue, reporter pages and the emailed link are wired in the interface', () => {
  const queue = read('src/components/FeedbackQueue.jsx')
  for (const part of [
    'Copy agent prompt',
    'buildAgentPrompt',
    "'/messages'",
    'Mark done and notify',
    'Assigned to me',
    'Internal notes',
    'OK to contact',
    'fbOpenPage',
  ]) {
    assert.ok(queue.includes(part.replace("'/messages'", '/messages')), part)
  }
  // Choosing Done or Won't do in the status menu opens the composer instead of saving.
  assert.match(queue, /value === 'resolved'\) return startMode\('resolution'\)/)
  assert.match(read('src/App.jsx'), /\[\/\^\\\/feedback\$\/, MyFeedbackPage\]/)
  assert.match(read('src/components/AccessGate.jsx'), /\/feedback\/t\//)
  assert.match(read('src/pages/Profile.jsx'), /<MyFeedback compact \/>/)
  assert.match(read('src/styles/parts/feedback.css'), /\.fbActions/)
})
