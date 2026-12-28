import test from 'node:test'
import assert from 'node:assert/strict'
import { emailPlainText, sanitizeEmailHtml } from '../shared/emailHtml.js'
import { renderEmailTemplate } from '../server/lib/notifications/templates.js'

test('email html drops scripts and keeps a safe link', () => {
  const html = sanitizeEmailHtml(
    '<p>Hello <script>alert(1)</script><strong>team</strong></p><a href="javascript:alert(1)">bad</a><a href="https://youngohub.org/groups">ACE</a>',
  )
  assert.equal(html.includes('script'), false)
  assert.equal(html.includes('javascript:'), false)
  assert.equal(html.includes('https://youngohub.org/groups'), true)
  assert.equal(emailPlainText(html).includes('Hello'), true)
})

test('a formatted draft renders inside the Hub email shell', async () => {
  const rendered = await renderEmailTemplate('group_mail', {
    title: 'ACE call',
    html: '<p>Join <strong>Thursday</strong>.</p>',
    message: 'Join Thursday.',
    actionUrl: 'https://youngohub.org/groups/ace',
    actionLabel: 'Open the group',
  })
  assert.equal(rendered.html.includes('Thursday'), true)
  assert.equal(rendered.html.includes('<script'), false)
  assert.equal(rendered.subject, 'ACE call')
})

test('email html never lets a nested script fragment through', () => {
  const html = sanitizeEmailHtml(
    '<scr<script>x</script>ipt>alert(1)</script><p>ok</p>',
  )
  assert.doesNotMatch(html, /<(?!\/?p>)/)
  assert.match(html, /<p>ok<\/p>/)
  assert.equal(sanitizeEmailHtml('<script>never closed <p>gone</p>'), '')
  assert.equal(
    sanitizeEmailHtml('<!-- <script>x</script> --><p>c</p>'),
    '<p>c</p>',
  )
})

test('email html escapes entity-encoded text once and decodes it once', () => {
  const html = sanitizeEmailHtml('<p>Tom &amp; Jerry: &lt;b&gt;</p>')
  assert.equal(html, '<p>Tom &amp; Jerry: &lt;b&gt;</p>')
  assert.equal(emailPlainText(html), 'Tom & Jerry: <b>')
  assert.equal(
    emailPlainText('<p>&amp;lt;not a tag&amp;gt;</p>'),
    '&lt;not a tag&gt;',
  )
})

test('email html balances loose text, lists, and paragraphs', () => {
  assert.equal(
    sanitizeEmailHtml('Loose text<p></p>'),
    '<p>Loose text</p><p></p>',
  )
  assert.equal(
    sanitizeEmailHtml('<ul><li>one<li>two</ul><p>a<p>b'),
    '<ul><li>one</li><li>two</li></ul><p>a</p><p>b</p>',
  )
})

test('email html drops attributes and unsafe links but keeps their text', () => {
  const html = sanitizeEmailHtml(
    '<p onclick="x()">Hi <b>all</b></p><a href="javascript:alert(1)">bad</a><a href="https://youngo.test">ok</a>',
  )
  assert.equal(
    html,
    '<p>Hi <strong>all</strong></p><p>bad<a href="https://youngo.test/">ok</a></p>',
  )
})
