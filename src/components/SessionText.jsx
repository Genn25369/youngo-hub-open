import { useMemo } from 'react'
import { parseSessionText } from '../../shared/sessionLayout.js'
import { LinkedText } from './LinkedText.jsx'

/**
 * Renders session text in the template layout (hook, intro, agenda list, date,
 * closing line, sign-off). Text that does not follow the template renders as
 * the plain paragraphs it always did.
 */
export function SessionText({ text, paraClassName = '' }) {
  const parsed = useMemo(() => parseSessionText(text), [text])
  return parsed.blocks.map((block, index) => {
    if (block.type === 'hook')
      return (
        <p key={index} className="sessionHook">
          <LinkedText text={block.text} />
        </p>
      )
    if (block.type === 'agenda')
      return (
        <div key={index} className="sessionAgenda">
          {block.title && <h3 className="sessionAgendaTitle">{block.title}</h3>}
          <ul>
            {block.items.map((item, i) => (
              <li key={i}>
                <span className="sessionEmoji" aria-hidden>
                  {item.emoji || '•'}
                </span>
                <span>
                  <LinkedText text={item.text} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )
    if (block.type === 'when')
      return (
        <p key={index} className="sessionWhen mono">
          <LinkedText text={block.text} />
        </p>
      )
    if (block.type === 'signoff')
      return (
        <p key={index} className="sessionSignoff">
          {block.text.replace(/^[—–-]\s*/, '— ')}
        </p>
      )
    return (
      <p key={index} className={paraClassName}>
        <LinkedText text={block.text} />
      </p>
    )
  })
}
