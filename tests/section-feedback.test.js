import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'
import { createSession } from '../server/lib/accounts.js'
import { normalizeSectionFeedback } from '../server/lib/feedback.js'
import {
  classifyFeedbackLink,
  normalizeFeedbackLinks,
  ticketRef,
} from '../shared/sectionFeedback.js'
import {
  collectSections,
  FEEDBACK_PAGES,
  pageForPath,
  routeOnly,
  slugifySection,
} from '../src/lib/feedbackSections.js'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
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
  const server = createApp({ env: { NODE_ENV: 'test' } }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    await run(origin)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    for (const [file, content] of backups) {
      if (content == null) rmSync(file, { force: true })
      else writeFileSync(file, content)
    }
  }
}

const valid = {
  type: 'improvement',
  text: 'The deadline shown here is out of date.',
  pageId: 'groups',
  pageTitle: 'Working groups',
  route: '/groups',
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

test('reference links: Drive and Docs are flagged, unsafe or malformed ones are rejected', () => {
  assert.equal(
    classifyFeedbackLink('https://drive.google.com/file/d/abc/view').kind,
    'drive',
  )
  assert.equal(
    classifyFeedbackLink('https://docs.google.com/document/d/abc/edit').kind,
    'google_doc',
  )
  assert.equal(classifyFeedbackLink('https://unfccc.int/topics').kind, 'web')
  // A bare domain is given https rather than rejected.
  assert.equal(
    classifyFeedbackLink('unfccc.int/process').url,
    'https://unfccc.int/process',
  )
  for (const bad of [
    'javascript:alert(1)',
    'ftp://example.org/file',
    'https://user:pass@example.org/',
    'https://localhost/admin',
    'http://192.168.0.1/',
    'https://exa mple.org',
    'not a link',
    '',
  ]) {
    assert.equal(classifyFeedbackLink(bad).ok, false, bad)
  }
})

test('link lists drop blanks, collapse duplicates and cap the count', () => {
  const { links, errors } = normalizeFeedbackLinks([
    ' https://drive.google.com/a ',
    '',
    'https://drive.google.com/a',
    'https://unfccc.int/x',
  ])
  assert.deepEqual(
    links.map((link) => link.url),
    ['https://drive.google.com/a', 'https://unfccc.int/x'],
  )
  assert.deepEqual(errors, [])
  const many = Array.from({ length: 8 }, (_, i) => `https://example.org/${i}`)
  assert.equal(normalizeFeedbackLinks(many).links.length, 5)
  assert.equal(normalizeFeedbackLinks(many).errors.length, 1)
  assert.equal(normalizeFeedbackLinks(['nope']).errors[0].index, 0)
})

test('ticket numbers read as FB-0012', () => {
  assert.equal(ticketRef(12), 'FB-0012')
  assert.equal(ticketRef(12345), 'FB-12345')
  assert.equal(ticketRef(0), null)
  assert.equal(ticketRef(null), null)
})

test('section feedback is validated before it is stored', () => {
  const ticket = normalizeSectionFeedback({
    ...valid,
    sectionId: 'your-groups',
    sectionTitle: 'Your groups',
    links: ['https://drive.google.com/x'],
    contactConsent: true,
    viewport: '375x812',
  })
  assert.equal(ticket.kind, 'improvement')
  assert.equal(ticket.pageId, 'groups')
  assert.equal(ticket.sectionId, 'your-groups')
  assert.match(ticket.title, /^Your groups: The deadline/)
  assert.equal(ticket.links[0].kind, 'drive')
  assert.equal(ticket.contactConsent, true)
  assert.equal(ticket.source, 'member')

  // A whole-page ticket carries no section.
  const whole = normalizeSectionFeedback(valid)
  assert.equal(whole.sectionId, null)
  assert.equal(whole.sectionTitle, null)
  assert.equal(whole.contactConsent, false)

  for (const bad of [
    { type: 'urgent' },
    { text: 'too short' },
    { route: 'https://evil.example/' },
    { route: '//evil.example' },
    { pageId: 'Bad Id!' },
    { links: ['javascript:alert(1)'] },
  ]) {
    assert.throws(() => normalizeSectionFeedback({ ...valid, ...bad }), {
      code: 'validation',
    })
  }
})

test('signed-out feedback requires an email and takes fewer links', () => {
  assert.throws(
    () => normalizeSectionFeedback(valid, { publicVisitor: true }),
    { code: 'validation' },
  )
  assert.throws(
    () =>
      normalizeSectionFeedback(
        { ...valid, email: 'not-an-email' },
        { publicVisitor: true },
      ),
    { code: 'validation' },
  )
  const ticket = normalizeSectionFeedback(
    { ...valid, email: ' Visitor@Example.org ', name: 'Visitor' },
    { publicVisitor: true },
  )
  assert.equal(ticket.source, 'public')
  assert.equal(ticket.submitterEmail, 'visitor@example.org')
  assert.throws(
    () =>
      normalizeSectionFeedback(
        {
          ...valid,
          email: 'v@example.org',
          links: Array.from(
            { length: 4 },
            (_, i) => `https://example.org/${i}`,
          ),
        },
        { publicVisitor: true },
      ),
    { code: 'validation' },
  )
})

test('every route maps to a page id the server accepts', () => {
  const ids = new Set()
  for (const page of FEEDBACK_PAGES) {
    assert.match(page.id, /^[a-z0-9][a-z0-9:_./-]{0,79}$/)
    ids.add(page.id)
  }
  assert.equal(pageForPath('/').id, 'home')
  assert.equal(pageForPath('/groups/oceans').id, 'group-detail')
  assert.equal(pageForPath('/groups/teams').id, 'operational-teams')
  assert.equal(pageForPath('/workspace/oceans').id, 'workspace')
  // /2027 was removed; it falls back to the generic page id.
  assert.equal(pageForPath('/2027').id, 'page-2027')
  assert.equal(pageForPath('/about/gys').id, 'site-gys')
  assert.equal(pageForPath('/gys?x=1').id, 'gys')
  assert.match(pageForPath('/something-new').id, /^page-something-new$/)
  assert.equal(slugifySection('Your groups!'), 'your-groups')
  assert.equal(routeOnly('/groups?token=secret#x'), '/groups')
  assert.equal(routeOnly('//evil.example'), '/')
})

test('members submit with identity and see only their own tickets', async () => {
  await withApp(
    [
      account('alice', { name: 'Alice' }),
      account('bob', { name: 'Bob' }),
      account('root', { role: 'admin', name: 'Root' }),
    ],
    async (origin) => {
      const alice = await createSession('alice')
      const bob = await createSession('bob')
      const root = await createSession('root')
      const asAlice = call(origin, alice.token)
      const asBob = call(origin, bob.token)
      const asRoot = call(origin, root.token)

      assert.equal(
        (await call(origin)('POST', '/api/member/feedback', valid)).status,
        401,
      )

      const created = await asAlice('POST', '/api/member/feedback', {
        ...valid,
        sectionId: 'your-groups',
        sectionTitle: 'Your groups',
        links: ['https://drive.google.com/file/d/abc/view'],
        contactConsent: true,
      })
      assert.equal(created.status, 201)
      assert.equal(created.data.item.ref, 'FB-0001')
      assert.equal(created.data.item.ticketNumber, 1)
      // The submitter's copy never carries staff fields.
      assert.equal(created.data.item.assigneeName, undefined)
      assert.equal(created.data.item.reporterEmail, undefined)

      const second = await asBob('POST', '/api/member/feedback', valid)
      assert.equal(second.data.item.ref, 'FB-0002')

      const invalid = await asAlice('POST', '/api/member/feedback', {
        ...valid,
        text: 'short',
      })
      assert.equal(invalid.status, 400)

      const mine = await asAlice('GET', '/api/member/feedback/mine')
      assert.deepEqual(
        mine.data.items.map((item) => item.ref),
        ['FB-0001'],
      )

      // Members cannot read the queue, tickets, notes or the assignee list.
      for (const [method, url, body] of [
        ['GET', '/api/member/feedback'],
        ['GET', `/api/member/feedback/${created.data.item.id}`],
        [
          'PATCH',
          `/api/member/feedback/${created.data.item.id}`,
          { status: 'done' },
        ],
        [
          'POST',
          `/api/member/feedback/${created.data.item.id}/notes`,
          { body: 'x' },
        ],
        ['GET', '/api/member/feedback/assignees'],
      ]) {
        assert.equal((await asAlice(method, url, body)).status, 403, url)
      }

      // The queue, with the submitter's identity and consent.
      const queue = await asRoot('GET', '/api/member/feedback?status=new')
      assert.equal(queue.status, 200)
      assert.equal(queue.data.items.length, 2)
      const ticket = queue.data.items.find((item) => item.ref === 'FB-0001')
      assert.equal(ticket.reporterName, 'Alice')
      assert.equal(ticket.reporterEmail, 'alice@example.org')
      assert.equal(ticket.contactConsent, true)
      assert.equal(ticket.sectionTitle, 'Your groups')
      assert.equal(ticket.links[0].kind, 'drive')

      // Filters: page, type and section-less tickets.
      const byPage = await asRoot('GET', '/api/member/feedback?page=groups')
      assert.equal(byPage.data.items.length, 2)
      assert.deepEqual(
        byPage.data.pages.map((page) => [page.pageId, page.count]),
        [['groups', 2]],
      )
      assert.equal(
        (await asRoot('GET', '/api/member/feedback?page=home')).data.items
          .length,
        0,
      )
      assert.equal(
        (await asRoot('GET', '/api/member/feedback?kind=outdated')).data.items
          .length,
        0,
      )

      // Triage: status, assignee, notes.
      const patched = await asRoot(
        'PATCH',
        `/api/member/feedback/${ticket.id}`,
        {
          status: 'in_progress',
          assigneeId: 'root',
        },
      )
      assert.equal(patched.status, 200)
      assert.equal(patched.data.item.status, 'in_progress')
      assert.equal(patched.data.item.assigneeAccountId, 'root')
      assert.equal(patched.data.item.assigneeName, 'Root')

      const badAssignee = await asRoot(
        'PATCH',
        `/api/member/feedback/${ticket.id}`,
        {
          assigneeId: 'alice',
        },
      )
      assert.equal(badAssignee.status, 400)
      const badStatus = await asRoot(
        'PATCH',
        `/api/member/feedback/${ticket.id}`,
        {
          status: 'whenever',
        },
      )
      assert.equal(badStatus.status, 400)

      const noted = await asRoot(
        'POST',
        `/api/member/feedback/${ticket.id}/notes`,
        {
          body: 'Checked the Drive doc; updating the deadline.',
        },
      )
      assert.equal(noted.status, 201)
      assert.equal(noted.data.item.notes.length, 1)
      assert.equal(noted.data.item.notes[0].authorName, 'Root')
      assert.equal(
        (
          await asRoot('POST', `/api/member/feedback/${ticket.id}/notes`, {
            body: '  ',
          })
        ).status,
        400,
      )

      const unassigned = await asRoot(
        'PATCH',
        `/api/member/feedback/${ticket.id}`,
        {
          assigneeId: null,
          status: 'declined',
        },
      )
      assert.equal(unassigned.data.item.assigneeAccountId, null)
      assert.equal(unassigned.data.item.status, 'declined')
      assert.equal(
        (await asRoot('GET', '/api/member/feedback?assignee=unassigned')).data
          .items.length,
        2,
      )

      assert.equal(
        (await asRoot('GET', '/api/member/feedback/not-a-ticket')).status,
        404,
      )

      // The submitter sees the new status but never the notes.
      const after = await asAlice('GET', '/api/member/feedback/mine')
      assert.equal(after.data.items[0].status, 'declined')
      assert.equal(
        JSON.stringify(after.data).includes('Checked the Drive doc'),
        false,
      )
    },
  )
})

test('a new ticket notifies administrators in the Hub, not the submitter', async () => {
  await withApp(
    [
      account('sub', { name: 'Sub' }),
      account('admin-a', { role: 'admin', name: 'Admin A' }),
      account('admin-b', { role: 'admin', name: 'Admin B' }),
    ],
    async (origin) => {
      const sub = await createSession('sub')
      const adminA = await createSession('admin-a')
      const created = await call(origin, sub.token)(
        'POST',
        '/api/member/feedback',
        { ...valid, pageId: 'home', pageTitle: 'Home', route: '/' },
      )
      assert.equal(created.status, 201)
      const inbox = await call(origin, adminA.token)(
        'GET',
        '/api/member/notifications',
      )
      assert.equal(inbox.status, 200)
      const items = inbox.data.items || inbox.data.notifications || []
      const item = items.find((entry) => entry.kind === 'feedback_ticket_new')
      assert.ok(item, JSON.stringify(inbox.data))
      assert.match(item.title, /^FB-0001: Home/)
      assert.equal(
        item.actionUrl,
        `/staff/review?ticket=${created.data.item.id}`,
      )
      const own = await call(origin, sub.token)(
        'GET',
        '/api/member/notifications',
      )
      const ownItems = own.data.items || own.data.notifications || []
      assert.equal(
        ownItems.some((entry) => entry.kind === 'feedback_ticket_new'),
        false,
      )
    },
  )
})

test('signed-out visitors can suggest, with an email, rate limits and spam traps', async () => {
  await withApp([account('root', { role: 'admin' })], async (origin) => {
    const anon = call(origin)
    const body = {
      ...valid,
      pageId: 'site-gys',
      pageTitle: 'Public site: GYS',
      route: '/about/gys',
      email: 'visitor@example.org',
      name: 'A visitor',
      contactConsent: true,
      elapsedMs: 9000,
    }
    const noEmail = await anon('POST', '/api/feedback', {
      ...body,
      email: '',
    })
    assert.equal(noEmail.status, 400)

    const ok = await anon('POST', '/api/feedback', body)
    assert.equal(ok.status, 201)
    assert.equal(ok.data.item.ref, 'FB-0001')
    assert.equal(ok.data.item.reporterEmail, undefined)

    // Bots: the hidden field or a too-fast fill gets a normal reply and stores nothing.
    const trapped = await anon('POST', '/api/feedback', {
      ...body,
      email: 'bot1@example.org',
      website: 'http://spam.example',
    })
    assert.equal(trapped.status, 201)
    const fast = await anon('POST', '/api/feedback', {
      ...body,
      email: 'bot2@example.org',
      elapsedMs: 200,
    })
    assert.equal(fast.status, 201)
    const missingTimer = await anon('POST', '/api/feedback', {
      ...body,
      email: 'bot3@example.org',
      elapsedMs: undefined,
    })
    assert.equal(missingTimer.status, 201)

    const root = await createSession('root')
    const queue = await call(origin, root.token)('GET', '/api/member/feedback')
    assert.equal(queue.data.items.length, 1)
    assert.equal(queue.data.items[0].source, 'public')
    assert.equal(queue.data.items[0].reporterEmail, 'visitor@example.org')
    assert.equal(queue.data.items[0].reporterName, 'A visitor')
    assert.equal(queue.data.items[0].reporterAccountId, null)

    // Every attempt counts toward the per-address limit, including the
    // rejected ones: the sixth request within the hour is turned away.
    const limited = await anon('POST', '/api/feedback', body)
    assert.equal(limited.status, 429)
  })
})

const read = (file) =>
  readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', file),
    'utf8',
  )

test('the button is wired once, at page, section and shell level', () => {
  const ui = read('src/components/ui.jsx')
  // PageHeader and Section place the trigger, so no page copies it.
  assert.match(ui, /<FeedbackButton variant="page"/)
  assert.match(ui, /variant="section"/)
  assert.match(ui, /feedback = true/)
  const shell = read('src/components/Shell.jsx')
  assert.match(shell, /<FeedbackButton\s+variant="sidebar"/)
  assert.match(
    shell,
    /<FeedbackButton variant="icon" className="topbarFeedback"/,
  )
  const site = read('src/pages/site/PublicSite.jsx')
  assert.match(site, /<FeedbackProvider scope="public">/)
  assert.match(site, /<FeedbackButton variant="footer"/)
  // Pages never place the button themselves; Help.jsx's "Report an issue" is the one exception.
  for (const file of [
    'Home',
    'Groups',
    'Calendar',
    'Profile',
    'Youngo2027',
    'Statement',
  ]) {
    assert.doesNotMatch(read(`src/pages/${file}.jsx`), /<FeedbackButton/, file)
  }
})

test('the form asks the right things and encourages source links', () => {
  const form = read('src/components/FeedbackButton.jsx')
  assert.match(form, /Which section\?/)
  assert.match(form, /What kind of feedback is this\?/)
  assert.match(form, /What should we improve\?/)
  assert.match(
    form,
    /Share Google Drive docs, official pages or anything we should\s+use/,
  )
  assert.match(form, /Add another link/)
  assert.match(form, /Anyone with the link can view/)
  assert.match(form, /The team may contact me about this suggestion/)
  assert.match(form, /Your email \*/)
  assert.match(form, /feedbackHoneypot/)
  assert.match(form, /Ticket <strong>\{sent\.ref\}<\/strong>/)
})

test('the migration extends the queue additively and numbers tickets', () => {
  const sql = read('migrations/057_section_feedback_tickets.sql')
  assert.match(sql, /GENERATED ALWAYS AS IDENTITY/)
  assert.match(sql, /'improvement'/)
  assert.match(sql, /feedback_ticket_notes/)
  assert.match(sql, /assignee_account_id/)
  assert.doesNotMatch(sql, /DROP TABLE(?! feedback_ticket_notes;)/)
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /DROP COLUMN|DELETE FROM/)
})

test('feedback styles cover light and dark through tokens only', () => {
  const css = read('src/styles/parts/feedback.css')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.match(css, /@media \(max-width: 900px\)/)
})

test('the section picker lists only opted-in headings, with counts stripped', () => {
  const node = (attrs, text, children = []) => ({
    attrs,
    textContent: text,
    getAttribute: (name) => attrs[name] ?? null,
    closest: () => null,
    cloneNode() {
      return {
        textContent: text,
        querySelectorAll: () => [],
      }
    },
    children,
  })
  const headings = [
    node(
      {
        'data-feedback-section': 'your-groups',
        'data-feedback-title': 'Your groups',
      },
      'Your groups3',
    ),
    node({ class: 'sectionHeading' }, ' Open  postings '),
    node(
      {
        'data-feedback-section': 'your-groups',
        'data-feedback-title': 'Your groups',
      },
      'Your groups3',
    ),
  ]
  const root = {
    querySelector: () => root,
    querySelectorAll: () => ({ forEach: (fn) => headings.forEach(fn) }),
  }
  assert.deepEqual(collectSections(root), [
    { id: 'your-groups', title: 'Your groups' },
    { id: 'open-postings', title: 'Open postings' },
  ])
})
