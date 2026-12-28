import { useEffect, useRef, useState } from 'react'
import { Button } from './ui.jsx'

const COMMANDS = [
  ['bold', 'Bold'],
  ['italic', 'Italic'],
  ['underline', 'Underline'],
  ['insertUnorderedList', 'List'],
  ['insertOrderedList', 'Numbered'],
]

export function HtmlEmailEditor({ value, onChange }) {
  const editor = useRef(null)
  const [link, setLink] = useState('')

  useEffect(() => {
    const node = editor.current
    if (!node || document.activeElement === node) return
    if ((value || '') !== node.innerHTML) node.innerHTML = value || '<p></p>'
  }, [value])

  const sync = () => onChange(editor.current?.innerHTML || '')

  const run = (command, argument = null) => {
    editor.current?.focus()
    document.execCommand(command, false, argument)
    sync()
  }

  const addLink = () => {
    const href = link.trim()
    if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href)) return
    run('createLink', href)
    setLink('')
  }

  return (
    <div className="htmlMail">
      <div
        className="htmlMailToolbar"
        role="toolbar"
        aria-label="Email formatting"
      >
        {COMMANDS.map(([command, label]) => (
          <Button key={command} sm type="button" onClick={() => run(command)}>
            {label}
          </Button>
        ))}
        <Button sm type="button" onClick={() => run('formatBlock', 'h2')}>
          Heading
        </Button>
        <Button sm type="button" onClick={() => run('removeFormat')}>
          Clear
        </Button>
        <label className="htmlMailLink">
          <span className="meta">Link</span>
          <input
            className="input"
            value={link}
            placeholder="https://"
            onChange={(event) => setLink(event.target.value)}
          />
          <Button sm type="button" onClick={addLink}>
            Add
          </Button>
        </label>
      </div>
      <div className="htmlMailCanvas">
        <div className="htmlMailBar" aria-hidden />
        <div
          ref={editor}
          className="htmlMailBody"
          contentEditable
          role="textbox"
          aria-multiline="true"
          aria-label="Email message"
          onInput={sync}
          suppressContentEditableWarning
        />
      </div>
    </div>
  )
}
