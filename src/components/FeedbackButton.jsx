// Section feedback, built once. FeedbackProvider owns the form (one dialog for
// the whole app); FeedbackButton is the trigger placed by Shell, PageHeader,
// Section and the public site header and footer. Nothing is copy-pasted per
// page: a page gets its button from PageHeader, and every Section heading gets
// its own, so new pages and sections are covered automatically.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { SidePanel } from './SidePanel.tsx'
import { apiPost } from '../lib/api.js'
import { usePath } from '../lib/router.js'
import {
  collectSections,
  pageForPath,
  routeOnly,
  slugifySection,
} from '../lib/feedbackSections.js'
import {
  FEEDBACK_LINK_KIND_LABEL,
  MAX_FEEDBACK_LINKS,
  MAX_PUBLIC_FEEDBACK_LINKS,
  MIN_FEEDBACK_TEXT,
  SECTION_FEEDBACK_TYPES,
  classifyFeedbackLink,
} from '../../shared/sectionFeedback.js'
import {
  TbMessagePlus as MessageSquarePlus,
  TbCheck as Check,
  TbPlus as Plus,
  TbX as X,
  TbBrandGoogleDrive as DriveIcon,
  TbLink as LinkIcon,
  TbAlertTriangle as Warning,
} from 'react-icons/tb'

const FeedbackContext = createContext(null)

/** `null` outside a provider, so PageHeader and Section stay usable in isolation. */
export function useFeedback() {
  return useContext(FeedbackContext)
}

export function FeedbackProvider({ children, scope = 'member' }) {
  const [request, setRequest] = useState(null)
  const open = useCallback(
    (target = {}) =>
      setRequest({
        sectionId: target.sectionId || null,
        sectionTitle: target.sectionTitle || null,
      }),
    [],
  )
  const close = useCallback(() => setRequest(null), [])
  const value = useMemo(() => ({ open, scope }), [open, scope])
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {request && (
        <FeedbackDialog scope={scope} initial={request} onClose={close} />
      )}
    </FeedbackContext.Provider>
  )
}

const LABELS = {
  page: 'Suggest an improvement',
  section: 'Suggest an improvement',
  icon: 'Suggest an improvement',
  sidebar: 'Suggest an improvement',
  footer: 'Suggest an improvement to this page',
}

/**
 * The trigger. `variant` picks the shape, not the behaviour:
 * - page: ghost button with a label (page headers, desktop)
 * - section: small icon next to a section heading (desktop)
 * - icon: icon only (mobile top bar, public header)
 * - sidebar: a navigation-style row
 * - footer / menu: a text row
 */
export function FeedbackButton({
  variant = 'page',
  sectionId,
  sectionTitle,
  label,
  className = '',
}) {
  const feedback = useFeedback()
  if (!feedback) return null
  const text = label || LABELS[variant] || LABELS.page
  const accessible = sectionTitle ? `${text}: ${sectionTitle}` : text
  return (
    <button
      type="button"
      className={`feedbackTrigger feedbackTrigger--${variant} ${className}`.trim()}
      onClick={() => feedback.open({ sectionId, sectionTitle })}
      aria-haspopup="dialog"
      aria-label={accessible}
      title={accessible}
      data-feedback-trigger={variant}
    >
      <MessageSquarePlus
        size={variant === 'section' ? 16 : 18}
        strokeWidth={1.75}
        aria-hidden
      />
      {variant !== 'section' && variant !== 'icon' && (
        <span className="feedbackTriggerLabel">{text}</span>
      )}
    </button>
  )
}

/**
 * A heading that carries its own feedback button, for pages whose headings are
 * not the shared Section component. The heading keeps its own element, id and
 * class; the button sits beside it, never inside it.
 */
export function FeedbackHeading({
  as: Tag = 'h2',
  title,
  children,
  className,
  id,
}) {
  const sectionId = slugifySection(title)
  return (
    <div className="feedbackHeadingRow">
      <Tag
        id={id}
        className={className}
        data-feedback-section={sectionId}
        data-feedback-title={title}
      >
        {children ?? title}
      </Tag>
      <FeedbackButton
        variant="section"
        sectionId={sectionId}
        sectionTitle={title}
      />
    </div>
  )
}

const EMPTY_LINK = ''

function LinkBadge({ result }) {
  if (!result) return null
  if (!result.ok) {
    return (
      <p className="fieldError" role="alert">
        {result.error}
      </p>
    )
  }
  const Icon = result.kind === 'drive' ? DriveIcon : LinkIcon
  return (
    <p className="feedbackLinkBadge" data-kind={result.kind}>
      <Icon size={15} strokeWidth={1.75} aria-hidden />
      <span>{FEEDBACK_LINK_KIND_LABEL[result.kind]}</span>
      {result.kind !== 'web' && (
        <span className="metaMuted">
          {' '}
          — set sharing to “Anyone with the link can view” so the team can open
          it.
        </span>
      )}
    </p>
  )
}

function FeedbackDialog({ scope, initial, onClose }) {
  const path = usePath()
  const isPublic = scope === 'public'
  const page = useMemo(() => pageForPath(path), [path])
  const route = routeOnly(path)
  const [sections, setSections] = useState([])
  const [sectionId, setSectionId] = useState(initial.sectionId || '')
  const [type, setType] = useState('improvement')
  const [text, setText] = useState('')
  const [links, setLinks] = useState([EMPTY_LINK])
  const [consent, setConsent] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [website, setWebsite] = useState('')
  const [error, setError] = useState(null)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(null)
  const openedAt = useRef(Date.now())
  const maxLinks = isPublic ? MAX_PUBLIC_FEEDBACK_LINKS : MAX_FEEDBACK_LINKS

  useEffect(() => {
    const found = collectSections()
    // The section the button sat next to must be selectable even if the page
    // heading text has since changed.
    if (
      initial.sectionId &&
      !found.some((item) => item.id === initial.sectionId)
    ) {
      found.unshift({
        id: initial.sectionId,
        title: initial.sectionTitle || initial.sectionId,
      })
    }
    setSections(found)
  }, [initial.sectionId, initial.sectionTitle])

  const chosen = sections.find((item) => item.id === sectionId) || null
  const results = links.map((value) =>
    value.trim() ? classifyFeedbackLink(value) : null,
  )
  const hasBadLink = results.some((result) => result && !result.ok)
  const textReady = text.trim().length >= MIN_FEEDBACK_TEXT
  const emailReady = !isPublic || /^\S+@\S+\.\S{2,}$/.test(email.trim())
  const canSend = textReady && emailReady && !hasBadLink && !sending

  const setLink = (index, value) =>
    setLinks((current) => current.map((v, i) => (i === index ? value : v)))

  const submit = async (event) => {
    event.preventDefault()
    if (!canSend) return
    setSending(true)
    setError(null)
    try {
      const payload = {
        type,
        text: text.trim(),
        links: results.filter((r) => r?.ok).map((r) => r.url),
        pageId: page.id,
        pageTitle: page.title,
        route,
        sectionId: chosen?.id || null,
        sectionTitle: chosen?.title || null,
        contactConsent: consent,
        userAgent: navigator.userAgent,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
      }
      const data = isPublic
        ? await apiPost('/feedback', {
            ...payload,
            email: email.trim(),
            name: name.trim(),
            website,
            elapsedMs: Date.now() - openedAt.current,
          })
        : await apiPost('/member/feedback', payload)
      setSent(data.item || {})
    } catch (err) {
      setError(err.message)
      setSending(false)
    }
  }

  const where = chosen ? `${page.title} › ${chosen.title}` : page.title

  return (
    <SidePanel title="Suggest an improvement" onClose={onClose}>
      {sent ? (
        <div className="feedbackSent" role="status" data-testid="feedback-sent">
          <div className="iconTile">
            <Check size={22} strokeWidth={1.75} aria-hidden />
          </div>
          <h3>Thank you — your suggestion is in</h3>
          {sent.ref ? (
            <p className="feedbackRef">
              Ticket <strong>{sent.ref}</strong>
            </p>
          ) : null}
          <p className="meta">
            It is now in the improvement queue for <strong>{where}</strong>.
            {isPublic
              ? ' The team reads every one. We will only email you about this suggestion if you said we could.'
              : ' You can follow its status under Profile › Your feedback.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="feedbackForm" onSubmit={submit} noValidate>
          <p className="meta">
            Help us make this part of the Hub better. Every suggestion becomes a
            ticket the team triages.
          </p>

          <div className="feedbackContext" data-testid="feedback-context">
            <span className="metaMuted">About</span>
            <strong>{page.title}</strong>
            <span className="metaMuted feedbackRoute">{route}</span>
          </div>

          <label className="field">
            <span>Which section?</span>
            <select
              className="input"
              value={sectionId}
              onChange={(event) => setSectionId(event.target.value)}
            >
              <option value="">Whole page — {page.title}</option>
              {sections.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="feedbackTypes">
            <legend>What kind of feedback is this?</legend>
            <div className="feedbackTypeGrid">
              {SECTION_FEEDBACK_TYPES.map((item) => (
                <label
                  key={item.value}
                  className={`feedbackType ${type === item.value ? 'active' : ''}`}
                >
                  <input
                    type="radio"
                    name="feedback-type"
                    value={item.value}
                    checked={type === item.value}
                    onChange={() => setType(item.value)}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="field">
            <span>What should we improve? *</span>
            <textarea
              className="input textarea"
              rows={5}
              required
              maxLength={4000}
              placeholder="What is missing, wrong or hard to use, and what would be better?"
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-describedby="feedback-text-hint"
            />
            <span id="feedback-text-hint" className="metaMuted">
              {textReady
                ? `${text.trim().length}/4000`
                : `At least ${MIN_FEEDBACK_TEXT} characters (${text.trim().length} so far)`}
            </span>
          </label>

          <fieldset className="feedbackLinks">
            <legend>Reference links</legend>
            <p className="feedbackLinksHelp">
              <DriveIcon size={16} strokeWidth={1.75} aria-hidden />
              <span>
                Share Google Drive docs, official pages or anything we should
                use. A link to the source is the fastest way to get this fixed.
              </span>
            </p>
            {links.map((value, index) => (
              <div className="feedbackLinkRow" key={index}>
                <div className="feedbackLinkInput">
                  <input
                    className="input"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://drive.google.com/…"
                    value={value}
                    onChange={(event) => setLink(index, event.target.value)}
                    aria-label={`Reference link ${index + 1}`}
                  />
                  {links.length > 1 && (
                    <button
                      type="button"
                      className="iconButton"
                      aria-label={`Remove link ${index + 1}`}
                      onClick={() =>
                        setLinks((current) =>
                          current.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <X size={16} strokeWidth={1.75} aria-hidden />
                    </button>
                  )}
                </div>
                <LinkBadge result={results[index]} />
              </div>
            ))}
            {links.length < maxLinks && (
              <button
                type="button"
                className="btn btn-ghost btn-sm feedbackAddLink"
                onClick={() => setLinks((current) => [...current, EMPTY_LINK])}
              >
                <Plus size={16} strokeWidth={1.75} aria-hidden />
                Add another link
              </button>
            )}
          </fieldset>

          {isPublic && (
            <>
              <label className="field">
                <span>Your email *</span>
                <input
                  className="input"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="field">
                <span>Your name (optional)</span>
                <input
                  className="input"
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              {/* Real people never see or fill this; scripts often do. */}
              <div className="feedbackHoneypot" aria-hidden="true">
                <label>
                  Website
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                  />
                </label>
              </div>
            </>
          )}

          <label className="feedbackConsent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              The team may contact me about this suggestion
              {isPublic ? ' at the email above' : ' using my Hub account email'}
              .
            </span>
          </label>

          <p className="metaMuted">
            {isPublic
              ? 'We keep your email only on this ticket. It is not published.'
              : 'We attach your name, the page, your screen size and browser so the team can follow up.'}
          </p>

          {error && (
            <p className="feedbackError" role="alert">
              <Warning size={16} strokeWidth={1.75} aria-hidden /> {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary" disabled={!canSend}>
            {sending ? 'Sending…' : 'Send suggestion'}
          </button>
        </form>
      )}
    </SidePanel>
  )
}
