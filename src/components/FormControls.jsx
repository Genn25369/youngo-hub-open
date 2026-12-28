import { useId, useRef, useState } from 'react'

const PRESS_SLOP = 10

// Safari blurs a focused field before it delivers the click on a menu option,
// and relatedTarget is null, so the menu unmounts and the choice is lost.
function closeWhenFocusLeaves(event, pressed, close) {
  const field = event.currentTarget
  if (field.contains(event.relatedTarget)) return
  if (pressed.current) return
  setTimeout(() => {
    if (!field.isConnected || pressed.current) return
    if (field.contains(document.activeElement)) return
    close()
  }, 0)
}

export function FieldError({ msg, id }) {
  if (!msg) return null
  return (
    <span className="fieldError" id={id} role="alert">
      {msg}
    </span>
  )
}

function matchingOptions(options, query) {
  const normalized = query.trim().toLocaleLowerCase()
  return normalized
    ? options.filter((option) =>
        option.label.toLocaleLowerCase().includes(normalized),
      )
    : options
}

/** Native date field with the same field chrome as other form controls. */
export function DatePicker({ label, value, onChange, error, min, max }) {
  return (
    <label className={`field${error ? ' hasError' : ''}`}>
      <span>{label}</span>
      <input
        className="input"
        type="date"
        value={value || ''}
        min={min || undefined}
        max={max || undefined}
        aria-invalid={!!error}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError msg={error} />
    </label>
  )
}

export function SearchableSelect({
  label,
  options,
  value,
  onChange,
  error,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  onOpen,
  className = '',
  hideLabel = false,
  disabled = false,
  children,
}) {
  const listboxId = useId()
  const inputRef = useRef(null)
  const pressRef = useRef(null)
  const skipClick = useRef(false)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const selected = options.find((option) => option.value === value)
  const visibleOptions = matchingOptions(options, query)

  const closeMenu = () => {
    setQuery('')
    setOpen(false)
    setActiveIndex(0)
  }

  const selectOption = (nextValue) => {
    onChange(nextValue)
    closeMenu()
  }

  const rememberPress = (event) => {
    if (event.button != null && event.button !== 0) return
    // A mouse press would move focus and blur the field. Touch must still scroll.
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
      event.preventDefault()
    }
    pressRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
  }

  const releasePress = (event, nextValue) => {
    const start = pressRef.current
    pressRef.current = null
    if (!start || start.id !== event.pointerId) return
    const moved =
      Math.hypot(event.clientX - start.x, event.clientY - start.y) > PRESS_SLOP
    if (moved) {
      skipClick.current = true
      setTimeout(() => {
        skipClick.current = false
      }, 0)
      if (!inputRef.current || document.activeElement !== inputRef.current) {
        closeMenu()
      }
      return
    }
    onChange(nextValue)
    setQuery('')
    setActiveIndex(0)
    // The click that follows pointerup must hit this option. Closing or
    // blurring now lets Safari deliver it to the control underneath.
    skipClick.current = true
    setTimeout(() => {
      skipClick.current = false
      setOpen(false)
      inputRef.current?.blur()
    }, 0)
  }

  return (
    <div
      className={`field${error ? ' hasError' : ''} comboField ${className}`.trim()}
      onBlur={(event) => closeWhenFocusLeaves(event, pressRef, closeMenu)}
    >
      <span className={hideLabel ? 'srOnly' : undefined}>{label}</span>
      <input
        ref={inputRef}
        className="input"
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && visibleOptions.length
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-autocomplete="list"
        aria-invalid={!!error}
        disabled={disabled}
        value={open ? query : selected?.label || ''}
        placeholder={open ? searchPlaceholder : placeholder}
        onFocus={() => {
          setQuery('')
          setOpen(true)
          setActiveIndex(0)
          onOpen?.()
        }}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
          setActiveIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            setQuery('')
            event.currentTarget.blur()
          } else if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((current) =>
              Math.min(current + 1, Math.max(visibleOptions.length - 1, 0)),
            )
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((current) => Math.max(current - 1, 0))
          } else if (event.key === 'Enter' && open && visibleOptions.length) {
            event.preventDefault()
            selectOption(visibleOptions[activeIndex].value)
          }
        }}
      />
      {open && (
        <div
          className="comboMenu"
          id={listboxId}
          role="listbox"
          aria-label={label}
        >
          {visibleOptions.length ? (
            visibleOptions.map((option, index) => (
              <button
                key={option.value}
                id={`${listboxId}-option-${index}`}
                className="comboOption"
                type="button"
                role="option"
                aria-selected={option.value === value}
                title={option.label}
                onMouseEnter={() => setActiveIndex(index)}
                onPointerDown={(event) => {
                  rememberPress(event)
                  if (event.button != null && event.button !== 0) return
                  const stop = (upEvent) => {
                    window.removeEventListener('pointerup', stop)
                    window.removeEventListener('pointercancel', stop)
                    if (upEvent.type === 'pointercancel') {
                      pressRef.current = null
                      if (document.activeElement !== inputRef.current)
                        closeMenu()
                      return
                    }
                    releasePress(upEvent, option.value)
                  }
                  window.addEventListener('pointerup', stop)
                  window.addEventListener('pointercancel', stop)
                }}
                onMouseDown={(event) => {
                  if (event.button !== 0) return
                  event.preventDefault()
                }}
                onClick={() => {
                  if (skipClick.current) {
                    skipClick.current = false
                    return
                  }
                  selectOption(option.value)
                }}
              >
                <span className="comboOptionLabel">{option.label}</span>
              </button>
            ))
          ) : (
            <span className="metaMuted comboEmpty">
              {options.length ? 'No matches' : 'Loading…'}
            </span>
          )}
        </div>
      )}
      <FieldError msg={error} />
      {children}
    </div>
  )
}

export function MultiSelectDropdown({
  label,
  options,
  selected,
  onToggle,
  error,
  hideLabel = false,
}) {
  const listboxId = useId()
  const pressRef = useRef(null)
  const toggledByPointer = useRef(false)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const selectedLabels = options
    .filter((option) => selected.includes(option.value))
    .map((option) => option.label)
  const visibleOptions = matchingOptions(options, query)

  return (
    <div
      className={`field${error ? ' hasError' : ''} comboField`}
      onBlur={(event) =>
        closeWhenFocusLeaves(event, pressRef, () => {
          setOpen(false)
          setQuery('')
        })
      }
    >
      <span className={hideLabel ? 'srOnly' : undefined}>{label}</span>
      <input
        className="input"
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && visibleOptions.length
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-autocomplete="list"
        aria-invalid={!!error}
        value={query}
        placeholder={
          selectedLabels.length
            ? `${selectedLabels.length} selected: ${selectedLabels.join(', ')}`
            : 'Type to search…'
        }
        onFocus={() => {
          setOpen(true)
          setActiveIndex(0)
        }}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
          setActiveIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            setQuery('')
            event.currentTarget.blur()
          } else if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((current) =>
              Math.min(current + 1, Math.max(visibleOptions.length - 1, 0)),
            )
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((current) => Math.max(current - 1, 0))
          } else if (event.key === 'Enter' && open && visibleOptions.length) {
            event.preventDefault()
            onToggle(visibleOptions[activeIndex].value)
            setQuery('')
            setActiveIndex(0)
          }
        }}
      />
      {open && (
        <div
          className="comboMenu"
          id={listboxId}
          role="listbox"
          aria-label={label}
          aria-multiselectable="true"
        >
          {visibleOptions.length ? (
            visibleOptions.map((option, index) => (
              <label
                key={option.value}
                id={`${listboxId}-option-${index}`}
                className="comboOption comboOptionMulti"
                role="option"
                aria-selected={selected.includes(option.value)}
                tabIndex={-1}
                onMouseEnter={() => setActiveIndex(index)}
                onPointerDown={(event) => {
                  if (event.button != null && event.button !== 0) return
                  if (
                    event.pointerType === 'mouse' ||
                    event.pointerType === 'pen'
                  ) {
                    event.preventDefault()
                  }
                  const start = {
                    id: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                  }
                  pressRef.current = start
                  const stop = (upEvent) => {
                    window.removeEventListener('pointerup', stop)
                    window.removeEventListener('pointercancel', stop)
                    pressRef.current = null
                    if (upEvent.type === 'pointercancel') return
                    if (upEvent.pointerId !== start.id) return
                    const moved =
                      Math.hypot(
                        upEvent.clientX - start.x,
                        upEvent.clientY - start.y,
                      ) > PRESS_SLOP
                    if (moved) return
                    toggledByPointer.current = true
                    onToggle(option.value)
                  }
                  window.addEventListener('pointerup', stop)
                  window.addEventListener('pointercancel', stop)
                }}
                onMouseDown={(event) => {
                  if (event.button !== 0) return
                  event.preventDefault()
                }}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(option.value)}
                  onChange={() => {
                    if (toggledByPointer.current) {
                      toggledByPointer.current = false
                      return
                    }
                    onToggle(option.value)
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))
          ) : (
            <span className="metaMuted comboEmpty">No matches</span>
          )}
        </div>
      )}
      <FieldError msg={error} />
    </div>
  )
}
