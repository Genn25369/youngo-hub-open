import test from 'node:test'
import assert from 'node:assert/strict'
import {
  linkSegments,
  linkTextToPlain,
  linkTextVisible,
  safeHref,
} from '../shared/linkText.js'
import { renderLinkedText } from '../src/components/LinkedText.jsx'

const EPG =
  'https://docs.google.com/document/d/Example0000000000000000000000000000000000048/edit?usp=drivesdk'

const links = (text) =>
  linkSegments(text).filter((segment) => segment.type === 'link')

test('bare http(s) URLs become links, trailing punctuation stays text', () => {
  const segments = linkSegments(`Read it at ${EPG}. Thanks`)
  assert.deepEqual(segments, [
    { type: 'text', text: 'Read it at ' },
    { type: 'link', text: EPG, href: EPG, external: true, bare: true },
    { type: 'text', text: '. Thanks' },
  ])
  assert.equal(
    links('(see https://example.org/a)')[0].href,
    'https://example.org/a',
  )
  assert.equal(
    links('https://en.wikipedia.org/wiki/Foo_(bar)')[0].href,
    'https://en.wikipedia.org/wiki/Foo_(bar)',
  )
})

test('markdown links with allowed targets', () => {
  const segments = linkSegments(`Comment on the [EPG draft](${EPG}) today`)
  assert.equal(segments.length, 3)
  assert.deepEqual(segments[1], {
    type: 'link',
    text: 'EPG draft',
    href: EPG,
    external: true,
  })
  const mail = links('Write to [the team](mailto:reforms@example.org)')[0]
  assert.equal(mail.href, 'mailto:reforms@example.org')
  assert.equal(mail.external, false)
})

test('javascript:, data: and other schemes stay plain text', () => {
  for (const text of [
    '[click](javascript:alert(1))',
    '[click](JaVaScRiPt:alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '[x](vbscript:msgbox)',
    '[x](/relative/path)',
    '[x](//evil.example)',
    '[x](https://user:pass@example.org)',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '[x](java\nscript:alert(1))',
  ]) {
    assert.deepEqual(links(text), [], text)
    assert.equal(
      linkSegments(text)
        .map((s) => s.text)
        .join(''),
      text,
    )
  }
  assert.equal(safeHref('javascript:alert(1)'), null)
  assert.equal(safeHref('data:text/plain,hi'), null)
  assert.equal(safeHref('https://example.org'), 'https://example.org/')
})

test('text is never interpreted as HTML and line breaks are kept', () => {
  const nodes = renderLinkedText('<b>hi</b>\nsecond [doc](https://a.org/x)')
  const anchor = nodes.find((node) => node.type === 'a')
  assert.equal(anchor.props.href, 'https://a.org/x')
  assert.equal(anchor.props.target, '_blank')
  assert.equal(anchor.props.rel, 'noopener noreferrer')
  assert.equal(anchor.props.children, 'doc')
  assert.ok(nodes.some((node) => node.type === 'br'))
  assert.ok(
    nodes.some((node) => node.props?.children === '<b>hi</b>'),
    'markup stays literal text',
  )
  for (const node of nodes)
    assert.equal(node.props?.dangerouslySetInnerHTML, undefined)
  const unsafe = renderLinkedText('[x](javascript:alert(1))')
  assert.ok(unsafe.every((node) => node.type !== 'a'))
})

test('mailto links do not open a new tab', () => {
  const [anchor] = renderLinkedText('[mail](mailto:a@b.org)')
  assert.equal(anchor.props.target, undefined)
})

test('plain-text degradation for email and push', () => {
  assert.equal(
    linkTextToPlain(`See the [EPG draft](${EPG}) and ${EPG}`),
    `See the EPG draft (${EPG}) and ${EPG}`,
  )
  assert.equal(
    linkTextToPlain('[x](javascript:alert(1))'),
    '[x](javascript:alert(1))',
  )
  assert.equal(linkTextVisible(`the [EPG draft](${EPG})`), 'the EPG draft')
})
