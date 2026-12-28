import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { startTestHub } from '../../scripts/ci/runtime.mjs'
import { withHubPage } from './page.mjs'

let hub, browser
before(async () => {
  hub = await startTestHub()
  browser = await chromium.launch({ headless: true })
})
after(async () => {
  await browser?.close()
  await hub?.close()
})

const withPage = (...args) => withHubPage(hub, browser, ...args)

test('public decision register shows reviewed records and removes withdrawn disclosure', async () => {
  const body = `browser-decisions-${randomUUID()}`
  const publishedId = randomUUID(),
    privateId = randomUUID()
  const title = `Reviewed public decision ${publishedId}`
  const privateTitle = `Unpublished decision ${privateId}`
  const assignmentIds = []
  try {
    await hub.pool.query(
      "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'Synthetic browser body','operational_team')",
      [body],
    )
    for (const [type, scope] of [
      ['body', body],
      ['team', 'content_publisher'],
    ]) {
      const result = await hub.pool.query(
        `INSERT INTO account_assignments(account_id,scope_type,scope_id,role,ends_at)
        VALUES($1,$2,$3,'member',now()+interval '1 day') RETURNING id`,
        [hub.personas.reviewer.id, type, scope],
      )
      assignmentIds.push(result.rows[0].id)
    }
    for (const [id, name] of [
      [publishedId, title],
      [privateId, privateTitle],
    ]) {
      await hub.pool.query(
        `INSERT INTO platform_decisions(id,body_id,title,proposal,stage,process,policy_version,author_id,outcome)
        VALUES($1,$2,$3,'Synthetic reviewed proposal','adopted','standard','synthetic-policy-v1',$4,'Synthetic reviewed outcome')`,
        [id, body, name, hub.personas.operator.id],
      )
      await hub.pool.query(
        `INSERT INTO platform_decision_revisions(decision_id,version,title,proposal,author_id)
        VALUES($1,1,$2,'Synthetic reviewed proposal',$3)`,
        [id, name, hub.personas.operator.id],
      )
    }
    const cookie = await hub.login('reviewer')
    assert.equal(
      (
        await hub.request(`/api/platform/decisions/${publishedId}/publish`, {
          cookie,
          body: { version: 1 },
        })
      ).response.status,
      200,
    )
    await withPage(async (page) => {
      await page.goto(
        `${hub.origin}/about/organisation#decision-${publishedId}`,
      )
      const record = page.locator(`[id="decision-${publishedId}"]`)
      await record.getByText(title, { exact: true }).waitFor()
      await record.locator('summary').click()
      assert.ok(
        await record
          .getByText('Synthetic reviewed proposal', { exact: true })
          .isVisible(),
      )
      assert.equal(
        await page.getByText(privateTitle, { exact: true }).count(),
        0,
      )
      assert.equal(
        (await hub.request(`/api/council/${privateId}`)).response.status,
        404,
      )
      assert.equal(
        (
          await hub.request(
            `/api/platform/decisions/${publishedId}/withdraw-publication`,
            {
              cookie,
              body: {
                version: 2,
                reason: 'Synthetic browser disclosure correction',
              },
            },
          )
        ).response.status,
        200,
      )
      await page.reload()
      await page
        .getByRole('heading', { name: 'Published decisions', exact: true })
        .waitFor()
      assert.equal(await page.getByText(title, { exact: true }).count(), 0)
      assert.equal(
        (await hub.request(`/api/council/${publishedId}`)).response.status,
        404,
      )
    })
  } finally {
    await hub.pool.query(
      'DELETE FROM governance_audit WHERE target_id=ANY($1::text[])',
      [[publishedId, privateId]],
    )
    await hub.pool.query(
      'DELETE FROM platform_decision_revisions WHERE decision_id=ANY($1::uuid[])',
      [[publishedId, privateId]],
    )
    await hub.pool.query('DELETE FROM platform_decisions WHERE body_id=$1', [
      body,
    ])
    await hub.pool.query(
      'DELETE FROM account_assignments WHERE id=ANY($1::uuid[])',
      [assignmentIds],
    )
    await hub.pool.query('DELETE FROM platform_bodies WHERE id=$1', [body])
  }
})

test('public register supports keyboard retry and hides stale records during refresh failures', async () => {
  await withPage(
    async (page) => {
      const title = 'Synthetic previously published decision'
      let requests = 0
      let releaseRefresh
      const refreshGate = new Promise((resolve) => {
        releaseRefresh = resolve
      })
      await page.route('**/api/platform/public', async (route) => {
        requests += 1
        if (requests === 3) await refreshGate
        const failed = requests === 1 || requests === 3
        await route.fulfill({
          status: failed ? 503 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            failed
              ? { error: { message: 'Synthetic outage' } }
              : {
                  bodies: [],
                  decisions:
                    requests === 2
                      ? [
                          {
                            id: 'synthetic-retry-decision',
                            title,
                            proposal: 'Synthetic reviewed proposal',
                            outcome: 'Synthetic outcome',
                            policyVersion: 'synthetic-policy-v1',
                          },
                        ]
                      : [],
                  partners: [],
                },
          ),
        })
      })
      try {
        await page.goto(`${hub.origin}/about/organisation`)
        const retry = page.getByRole('button', {
          name: 'Retry register',
          exact: true,
        })
        await retry.waitFor()
        assert.equal(
          await page
            .getByText(
              'No decisions have been approved for this public register yet.',
              { exact: true },
            )
            .count(),
          0,
        )
        await retry.focus()
        await page.keyboard.press('Enter')
        await page.getByText(title, { exact: true }).waitFor()
        const refresh = page.getByRole('button', {
          name: 'Refresh register',
          exact: true,
        })
        await refresh.click()
        await page
          .getByText('Loading current information…', { exact: true })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        assert.equal(await page.getByText(title, { exact: true }).count(), 0)
        releaseRefresh()
        await retry.waitFor()
        assert.equal(await page.getByText(title, { exact: true }).count(), 0)
        assert.equal(
          await page
            .getByRole('heading', { name: 'Published decisions', exact: true })
            .count(),
          0,
        )
        await retry.focus()
        await page.keyboard.press('Enter')
        await page
          .getByText(
            'No decisions have been approved for this public register yet.',
            { exact: true },
          )
          .waitFor()
        assert.equal(await page.getByText(title, { exact: true }).count(), 0)
        assert.equal(requests, 4)
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        releaseRefresh()
      }
    },
    null,
    { width: 390, height: 844 },
  )
})

test('decision reads stay read-only after a body assignment ends and ignore late responses from another route', async () => {
  const body = `browser-private-${randomUUID()}`
  const id = randomUUID()
  const title = `Synthetic private decision ${id}`
  const proposal = `Synthetic restricted proposal ${id}`
  let assignmentId
  try {
    await hub.pool.query(
      "INSERT INTO platform_bodies(id,name,kind) VALUES($1,'Synthetic private body','operational_team')",
      [body],
    )
    assignmentId = (
      await hub.pool.query(
        "INSERT INTO account_assignments(account_id,scope_type,scope_id,role,ends_at) VALUES($1,'body',$2,'member',now()+interval '1 day') RETURNING id",
        [hub.personas.member.id, body],
      )
    ).rows[0].id
    await hub.pool.query(
      "INSERT INTO platform_decisions(id,body_id,title,proposal,stage,process,policy_version,author_id) VALUES($1,$2,$3,$4,'draft','standard','synthetic-policy-v1',$5)",
      [id, body, title, proposal, hub.personas.operator.id],
    )
    await withPage(async (page) => {
      await page.goto(`${hub.origin}/council/${id}`)
      await page.getByText(proposal, { exact: true }).waitFor()
      await hub.pool.query(
        "UPDATE account_assignments SET status='inactive' WHERE id=$1",
        [assignmentId],
      )
      // Losing the body assignment no longer hides the decision: signed-in
      // members outside the body keep read-only access.
      const refreshed = page.waitForResponse((response) =>
        response.url().endsWith('/api/platform/decisions/' + id),
      )
      await page
        .getByRole('button', { name: 'Refresh decision', exact: true })
        .click()
      const refreshedResponse = await refreshed
      assert.equal(refreshedResponse.status(), 200)
      assert.equal((await refreshedResponse.json()).canParticipate, false)
      await page.getByText(proposal, { exact: true }).waitFor()
      assert.equal(
        await page
          .getByRole('button', { name: 'Add a comment or flag', exact: true })
          .count(),
        0,
      )
      await hub.pool.query(
        "UPDATE account_assignments SET status='active' WHERE id=$1",
        [assignmentId],
      )

      const otherId = randomUUID()
      let release
      const gate = new Promise((resolve) => {
        release = resolve
      })
      await page.route(
        `**/api/platform/decisions/${otherId}`,
        async (route) => {
          await gate
          await route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { message: 'Synthetic late denial' },
            }),
          })
        },
      )
      const navigate = async (target) =>
        page.evaluate((path) => {
          window.history.pushState({}, '', path)
          window.dispatchEvent(new PopStateEvent('popstate'))
        }, `/council/${target}`)
      try {
        const started = page.waitForRequest((request) =>
          request.url().endsWith(`/api/platform/decisions/${otherId}`),
        )
        await navigate(otherId)
        await started
        await page.getByText('Loading decision…', { exact: true }).waitFor()
        assert.equal(await page.getByText(proposal, { exact: true }).count(), 0)
        await navigate(id)
        await page.getByText(proposal, { exact: true }).waitFor()
        const late = page.waitForResponse((response) =>
          response.url().endsWith(`/api/platform/decisions/${otherId}`),
        )
        release()
        await late
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        )
        assert.equal(
          await page.getByText(proposal, { exact: true }).isVisible(),
          true,
        )
        assert.equal(
          await page
            .getByText('Synthetic late denial', { exact: true })
            .count(),
          0,
        )
      } finally {
        release()
      }
    }, 'member')
  } finally {
    await hub.pool.query('DELETE FROM platform_decisions WHERE id=$1', [id])
    if (assignmentId)
      await hub.pool.query('DELETE FROM account_assignments WHERE id=$1', [
        assignmentId,
      ])
    await hub.pool.query('DELETE FROM platform_bodies WHERE id=$1', [body])
  }
})

test('group navigation does not carry unlocked state or agreements into a failed workspace', async () => {
  await withPage(async (page) => {
    let groupReads = 0
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/member/workspace/finance', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          progress: { presentation_ok: true, rules_ok: true, status: 'active' },
          activities: [],
        }),
      }),
    )
    await page.route('**/api/member/workspace/health', async (route) => {
      groupReads += 1
      if (groupReads > 2) return route.continue()
      if (groupReads === 1) await gate
      await route.fulfill({
        status: groupReads === 1 ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          groupReads === 1
            ? { error: { message: 'Synthetic group outage' } }
            : { progress: null, activities: [] },
        ),
      })
    })
    try {
      await page.goto(`${hub.origin}/workspace/finance`)
      await page
        .getByRole('heading', { name: 'Workspace unlocked', exact: true })
        .waitFor()
      const started = page.waitForRequest((request) =>
        request.url().endsWith('/api/member/workspace/health'),
      )
      await page.evaluate(() => {
        window.history.pushState({}, '', '/workspace/health')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await started
      assert.equal(
        await page
          .getByRole('heading', { name: 'Workspace unlocked', exact: true })
          .count(),
        0,
      )
      release()
      await page.getByText('Synthetic group outage', { exact: true }).waitFor()
      assert.equal(
        await page
          .getByRole('heading', { name: 'Join this group', exact: true })
          .count(),
        0,
      )
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.focus()
      await page.keyboard.press('Enter')
      await page
        .getByRole('heading', { name: 'Join this group', exact: true })
        .waitFor()
      assert.equal(
        await page
          .getByLabel('I have read the group introduction.', { exact: true })
          .isChecked(),
        false,
      )
      assert.equal(
        await page
          .getByLabel(
            'I agree to follow these group rules and YOUNGO policies.',
            { exact: true },
          )
          .isChecked(),
        false,
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Unlock workspace', exact: true })
          .isDisabled(),
        true,
      )
      await page
        .getByLabel('I have read the group introduction.', { exact: true })
        .check()
      await page
        .getByLabel(
          'I agree to follow these group rules and YOUNGO policies.',
          { exact: true },
        )
        .check()
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/member/workspace/health/onboard') &&
          response.request().method() === 'POST',
      )
      await page
        .getByRole('button', { name: 'Unlock workspace', exact: true })
        .click()
      assert.equal((await saved).status(), 200)
      await page
        .getByRole('heading', { name: 'Workspace unlocked', exact: true })
        .waitFor()
    } finally {
      release()
      await hub.pool.query(
        'DELETE FROM wg_workspace_progress WHERE account_id=$1 AND wg_slug=$2',
        [hub.personas.member.id, 'health'],
      )
    }
  }, 'member')
})

test('other tabs clear private drafts on logout and authenticate account hints through the server', async () => {
  await withPage(async (page, context) => {
    const title = `Synthetic cross-tab private draft ${randomUUID()}`
    const response = await context.request.post(
      `${hub.origin}/api/member/mail/drafts`,
      {
        data: {
          title,
          html: '<p>Synthetic private draft body.</p>',
          scope: { type: 'working_group', wgSlug: 'finance' },
        },
      },
    )
    assert.equal(response.status(), 201)
    const draft = await response.json()
    const other = await context.newPage()
    try {
      await page.goto(`${hub.origin}/mail`)
      await page.getByText(title, { exact: true }).waitFor()
      await other.goto(`${hub.origin}/profile`)
      await other.getByRole('button', { name: 'Sign out', exact: true }).click()
      await page
        .getByRole('button', { name: 'Sign in & open hub', exact: true })
        .waitFor()
      assert.equal(await page.getByText(title, { exact: true }).count(), 0)
      await other
        .getByLabel('Email *', { exact: true })
        .fill(hub.personas.member.email)
      await other
        .getByLabel('Password *', { exact: true })
        .fill(hub.personas.member.password)
      await other
        .getByRole('button', { name: 'Sign in & open hub', exact: true })
        .click()
      await page
        .getByRole('heading', { name: 'Mail drafts', exact: true })
        .waitFor()
      assert.equal(await page.getByText(title, { exact: true }).count(), 0)
      const reach = await page.request.get(
        `${hub.origin}/api/member/mail/drafts`,
      )
      assert.equal((await reach.json()).reach.canDraft, false)

      let release
      const gate = new Promise((resolve) => {
        release = resolve
      })
      await page.route('**/api/auth/me', async (route) => {
        await gate
        await route.continue()
      })
      try {
        const checking = page.waitForRequest((request) =>
          request.url().endsWith('/api/auth/me'),
        )
        await other.evaluate(
          (operatorId) =>
            localStorage.setItem(
              'youngo-hub:session-account',
              JSON.stringify({ id: operatorId, role: 'admin', isAdmin: true }),
            ),
          hub.personas.operator.id,
        )
        await checking
        await page.getByText('Loading YOUNGO Hub...', { exact: true }).waitFor()
        assert.equal(
          await page
            .getByRole('heading', { name: 'Mail drafts', exact: true })
            .count(),
          0,
        )
        release()
        await page
          .getByRole('heading', { name: 'Mail drafts', exact: true })
          .waitFor()
        assert.equal(await page.getByText(title, { exact: true }).count(), 0)
        const current = await page.request.get(`${hub.origin}/api/auth/me`)
        assert.equal((await current.json()).account.id, hub.personas.member.id)
        assert.equal(
          (
            await (
              await page.request.get(`${hub.origin}/api/member/mail/drafts`)
            ).json()
          ).reach.canDraft,
          false,
        )
      } finally {
        release()
      }
    } finally {
      await other.close()
      await hub.pool.query('DELETE FROM mail_drafts WHERE id=$1', [draft.id])
    }
  }, 'contact')
})

test('Mail Desk retries failed reads without stale drafts and ignores outdated recipient results', async () => {
  await withPage(async (page, context) => {
    const title = `Synthetic refresh draft ${randomUUID()}`
    const saved = await context.request.post(
      `${hub.origin}/api/member/mail/drafts`,
      {
        data: {
          title,
          html: '<p>Synthetic private draft.</p>',
          scope: { type: 'working_group', wgSlug: 'finance' },
        },
      },
    )
    assert.equal(saved.status(), 201)
    const draft = await saved.json()
    let releaseRead, releaseSearch
    const readGate = new Promise((resolve) => {
      releaseRead = resolve
    })
    const searchGate = new Promise((resolve) => {
      releaseSearch = resolve
    })
    try {
      await page.goto(`${hub.origin}/mail`)
      await page.getByText(title, { exact: true }).waitFor()
      await page
        .getByLabel('Title', { exact: true })
        .fill('Synthetic unsaved composition')
      let reads = 0
      await page.route('**/api/member/mail/drafts', async (route) => {
        if (route.request().method() !== 'GET' || ++reads > 1)
          return route.continue()
        await readGate
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { message: 'Synthetic drafts outage' },
          }),
        })
      })
      await page
        .getByRole('button', { name: 'Refresh drafts', exact: true })
        .click()
      await page.getByText('Loading mail drafts…', { exact: true }).waitFor()
      assert.equal(await page.getByText(title, { exact: true }).count(), 0)
      assert.equal(
        await page
          .getByRole('button', { name: 'Review send', exact: true })
          .count(),
        0,
      )
      releaseRead()
      await page.getByText('Synthetic drafts outage', { exact: true }).waitFor()
      assert.equal(
        await page.getByText('No drafts yet.', { exact: true }).count(),
        0,
      )
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.getByText(title, { exact: true }).waitFor()
      assert.equal(
        await page.getByLabel('Title', { exact: true }).inputValue(),
        'Synthetic unsaved composition',
      )

      await page.route('**/api/member/mail/people?*', async (route) => {
        const old =
          new URL(route.request().url()).searchParams.get('q') === 'old'
        if (old) await searchGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            people: [
              {
                id: randomUUID(),
                name: old
                  ? 'Synthetic outdated recipient'
                  : 'Synthetic current recipient',
                email: 'synthetic@example.invalid',
              },
            ],
          }),
        })
      })
      await page
        .getByLabel('Audience', { exact: true })
        .selectOption('individual')
      const search = page.getByRole('textbox', {
        name: 'Search recipients',
        exact: true,
      })
      const started = page.waitForRequest((request) =>
        request.url().includes('/api/member/mail/people?q=old'),
      )
      await search.fill('old')
      await started
      await search.fill('current')
      await page
        .getByText('Synthetic current recipient', { exact: false })
        .waitFor()
      const late = page.waitForResponse((response) =>
        response.url().includes('/api/member/mail/people?q=old'),
      )
      releaseSearch()
      await late
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      assert.equal(
        await page
          .getByText('Synthetic outdated recipient', { exact: false })
          .count(),
        0,
      )
      assert.equal(
        await page
          .getByText('Synthetic current recipient', { exact: false })
          .isVisible(),
        true,
      )
      assert.equal(
        (
          await hub.pool.query('SELECT status FROM mail_drafts WHERE id=$1', [
            draft.id,
          ])
        ).rows[0].status,
        'draft',
      )
    } finally {
      releaseRead()
      releaseSearch()
      await hub.pool.query('DELETE FROM mail_drafts WHERE id=$1', [draft.id])
    }
  }, 'contact')
})

test('agent setup clears one-time secrets and passwords on failed refresh and denied access', async () => {
  await withPage(async (page) => {
    let keyId
    try {
      await page.goto(`${hub.origin}/account/agent`)
      await page
        .getByLabel('Current password', { exact: true })
        .fill(hub.personas.operator.password)
      const created = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/member/agent/keys') &&
          response.request().method() === 'POST',
      )
      await page
        .getByRole('button', { name: 'Create key', exact: true })
        .click()
      keyId = (await (await created).json()).id
      await page
        .getByRole('heading', { name: 'Copy this once', exact: true })
        .waitFor()
      await page
        .getByLabel('Current password', { exact: true })
        .fill(hub.personas.operator.password)
      let reads = 0
      await page.route('**/api/member/agent', async (route) => {
        if (++reads > 1) return route.continue()
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { message: 'Synthetic connector outage' },
          }),
        })
      })
      await page
        .getByRole('button', { name: 'Refresh connection', exact: true })
        .click()
      await page
        .getByText('Synthetic connector outage', { exact: true })
        .waitFor()
      assert.equal(
        await page
          .getByRole('heading', { name: 'Copy this once', exact: true })
          .count(),
        0,
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Create key', exact: true })
          .count(),
        0,
      )
      assert.equal(
        await page
          .getByRole('textbox', { name: 'MCP settings (JSON)', exact: true })
          .count(),
        0,
      )
      const retry = page.getByRole('button', { name: 'Retry', exact: true })
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.getByLabel('Current password', { exact: true }).waitFor()
      assert.equal(
        await page.getByLabel('Current password', { exact: true }).inputValue(),
        '',
      )
      assert.equal(
        await page
          .getByRole('heading', { name: 'Copy this once', exact: true })
          .count(),
        0,
      )
      // Return a boolean only, so a failed assertion cannot print a key.
      assert.equal(
        await page
          .getByRole('textbox', { name: 'MCP settings (JSON)', exact: true })
          .evaluate(
            (element) => !/yk_live_[A-Za-z0-9_-]{20,}/.test(element.value),
          ),
        true,
      )
      await hub.pool.query(
        "UPDATE hub_accounts SET hub_access_status='suspended' WHERE id=$1",
        [hub.personas.operator.id],
      )
      await page
        .getByRole('button', { name: 'Refresh connection', exact: true })
        .click()
      await retry.waitFor()
      assert.equal(
        await page.getByLabel('Current password', { exact: true }).count(),
        0,
      )
      assert.equal(
        await page
          .getByRole('textbox', { name: 'MCP settings (JSON)', exact: true })
          .count(),
        0,
      )
    } finally {
      await hub.pool.query(
        "UPDATE hub_accounts SET hub_access_status='active' WHERE id=$1",
        [hub.personas.operator.id],
      )
      if (keyId)
        await hub.pool.query(
          'DELETE FROM agent_keys WHERE id=$1 AND account_id=$2',
          [keyId, hub.personas.operator.id],
        )
    }
  }, 'operator')
})

test('Mail Desk previews follow current composition and recipient selection', async () => {
  await withPage(
    async (page) => {
      // Playwright's worker-blocking script reads navigator.serviceWorker inside
      // opaque sandbox frames. Block registration at the URL instead for this test.
      await page.route('**/sw.js', (route) =>
        route.fulfill({
          status: 404,
          body: 'Service workers disabled for this test.',
        }),
      )
      let releaseEmail, releaseCount
      const emailGate = new Promise((resolve) => {
        releaseEmail = resolve
      })
      const countGate = new Promise((resolve) => {
        releaseCount = resolve
      })
      let emails = 0,
        counts = 0
      await page.route('**/api/member/mail/render', async (route) => {
        const first = ++emails === 1
        if (first) await emailGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            html: first
              ? '<p>Synthetic outdated email</p>'
              : '<p>Synthetic current email</p>',
          }),
        })
      })
      await page.route('**/api/member/mail/preview', async (route) => {
        const first = ++counts === 1
        if (first) await countGate
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ count: first ? 7 : 1 }),
        })
      })
      try {
        await page.goto(`${hub.origin}/mail`)
        const title = page.getByLabel('Title', { exact: true })
        await title.fill('Synthetic original title')
        const preview = page.getByRole('button', {
          name: 'Preview email',
          exact: true,
        })
        const started = page.waitForRequest((request) =>
          request.url().endsWith('/api/member/mail/render'),
        )
        await preview.click()
        await started
        await title.fill('Synthetic revised title')
        releaseEmail()
        await page.waitForFunction(() =>
          [...document.querySelectorAll('button')].some(
            (button) =>
              button.textContent.trim() === 'Preview email' && !button.disabled,
          ),
        )
        assert.equal(
          await page.locator('iframe[title="Rendered email"]').count(),
          0,
        )
        await preview.click()
        await page
          .frameLocator('iframe[title="Rendered email"]')
          .getByText('Synthetic current email', { exact: true })
          .waitFor()
        await page
          .getByLabel('Link, optional', { exact: true })
          .fill('https://example.invalid/new-link')
        assert.equal(
          await page.locator('iframe[title="Rendered email"]').count(),
          0,
        )

        await page
          .getByLabel('Audience', { exact: true })
          .selectOption('individual')
        await page
          .getByRole('button', { name: 'Add myself', exact: true })
          .click()
        const counting = page.waitForRequest((request) =>
          request.url().endsWith('/api/member/mail/preview'),
        )
        await page
          .getByRole('button', { name: 'Count recipients', exact: true })
          .click()
        await counting
        await page.getByRole('button', { name: 'Remove', exact: true }).click()
        releaseCount()
        await page.waitForFunction(() =>
          [...document.querySelectorAll('button')].some(
            (button) =>
              button.textContent.trim() === 'Count recipients' &&
              !button.disabled,
          ),
        )
        assert.equal(
          await page
            .getByRole('button', { name: '7 recipients', exact: true })
            .count(),
          0,
        )
        await page
          .getByRole('button', { name: 'Add myself', exact: true })
          .click()
        await page
          .getByRole('button', { name: 'Count recipients', exact: true })
          .click()
        await page
          .getByRole('button', { name: '1 recipients', exact: true })
          .waitFor()
        await page.getByRole('button', { name: 'Remove', exact: true }).click()
        assert.equal(
          await page
            .getByRole('button', { name: '1 recipients', exact: true })
            .count(),
          0,
        )
        await page
          .getByRole('button', { name: 'Count recipients', exact: true })
          .waitFor()
      } finally {
        releaseEmail()
        releaseCount()
      }
    },
    'contact',
    undefined,
    'allow',
  )
})

test('focal overview retries outages and hides contacts and records during access rechecks', async () => {
  await withPage(
    async (page) => {
      let requests = 0
      let releaseRefresh
      const refreshGate = new Promise((resolve) => {
        releaseRefresh = resolve
      })
      const title = 'Synthetic focal decision'
      const contactName = 'Synthetic mandate contact'
      await page.route('**/api/member/focal/overview', async (route) => {
        const request = ++requests
        if (request === 3) await refreshGate
        const failed = request === 1 || request === 3
        await route.fulfill({
          status: request === 3 ? 403 : failed ? 503 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            failed
              ? {
                  error: {
                    message:
                      request === 3
                        ? 'Synthetic access denial'
                        : 'Synthetic overview outage',
                  },
                }
              : {
                  events: [],
                  submissions: [],
                  decisions:
                    request === 2
                      ? [
                          {
                            id: 'synthetic-focal-decision',
                            title,
                            bodyName: 'Synthetic body',
                            stage: 'discussion',
                          },
                        ]
                      : [],
                  mandateContacts:
                    request === 2
                      ? [
                          {
                            roleTitle: 'Synthetic mandate',
                            personName: contactName,
                            publicEmail: 'focal@example.invalid',
                          },
                        ]
                      : [],
                  groups: [],
                },
          ),
        })
      })
      const assertHidden = async () => {
        assert.equal(await page.getByText(title, { exact: true }).count(), 0)
        assert.equal(
          await page.getByText(contactName, { exact: true }).count(),
          0,
        )
        assert.equal(
          await page
            .getByRole('link', { name: 'focal@example.invalid', exact: true })
            .count(),
          0,
        )
        assert.equal(
          await page
            .getByText('No mandate contacts yet', { exact: true })
            .count(),
          0,
        )
        assert.equal(
          await page
            .getByText('No active decisions in your bodies', { exact: true })
            .count(),
          0,
        )
      }
      try {
        await page.goto(`${hub.origin}/focal`)
        const retry = page.getByRole('button', { name: 'Retry', exact: true })
        await retry.waitFor()
        await assertHidden()
        await retry.focus()
        await page.keyboard.press('Enter')
        await page.getByText(title, { exact: true }).waitFor()
        await page.getByText(contactName, { exact: true }).waitFor()
        const refresh = page.getByRole('button', {
          name: 'Refresh overview',
          exact: true,
        })
        await refresh.click()
        await page
          .getByRole('status')
          .filter({ hasText: 'Loading focal point overview…' })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        await assertHidden()
        releaseRefresh()
        await page
          .getByText('Synthetic access denial', { exact: true })
          .waitFor()
        await assertHidden()
        await retry.focus()
        await page.keyboard.press('Enter')
        await page
          .getByText('No mandate contacts yet', { exact: true })
          .waitFor()
        await page
          .getByText('No active decisions in your bodies', { exact: true })
          .waitFor()
        assert.equal(requests, 4)
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        releaseRefresh()
      }
    },
    'operator',
    { width: 390, height: 844 },
  )
})

test('contact overview distinguishes failed counts and ignores superseded membership reads', async () => {
  await withPage(
    async (page) => {
      let financeReads = 0
      let energyReads = 0
      let groupMode = 'populated'
      let releaseInitial, releaseLate, releaseGroups
      const initialGate = new Promise((resolve) => {
        releaseInitial = resolve
      })
      const lateGate = new Promise((resolve) => {
        releaseLate = resolve
      })
      const groupsGate = new Promise((resolve) => {
        releaseGroups = resolve
      })
      await page.route('**/api/groups', async (route) => {
        const mode = groupMode
        if (mode === 'failed') await groupsGate
        await route.fulfill({
          status: mode === 'failed' ? 503 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            mode === 'failed'
              ? { error: { message: 'Synthetic workspace outage' } }
              : {
                  items:
                    mode === 'empty'
                      ? []
                      : [
                          {
                            slug: 'finance',
                            name: 'Synthetic Finance',
                            focusLine: 'Synthetic finance work',
                          },
                          {
                            slug: 'energy',
                            name: 'Synthetic Energy',
                            focusLine: 'Synthetic energy work',
                          },
                        ],
                },
          ),
        })
      })
      await page.route('**/api/member/cp/*/members', async (route) => {
        const finance = route.request().url().includes('/finance/')
        const read = finance ? ++financeReads : ++energyReads
        if (finance && read === 1) await initialGate
        if (finance && read === 2) await lateGate
        const failed = !finance && read === 1
        await route.fulfill({
          status: failed ? 403 : 200,
          contentType: 'application/json',
          body: JSON.stringify(
            failed
              ? { error: { message: 'Synthetic membership denial' } }
              : {
                  items: finance
                    ? Array.from(
                        { length: read === 2 ? 9 : read === 1 ? 1 : 2 },
                        (_, index) => ({
                          id: `synthetic-${index}`,
                          status: index % 2 ? 'interested' : 'pending_approval',
                        }),
                      )
                    : [],
                },
          ),
        })
      })
      const total = page
        .locator('.metricCard')
        .filter({ hasText: 'Awaiting review' })
        .locator('strong')
      const financeCard = page.getByRole('link').filter({
        has: page.getByRole('heading', {
          name: 'Synthetic Finance',
          exact: true,
        }),
      })
      const energyCard = page.getByRole('link').filter({
        has: page.getByRole('heading', {
          name: 'Synthetic Energy',
          exact: true,
        }),
      })
      try {
        await page.goto(`${hub.origin}/cp`)
        await page
          .getByText('Checking pending reviews…', { exact: true })
          .waitFor()
        assert.equal(await total.textContent(), 'Checking…')
        assert.equal(await page.getByText('clear', { exact: true }).count(), 0)
        releaseInitial()
        const retry = page.getByRole('button', { name: 'Retry', exact: true })
        await retry.waitFor()
        assert.equal(await total.textContent(), 'Unavailable')
        await financeCard.getByText('1 pending', { exact: true }).waitFor()
        await energyCard
          .getByText('Review count unavailable', { exact: true })
          .waitFor()
        assert.equal(
          await energyCard.getByText('clear', { exact: true }).count(),
          0,
        )
        const lateStarted = page.waitForRequest((request) =>
          request.url().endsWith('/api/member/cp/finance/members'),
        )
        await retry.focus()
        await page.keyboard.press('Enter')
        await lateStarted
        await page
          .getByText('Checking pending reviews…', { exact: true })
          .waitFor()
        const refresh = page.getByRole('button', {
          name: 'Refresh workspaces',
          exact: true,
        })
        await refresh.click()
        await financeCard.getByText('2 pending', { exact: true }).waitFor()
        assert.equal(await total.textContent(), '2')
        await energyCard.getByText('clear', { exact: true }).waitFor()
        const lateResponse = page.waitForResponse((response) =>
          response.url().endsWith('/api/member/cp/finance/members'),
        )
        releaseLate()
        await (await lateResponse).finished()
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        )
        assert.equal(
          await financeCard.getByText('9 pending', { exact: true }).count(),
          0,
        )
        assert.equal(await total.textContent(), '2')
        groupMode = 'failed'
        await refresh.click()
        await page
          .getByText('Loading working group workspaces…', { exact: true })
          .waitFor()
        assert.equal(await refresh.isDisabled(), true)
        assert.equal(await financeCard.count(), 0)
        assert.equal(await total.textContent(), 'Checking…')
        releaseGroups()
        await page
          .getByText('Synthetic workspace outage', { exact: true })
          .waitFor()
        assert.equal(await total.textContent(), 'Unavailable')
        assert.equal(
          await page
            .getByText('No working groups available', { exact: true })
            .count(),
          0,
        )
        groupMode = 'empty'
        await retry.focus()
        await page.keyboard.press('Enter')
        await page
          .getByText('No working groups available', { exact: true })
          .waitFor()
        const bounds = await page.evaluate(() => ({
          width: innerWidth,
          content: document.documentElement.scrollWidth,
        }))
        assert.ok(bounds.content <= bounds.width + 1)
      } finally {
        releaseInitial()
        releaseLate()
        releaseGroups()
      }
    },
    'operator',
    { width: 390, height: 844 },
  )
})

test('mobile landing keeps visible About, join and labelled sign-in controls', async () => {
  await withPage(
    async (page) => {
      await page.goto(hub.origin)
      await page
        .getByRole('heading', { name: 'What is happening in YOUNGO?' })
        .waitFor()
      assert.ok(await page.locator('.platformHeaderAbout').isVisible())
      assert.equal(
        await page.locator('.platformHeaderAbout').getAttribute('href'),
        '/about',
      )
      assert.ok(await page.locator('.platformJoinButton').isVisible())
      assert.ok(await page.getByLabel('Email *', { exact: true }).isVisible())
      const bounds = await page.evaluate(() => ({
        width: innerWidth,
        content: document.documentElement.scrollWidth,
      }))
      assert.ok(
        bounds.content <= bounds.width + 1,
        'The mobile page must not overflow horizontally.',
      )
    },
    undefined,
    { width: 390, height: 844 },
  )
})

test('member signs in through the browser and reloads with an HttpOnly session', async () => {
  await withPage(async (page, context) => {
    await page.goto(hub.origin)
    await page
      .getByLabel('Email *', { exact: true })
      .fill(hub.personas.member.email)
    await page
      .getByLabel('Password *', { exact: true })
      .fill(hub.personas.member.password)
    await page
      .getByRole('button', { name: 'Sign in & open hub', exact: true })
      .click()
    await page
      .getByRole('heading', { name: 'Your week in YOUNGO', exact: true })
      .waitFor()
    const cookie = (await context.cookies()).find(
      (c) => c.name === 'youngo_session',
    )
    assert.ok(cookie?.httpOnly)
    assert.equal(cookie.sameSite, 'Lax')
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await page
      .getByRole('heading', { name: 'Your week in YOUNGO', exact: true })
      .waitFor()
  })
})

test('pending members can reach onboarding without gaining the content workspace', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/onboarding/course`)
    await page
      .getByRole('heading', { name: 'Membership course', exact: true })
      .waitFor()
    assert.equal(
      (await page.request.get(`${hub.origin}/api/member/content`)).status(),
      403,
    )
  }, 'pending')
})

test('Intelligence renders evidence and a verification caveat for a member', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/intelligence`)
    await page
      .getByLabel('Search or ask a question', { exact: true })
      .fill(hub.event.title)
    await page.getByRole('button', { name: 'Search Hub', exact: true }).click()
    await page.locator('.intelligenceCaveat').first().waitFor()
    assert.match(
      await page.locator('.intelligenceCaveat').first().innerText(),
      /verif/i,
    )
    const evidence = page.locator('.intelligenceEvidence').filter({
      has: page.getByRole('heading', { name: hub.event.title, exact: true }),
    })
    await evidence.first().waitFor()
    assert.equal(
      await evidence
        .first()
        .getByRole('link', { name: 'Open', exact: true })
        .getAttribute('href'),
      `/calendar/${hub.event.slug}`,
    )
    assert.equal(
      (await page.request.get(`${hub.origin}/api/member/content`)).status(),
      403,
    )
  }, 'member')
})

test('operator creates and revokes a personal key through the account page', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/account/agent`)
    await page
      .getByRole('heading', { name: 'Connect an agent', exact: true })
      .waitFor()
    await page
      .getByLabel('Current password', { exact: true })
      .fill(hub.personas.operator.password)
    await page.getByRole('button', { name: 'Create key', exact: true }).click()
    await page
      .getByRole('heading', { name: 'Copy this once', exact: true })
      .waitFor()
    await page.getByRole('button', { name: 'Revoke', exact: true }).waitFor()
    await page
      .getByLabel('Current password', { exact: true })
      .fill(hub.personas.operator.password)
    await page.getByRole('button', { name: 'Revoke', exact: true }).click()
    await page.getByText('revoked', { exact: false }).first().waitFor()
    assert.equal(
      await page
        .getByRole('heading', { name: 'Copy this once', exact: true })
        .count(),
      0,
    )
  }, 'operator')
})

test('a contact saves a Mail Desk draft, with no queued delivery', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/mail`)
    await page
      .getByRole('heading', { name: 'Mail drafts', exact: true })
      .waitFor()
    const title = `Synthetic browser draft ${randomUUID()}`
    await page
      .getByLabel('Working group', { exact: true })
      .selectOption('finance')
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page
      .locator('[contenteditable="true"]')
      .fill('Synthetic message saved for later human review.')
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/member/mail/drafts') &&
        r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Save draft', exact: true }).click()
    const response = await saved
    assert.equal(response.status(), 201)
    await page.getByText(title, { exact: true }).waitFor()
    const stored = await hub.pool.query(
      'SELECT status FROM mail_drafts WHERE title=$1',
      [title],
    )
    assert.equal(stored.rows[0].status, 'draft')
  }, 'contact')
})

test('an independent operator can review a draft through Content studio', async () => {
  const cookie = await hub.login('editor')
  const title = `Synthetic browser review ${randomUUID()}`
  const draft = await hub.request('/api/member/content/drafts', {
    cookie,
    body: {
      contentType: 'event',
      payload: {
        ...hub.event,
        slug: `synthetic-browser-${randomUUID()}`,
        title,
      },
    },
  })
  assert.equal(draft.response.status, 201)
  const id = draft.data.item.id
  assert.equal(
    (
      await hub.request(`/api/member/content/drafts/${id}/submit`, {
        cookie,
        body: {},
      })
    ).response.status,
    200,
  )
  await withPage(async (page) => {
    page.on('dialog', (dialog) => dialog.accept())
    await page.goto(`${hub.origin}/staff/content`)
    await page
      .getByRole('heading', { name: 'Content studio', exact: true })
      .waitFor()
    const card = page
      .locator('.card')
      .filter({ has: page.getByText(title, { exact: true }) })
      .last()
    await card.getByRole('button', { name: 'Review', exact: true }).click()
    const panel = page.getByRole('dialog', { name: title })
    await panel.getByText('As members see it', { exact: true }).waitFor()
    await panel.getByRole('button', { name: 'Approve', exact: true }).click()
    await panel.getByRole('button', { name: 'Publish', exact: true }).waitFor()
    assert.equal(
      (await hub.request(`/api/events/${draft.data.item.contentKey}`)).response
        .status,
      404,
    )
  }, 'reviewer')
})

test('a contact does not get the external address field and can still review a group draft', async () => {
  await withPage(async (page) => {
    await page.goto(`${hub.origin}/mail`)
    await page
      .getByRole('heading', { name: 'Mail drafts', exact: true })
      .waitFor()
    assert.equal(await page.getByLabel('Email addresses').count(), 0)
    const title = `Synthetic group review ${randomUUID()}`
    await page
      .getByLabel('Working group', { exact: true })
      .selectOption('finance')
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page
      .locator('[contenteditable="true"]')
      .fill('Synthetic message saved for later human review.')
    await page.getByRole('button', { name: 'Save draft', exact: true }).click()
    const row = page.locator('li').filter({ hasText: title })
    await row.getByRole('button', { name: 'Review send', exact: true }).click()
    await row
      .getByRole('button', { name: 'Confirm and queue', exact: true })
      .click()
    await row.getByText('Queued for', { exact: false }).waitFor()
    const stored = await hub.pool.query(
      'SELECT id, status FROM mail_drafts WHERE title=$1',
      [title],
    )
    assert.equal(stored.rows[0].status, 'queued')
    await hub.pool.query(
      `DELETE FROM notification_outbox
        WHERE source_type = 'mail_draft' AND source_id = $1`,
      [stored.rows[0].id],
    )
    await hub.pool.query('DELETE FROM mail_drafts WHERE id=$1', [
      stored.rows[0].id,
    ])
  }, 'contact')
})

test('an operator reviews a typed address without queueing while external sending is off', async () => {
  const evidence = path.join('docs', 'mail-desk-external-evidence')
  mkdirSync(evidence, { recursive: true })
  await withPage(async (page, context) => {
    const title = `Synthetic external review ${randomUUID()}`
    const address = `desk-${randomUUID()}@example.invalid`
    const saved = await context.request.post(
      `${hub.origin}/api/member/mail/drafts`,
      {
        data: {
          title,
          html: '<p>Synthetic message saved for later human review.</p>',
          scope: { type: 'individual', externalEmails: [address] },
        },
      },
    )
    assert.equal(saved.status(), 201)
    const draft = await saved.json()
    let releaseReview
    const reviewGate = new Promise((resolve) => {
      releaseReview = resolve
    })
    try {
      await page.goto(`${hub.origin}/mail`)
      await page
        .getByLabel('Audience', { exact: true })
        .selectOption('individual')
      const addresses = page.getByLabel('Email addresses', { exact: true })
      await addresses.waitFor()
      await addresses.fill('not-an-email')
      await addresses.press('Enter')
      await page
        .getByRole('alert')
        .filter({ hasText: 'not a single mailbox' })
        .waitFor()
      await addresses.fill(
        Array.from(
          { length: 21 },
          (_, index) => `overflow-${index}@example.invalid`,
        ).join(', '),
      )
      await addresses.press('Enter')
      await page
        .getByRole('alert')
        .filter({ hasText: 'Choose at most 20 recipients' })
        .waitFor()
      assert.equal(
        await page
          .getByText('overflow-0@example.invalid', { exact: true })
          .count(),
        0,
      )
      await addresses.fill(`kept-${address}`)
      await addresses.press('Enter')
      await page.getByText(`kept-${address}`, { exact: true }).waitFor()
      await page.screenshot({
        path: path.join(evidence, 'address-entry.png'),
        fullPage: true,
      })
      await addresses.press('Backspace')
      assert.equal(
        await page.getByText(`kept-${address}`, { exact: true }).count(),
        0,
      )

      const row = page.locator('li').filter({ hasText: title })
      await row
        .getByRole('button', { name: 'Review send', exact: true })
        .click()
      const confirm = row.getByRole('button', {
        name: 'Confirm and queue',
        exact: true,
      })
      await confirm.waitFor()
      assert.equal(await confirm.isDisabled(), true)
      await row.getByText(address, { exact: true }).waitFor()
      await row
        .getByText('External sending is switched off', { exact: false })
        .waitFor()
      await page.screenshot({
        path: path.join(evidence, 'review-disabled.png'),
        fullPage: true,
      })
      await page
        .getByLabel('Title', { exact: true })
        .fill('Synthetic changed title')
      await page
        .getByText('This review is out of date', { exact: false })
        .waitFor()
      assert.equal(await confirm.count(), 0)

      await row.getByRole('button', { name: 'Edit', exact: true }).click()
      await page.getByText(address, { exact: true }).waitFor()

      let reviewed = false
      await page.route('**/api/member/mail/drafts/*/review', async (route) => {
        if (reviewed) return route.continue()
        reviewed = true
        await reviewGate
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            reviewId: randomUUID(),
            revision: draft.revision,
            subject: 'Synthetic stale subject',
            html: '<p>Synthetic stale review body for the desk.</p>',
            from: 'hub@example.invalid',
            replyTo: null,
            scopeType: 'individual',
            count: 1,
            excluded: 0,
            destinations: [{ kind: 'address', email: 'late@example.invalid' }],
            externalSendEnabled: true,
            externalBlocked: false,
          }),
        })
      })
      await row
        .getByRole('button', { name: 'Review send', exact: true })
        .click()
      await page
        .getByLabel('Title', { exact: true })
        .fill('Synthetic title after the review request')
      releaseReview()
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      )
      assert.equal(
        await page
          .getByRole('button', { name: 'Confirm and queue', exact: true })
          .count(),
        0,
      )
      assert.equal(
        await page
          .getByText('Synthetic stale subject', { exact: true })
          .count(),
        0,
      )
      assert.equal(
        (
          await hub.pool.query('SELECT status FROM mail_drafts WHERE id=$1', [
            draft.id,
          ])
        ).rows[0].status,
        'draft',
      )
    } finally {
      releaseReview()
      await hub.pool.query('DELETE FROM mail_drafts WHERE id=$1', [draft.id])
    }
  }, 'operator')
})
