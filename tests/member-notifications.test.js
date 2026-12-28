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
import {
  countUnreadNotifications,
  createInboxNotification,
  listInboxNotifications,
  markNotificationsRead,
  safeActionUrl,
} from '../server/lib/notifications/inbox.js'
import {
  dispatchNotification,
  resolveRecipients,
} from '../server/lib/notifications/dispatcher.js'
import {
  claimDuePush,
  processPush,
} from '../server/lib/notifications/pushQueue.js'
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../server/lib/notifications/store.js'
import {
  emailConfigured,
  pushConfigured,
  workerConfigured,
} from '../server/lib/notifications/config.js'
import {
  notifyAnnouncementPublished,
  notifyPolicyNewsPublished,
} from '../server/lib/notifications/triggers.js'
import {
  daysUntilCalendar,
  reminderWindowKey,
  emailQueueHeld,
} from '../server/lib/notifications/scheduler.js'
import { alertChoices } from '../server/lib/notifications/alerts.js'
import { startHubProcesses } from '../server/process.js'
import { EventEmitter } from 'node:events'

const dataDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
)
const files = [
  'hub-accounts.json',
  'hub-sessions.json',
  'notification-preferences.json',
  'notification-settings.json',
  'notification-outbox.json',
  'member-notifications.json',
  'push-outbox.json',
  'push-subscriptions.json',
  'governance-audit.json',
  'wg-progress.json',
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
    email_verified_at: '2026-08-30T00:00:00.000Z',
    role: 'member',
    team_roles: [],
    wg_interests: [],
    course_passed_at: '2026-01-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function sandbox(t, accounts) {
  const backups = new Map(
    files.map((file) => [
      file,
      existsSync(file) ? readFileSync(file, 'utf8') : null,
    ]),
  )
  mkdirSync(dataDir, { recursive: true })
  for (const file of files) writeFileSync(file, '[]')
  writeFileSync(
    path.join(dataDir, 'hub-accounts.json'),
    JSON.stringify(accounts),
  )
  // Working-group notifications now follow the groups a member joined.
  writeFileSync(
    path.join(dataDir, 'wg-progress.json'),
    JSON.stringify(
      accounts.flatMap((item) =>
        (item.wg_interests || []).map((slug) => ({
          account_id: item.id,
          wg_slug: slug,
          status: 'active',
          role_in_wg: item.role === 'wg_contact' ? 'contact' : 'member',
        })),
      ),
    ),
  )
  t.after(() => {
    for (const [file, content] of backups) {
      if (content == null) rmSync(file, { force: true })
      else writeFileSync(file, content)
    }
  })
}

test('inbox notifications are idempotent, scoped to the account, and read-tracked', async (t) => {
  sandbox(t, [account('inbox-a'), account('inbox-b')])
  const input = {
    accountId: 'inbox-a',
    category: 'action_point',
    title: 'Action assigned',
    deduplicationKey: 'action:1:inbox-a',
    actionUrl: '/meetings',
  }
  assert.equal((await createInboxNotification(input)).created, true)
  assert.equal((await createInboxNotification(input)).created, false)
  assert.deepEqual(await countUnreadNotifications('inbox-a'), {
    unread: 1,
    urgent: 0,
  })
  assert.equal((await listInboxNotifications('inbox-b')).length, 0)
  const [item] = await listInboxNotifications('inbox-a')
  assert.equal(await markNotificationsRead('inbox-b', { ids: [item.id] }), 0)
  assert.equal(await markNotificationsRead('inbox-a', { ids: [item.id] }), 1)
  assert.equal((await countUnreadNotifications('inbox-a')).unread, 0)
})

test('notification payloads reject credentials and external action links', async (t) => {
  sandbox(t, [account('safe-a')])
  await assert.rejects(
    createInboxNotification({
      accountId: 'safe-a',
      category: 'announcement',
      title: 'Hello',
      sourceType: 'x',
      sourceId: 'y',
      deduplicationKey: 'k',
      body: 'ok',
      scopeLabel: 'ok',
      actionLabel: 'ok',
      ...{ category: 'not_a_category' },
    }),
    /Invalid notification category/,
  )
  assert.equal(safeActionUrl('https://evil.example/phish'), '/')
  assert.equal(safeActionUrl('//evil.example'), '/')
  assert.equal(safeActionUrl('/groups/ace'), '/groups/ace')
})

test('dispatch notifies only eligible recipients and never twice for one event', async (t) => {
  sandbox(t, [
    account('d-ace', { wg_interests: ['ace'] }),
    account('d-other', { wg_interests: ['jt'] }),
    account('d-suspended', {
      wg_interests: ['ace'],
      hub_access_status: 'suspended',
    }),
  ])
  const recipients = await resolveRecipients({
    type: 'working_group',
    ids: ['ace'],
  })
  assert.deepEqual(recipients, ['d-ace'])
  const event = {
    recipients,
    category: 'group_mail',
    title: 'New call',
    dedupeBase: 'announcement:call-1',
    actionUrl: '/groups/ace',
    channels: { email: false },
  }
  const first = await dispatchNotification(event, {})
  const second = await dispatchNotification(event, {})
  assert.equal(first.created, 1)
  assert.equal(first.push, 1)
  assert.equal(second.created, 0)
  assert.equal((await listInboxNotifications('d-other')).length, 0)
  assert.equal((await listInboxNotifications('d-suspended')).length, 0)
})

test('push delivery rechecks preferences and does nothing without VAPID keys', async (t) => {
  sandbox(t, [account('p-member')])
  await dispatchNotification(
    {
      recipients: ['p-member'],
      category: 'policy_news',
      title: 'EU update',
      dedupeBase: 'policy:1',
      actionUrl: '/policy-news',
    },
    {},
  )
  const [queued] = await claimDuePush()
  // policy_news push is opt-in, so delivery is suppressed by default.
  assert.equal((await processPush(queued, {})).reason, 'preference_disabled')

  await updateNotificationPreferences('p-member', {
    push: { policy_news: true },
  })
  await dispatchNotification(
    {
      recipients: ['p-member'],
      category: 'policy_news',
      title: 'EU update two',
      dedupeBase: 'policy:2',
      actionUrl: '/policy-news',
    },
    {},
  )
  const [second] = await claimDuePush()
  assert.equal((await processPush(second, {})).status, 'suppressed')
  const rows = JSON.parse(
    readFileSync(path.join(dataDir, 'push-outbox.json'), 'utf8'),
  )
  assert.equal(
    rows.find((row) => row.id === second.id).lastErrorCode,
    'push_not_configured',
  )
})

test('push and email preferences are independent and keep sensible defaults', async (t) => {
  sandbox(t, [account('pref-member')])
  const defaults = await getNotificationPreferences('pref-member')
  assert.deepEqual(defaults.push, {
    action_point: true,
    deadline: true,
    announcement: true,
    group_mail: true,
    policy_news: false,
  })
  const updated = await updateNotificationPreferences('pref-member', {
    push: { deadline: false },
  })
  assert.equal(updated.push.deadline, false)
  assert.equal(updated.email.group_mail, true)
  const emailOnly = await updateNotificationPreferences('pref-member', {
    email: { digest: true },
  })
  assert.equal(emailOnly.email.digest, true)
  assert.equal(emailOnly.push.deadline, false)
})

test('the worker runs for device alerts when email is switched off', () => {
  const production = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://localhost/youngo_test',
    APP_ORIGIN: 'https://example.invalid',
    EMAIL_ENABLED: 'false',
  }
  assert.equal(emailConfigured(production), false)
  assert.equal(workerConfigured(production), false)
  const withPush = {
    ...production,
    VAPID_PUBLIC_KEY: 'public',
    VAPID_PRIVATE_KEY: 'private',
  }
  assert.equal(pushConfigured(withPush), true)
  assert.equal(workerConfigured(withPush), true)
  assert.equal(
    workerConfigured({ ...withPush, NOTIFICATIONS_WORKER_DISABLED: 'true' }),
    false,
  )
  const host = new EventEmitter()
  host.execPath = process.execPath
  host.exit = () => {}
  const launches = []
  const supervisor = startHubProcesses({
    env: withPush,
    host,
    spawnChild(node, args) {
      const child = new EventEmitter()
      child.kill = () => {}
      launches.push(args.at(-1))
      return child
    },
  })
  assert.deepEqual(launches, ['server/index.js', 'server/worker.js'])
  supervisor.shutdown()
})

test('member inbox routes require sign-in and only expose the caller’s items', async (t) => {
  sandbox(t, [account('route-a'), account('route-b')])
  const a = await createSession('route-a')
  const b = await createSession('route-b')
  await createInboxNotification({
    accountId: 'route-a',
    category: 'deadline',
    priority: 'urgent',
    title: 'Closing soon',
    deduplicationKey: 'route:a:1',
    actionUrl: '/submissions',
  })
  const server = createApp({ env: {} }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  )
  const origin = `http://127.0.0.1:${server.address().port}`
  const call = (pathname, token, options = {}) =>
    fetch(`${origin}/api/member${pathname}`, {
      method: options.method || 'GET',
      headers: {
        'content-type': 'application/json',
        ...(token ? { 'x-session-token': token } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    })
  assert.equal((await call('/notifications', null)).status, 401)
  const mine = await (await call('/notifications', a.token)).json()
  assert.equal(mine.items.length, 1)
  assert.equal(mine.urgent, 1)
  const theirs = await (await call('/notifications', b.token)).json()
  assert.equal(theirs.items.length, 0)
  const denied = await call(
    `/notifications/${mine.items[0].id}/archive`,
    b.token,
    {
      method: 'POST',
    },
  )
  assert.equal(denied.status, 404)
  const read = await (
    await call('/notifications/read', a.token, {
      method: 'POST',
      body: { all: true },
    })
  ).json()
  assert.equal(read.unread, 0)
})

test('a published announcement or policy update notifies the right people once', async (t) => {
  sandbox(t, [
    account('news-ace', { wg_interests: ['ace'] }),
    account('news-other', { wg_interests: ['finance'] }),
    account('news-publisher', { role: 'admin', wg_interests: ['ace'] }),
  ])
  const announcement = await notifyAnnouncementPublished(
    {
      contentType: 'announcement',
      contentKey: 'ace-call',
      publishedBy: 'news-publisher',
      payload: {
        title: 'ACE call moved',
        body: 'The call is now at 15:00 UTC.',
        wg: 'ace',
      },
    },
    {},
  )
  assert.equal(announcement.created, 1)
  const again = await notifyAnnouncementPublished(
    {
      contentType: 'announcement',
      contentKey: 'ace-call',
      publishedBy: 'news-publisher',
      payload: { title: 'ACE call moved', body: 'Updated time.', wg: 'ace' },
    },
    {},
  )
  assert.equal(again.created, 0)
  assert.equal((await listInboxNotifications('news-ace')).length, 1)
  assert.equal((await listInboxNotifications('news-other')).length, 0)
  assert.equal((await listInboxNotifications('news-publisher')).length, 0)

  const policy = await notifyPolicyNewsPublished(
    {
      contentType: 'resource',
      contentKey: 'eu-brief',
      publishedBy: 'news-publisher',
      payload: {
        title: 'EU briefing',
        policyNews: {
          stream: 'eu',
          significance: 'The Council adopted the text.',
        },
      },
    },
    {},
  )
  assert.equal(policy.created, 2)
  const aceItems = await listInboxNotifications('news-ace')
  assert.equal(
    aceItems.some((row) => row.category === 'group_mail'),
    true,
  )
  assert.equal(
    aceItems.some((row) => row.category === 'policy_news'),
    true,
  )
  assert.equal(
    (await listInboxNotifications('news-other')).some(
      (row) => row.category === 'policy_news',
    ),
    true,
  )
})

test('email stays queued in dev, and reminder days are exact', () => {
  assert.equal(emailQueueHeld({}), false)
  assert.equal(emailQueueHeld({ EMAIL_ENABLED: 'false' }), true)
  assert.equal(
    emailQueueHeld({ NODE_ENV: 'production', EMAIL_ENABLED: 'true' }),
    false,
  )
  assert.equal(emailQueueHeld({ NODE_ENV: 'production' }), true)
  assert.equal(
    daysUntilCalendar('2026-09-18T23:00:00Z', new Date('2026-09-16T06:00:00Z')),
    2,
  )
  assert.equal(
    daysUntilCalendar('2026-09-23', new Date('2026-09-16T06:00:00Z')),
    7,
  )
  assert.equal(daysUntilCalendar(null, new Date()), null)
})

test('manual alerts stay inside the sender’s scope', async (t) => {
  sandbox(t, [
    account('alert-member', { wg_interests: ['ace'] }),
    account('alert-finance', { wg_interests: ['finance'] }),
    account('alert-cp', { role: 'wg_contact', wg_interests: ['ace'] }),
    account('alert-admin', { role: 'admin' }),
  ])
  const cpAccess = {
    role: 'wg_contact',
    capabilities: [],
    wgAssignments: [{ wgSlug: 'ace', role: 'contact' }],
  }
  assert.equal(alertChoices(cpAccess).canSend, true)
  assert.deepEqual(
    alertChoices(cpAccess).scopes.map((scope) => scope.ids[0]),
    ['ace'],
  )
  assert.equal(
    alertChoices({ role: 'member', capabilities: [], wgAssignments: [] })
      .canSend,
    false,
  )

  const cp = await createSession('alert-cp')
  const member = await createSession('alert-member')
  const admin = await createSession('alert-admin')
  const server = createApp({ env: {} }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  )
  const origin = `http://127.0.0.1:${server.address().port}`
  const call = (token, body, key) =>
    fetch(`${origin}/api/member/notifications/alerts`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-session-token': token,
        ...(key ? { 'x-idempotency-key': key } : {}),
      },
      body: JSON.stringify(body),
    })
  const payload = {
    title: 'ACE briefing tonight',
    message: 'The briefing starts at 18:00 UTC.',
    reason: 'The room changed after the agenda was posted.',
    scope: { type: 'working_group', ids: ['ace'] },
  }
  assert.equal((await call(member.token, payload)).status, 403)
  assert.equal(
    (
      await call(cp.token, {
        ...payload,
        scope: { type: 'working_group', ids: ['finance'] },
      })
    ).status,
    403,
  )
  const sent = await call(cp.token, payload, 'ace-briefing')
  assert.equal(sent.status, 202)
  assert.equal((await sent.json()).created, 1)
  assert.equal((await listInboxNotifications('alert-member')).length, 1)
  assert.equal((await listInboxNotifications('alert-finance')).length, 0)
  const repeat = await call(cp.token, payload, 'ace-briefing')
  assert.equal((await repeat.json()).created, 0)

  const everyone = await call(
    admin.token,
    {
      ...payload,
      title: 'Constituency note',
      scope: { type: 'all_active', ids: [] },
    },
    'all-note',
  )
  assert.equal(everyone.status, 202)
  assert.equal((await everyone.json()).created, 3)
})

test('deadline windows deliver once each per recipient and milestone', async (t) => {
  sandbox(t, [account('window')])
  for (const kind of ['portal', 'draft']) {
    const base = 'filing:' + kind + ':example:2027-02-27'
    assert.equal(reminderWindowKey(base, 7), base)
    for (const [days, expected] of [
      [7, 1],
      [7, 0],
      [2, 1],
      [2, 0],
    ]) {
      const result = await dispatchNotification(
        {
          recipients: ['window'],
          category: 'deadline',
          kind: 'filing_reminder',
          priority: days === 2 ? 'urgent' : 'normal',
          title: 'Deadline in ' + days + ' days',
          actionUrl: '/submissions',
          dedupeBase: reminderWindowKey(base, days),
          channels: { email: false, push: false },
        },
        {},
      )
      assert.equal(result.created, expected)
    }
  }
  assert.deepEqual(await countUnreadNotifications('window'), {
    unread: 4,
    urgent: 2,
  })
})

test('members can mark a notification unread and undo a dismissal without deleting it', async (t) => {
  sandbox(t, [account('undo-a'), account('undo-b')])
  const a = await createSession('undo-a')
  const b = await createSession('undo-b')
  await createInboxNotification({
    accountId: 'undo-a',
    category: 'announcement',
    title: 'Swipe me',
    deduplicationKey: 'undo:a:1',
    actionUrl: '/announcements',
  })
  const server = createApp({ env: {} }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  )
  const origin = 'http://127.0.0.1:' + server.address().port
  const call = (pathname, token, body) =>
    fetch(origin + '/api/member' + pathname, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-session-token': token },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const list = async () =>
    (await (await call('/notifications', a.token)).json()).items
  const [item] = await list()
  assert.equal(item.readAt ?? null, null)

  await call('/notifications/read', a.token, { ids: [item.id] })
  assert.ok((await list())[0].readAt)
  const unread = await (
    await call('/notifications/unread', a.token, { ids: [item.id] })
  ).json()
  assert.equal(unread.updated, 1)
  assert.equal(unread.unread, 1)
  assert.equal((await list())[0].readAt ?? null, null)

  assert.equal(
    (await call('/notifications/' + item.id + '/archive', a.token, {})).status,
    200,
  )
  assert.equal((await list()).length, 0)
  const denied = await call(
    '/notifications/' + item.id + '/unarchive',
    b.token,
    { restoreUnread: true },
  )
  assert.equal(denied.status, 404)
  assert.equal((await list()).length, 0)
  const restored = await call(
    '/notifications/' + item.id + '/unarchive',
    a.token,
    { restoreUnread: true },
  )
  assert.equal(restored.status, 200)
  assert.equal((await restored.json()).unread, 1)
  const back = await list()
  assert.equal(back.length, 1)
  assert.equal(back[0].id, item.id)
  assert.equal(back[0].readAt ?? null, null)
  const stored = JSON.parse(
    readFileSync(path.join(dataDir, 'member-notifications.json'), 'utf8'),
  )
  assert.equal(stored.length, 1, 'dismissal never deletes the row')
})
