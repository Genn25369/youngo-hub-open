import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PUBLIC_PAGE_DEFAULTS,
  publicPageDocument,
  validatePublicPage,
} from '../shared/publicPages.js'

test('public page contracts retain baseline sections and credits and exclude account metadata', () => {
  for (const page of Object.values(PUBLIC_PAGE_DEFAULTS)) {
    assert.equal(validatePublicPage(page).ok, true)
    const document = publicPageDocument(page)
    assert.equal('baseRevisionId' in document, false)
    assert.deepEqual(document.sourceCredits, page.sourceCredits)
  }
  for (const patch of [
    { email: 'private@example.invalid' },
    { account: { token: 'secret' } },
    { slug: 'private-project' },
    { sections: [null] },
    { sections: {} },
    { sourceCredits: [] },
    { baseRevisionId: 'not-a-uuid' },
    {
      sections: [
        {
          id: 'x',
          title: 'Title',
          body: 'Public body text',
          linkLabel: 'Unsafe',
          linkUrl: 'javascript:alert(1)',
        },
      ],
    },
    {
      sections: [
        {
          id: 'x',
          title: 'Title',
          body: 'Public body text',
          linkLabel: 'Secret',
          linkUrl: 'https://user:password@example.invalid/',
        },
      ],
    },
    {
      sections: [
        {
          id: 'x',
          title: 'Title',
          body: 'Public body text',
          guardian: 'private',
        },
      ],
    },
  ])
    assert.equal(
      validatePublicPage({ ...PUBLIC_PAGE_DEFAULTS.faq, ...patch }).ok,
      false,
    )
  assert.throws(
    () => publicPageDocument({ ...PUBLIC_PAGE_DEFAULTS.faq, email: 'private' }),
    /Invalid/,
  )
})
