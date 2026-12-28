import { Fragment, createElement } from 'react'
import { linkSegments } from '../../shared/linkText.js'

/**
 * React elements for text with safe inline links (see shared/linkText.js).
 * Line breaks become <br>. No HTML from the text is ever interpreted.
 */
export function renderLinkedText(text, { breaks = true, linkClassName } = {}) {
  const out = []
  linkSegments(text).forEach((segment, index) => {
    if (segment.type === 'link') {
      out.push(
        createElement(
          'a',
          {
            key: `l${index}`,
            href: segment.href,
            className: linkClassName || 'inlineLink textLink',
            ...(segment.external
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {}),
          },
          segment.text,
        ),
      )
      return
    }
    if (!breaks || !segment.text.includes('\n')) {
      out.push(createElement(Fragment, { key: `t${index}` }, segment.text))
      return
    }
    segment.text.split('\n').forEach((line, lineIndex) => {
      if (lineIndex > 0)
        out.push(createElement('br', { key: `b${index}-${lineIndex}` }))
      if (line)
        out.push(
          createElement(Fragment, { key: `t${index}-${lineIndex}` }, line),
        )
    })
  })
  return out
}

/** <LinkedText text="See [the draft](https://…)" /> */
export function LinkedText({ text, breaks = true, linkClassName }) {
  return renderLinkedText(text, { breaks, linkClassName })
}
