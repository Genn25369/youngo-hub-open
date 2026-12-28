import { useEffect, useRef, useState } from 'react'
import { TbMail as Mail } from 'react-icons/tb'
import {
  MAIL_RECIPIENT_LIMIT,
  canonicalMailbox,
  parseMailboxList,
} from '../../shared/mailAddress.js'
import {
  WORKING_GROUPS,
  workingGroupLabel,
} from '../../shared/workingGroups.js'
import { apiGet, apiPatch, apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { HtmlEmailEditor } from '../components/HtmlEmailEditor.jsx'
import { A, Button, ErrorCard, PageHeader, Section } from '../components/ui.jsx'

const EMPTY = {
  title: '',
  message: '<p></p>',
  actionUrl: '',
  scopeType: 'working_group',
  wgSlug: '',
}

const INVALID_ADDRESS =
  'One or more addresses are not a single mailbox. Use commas, semicolons, or new lines between addresses.'
const RECIPIENT_CAP =
  'Choose at most 20 recipients, including addresses and people from the directory.'
const SAVE_BEFORE_REVIEW =
  'Save the draft before review. Unsaved edits are not queued.'

const STATUS_LABEL = {
  queued: 'Queued',
  sending: 'Sending',
  retrying: 'Retrying',
  accepted: 'Accepted by mail server',
  failed: 'Failed',
  suppressed: 'Suppressed',
  cancelled: 'Cancelled',
}

function selectedMailboxKeys(people) {
  return new Set(
    people.map((person) => canonicalMailbox(person.email)).filter(Boolean),
  )
}

function combinedCount(people, keys) {
  const emails = selectedMailboxKeys(people)
  return people.length + keys.filter((key) => !emails.has(key)).length
}

function acceptAddresses(raw, existing, people) {
  const parsed = parseMailboxList(raw)
  if (!parsed.keys.length && !parsed.invalid)
    return { ok: true, keys: existing }
  if (parsed.invalid) return { ok: false, error: INVALID_ADDRESS }
  const merged = [...existing]
  for (const key of parsed.keys) if (!merged.includes(key)) merged.push(key)
  if (combinedCount(people, merged) > MAIL_RECIPIENT_LIMIT) {
    return { ok: false, error: RECIPIENT_CAP }
  }
  return { ok: true, keys: merged }
}

function editorFingerprint({
  accountId,
  editing,
  form,
  selected,
  externalKeys,
}) {
  return JSON.stringify({
    accountId: accountId || '',
    editing: editing || '',
    title: form.title,
    message: form.message,
    actionUrl: form.actionUrl,
    scopeType: form.scopeType,
    wgSlug: form.wgSlug || '',
    selected: selected.map((person) => person.id).join(','),
    external: externalKeys.join('\n'),
  })
}

function savedFingerprint(draft, accountId) {
  return editorFingerprint({
    accountId,
    editing: draft.id,
    form: {
      title: draft.title,
      message: draft.message,
      actionUrl: draft.actionUrl || '',
      scopeType: draft.scopeType,
      wgSlug: draft.wgSlug || '',
    },
    selected: draft.recipients || [],
    externalKeys: draft.externalRecipients || [],
  })
}

function samePreviewContext(before, current) {
  return Boolean(
    before &&
    current.available &&
    before.accountId === current.accountId &&
    before.source === current.source &&
    before.editing === current.editing,
  )
}
function sameEmail(before, current) {
  return (
    samePreviewContext(before, current) &&
    ['title', 'message', 'actionUrl'].every(
      (field) => before.form[field] === current.form[field],
    )
  )
}
function sameAudience(before, current) {
  return (
    samePreviewContext(before, current) &&
    before.form.scopeType === current.form.scopeType &&
    (current.form.scopeType !== 'working_group' ||
      before.form.wgSlug === current.form.wgSlug) &&
    (current.form.scopeType !== 'individual' ||
      before.selected === current.selected) &&
    before.externalKeys === current.externalKeys
  )
}

function audienceLabel(draft) {
  if (draft.scopeType === 'constituency') return 'Whole constituency'
  if (draft.scopeType === 'individual') {
    const people = (draft.recipients || [])
      .map((person) => person.name || person.email)
      .filter(Boolean)
    const addresses = draft.externalRecipients || []
    return [...people, ...addresses].join(', ') || 'Selected people'
  }
  return workingGroupLabel(draft.wgSlug)
}

export function MailDesk() {
  const { account } = useAccount()
  const query = useApi('/member/mail/drafts', [account?.id])
  const reach = !query.loading && !query.error ? query.data?.reach : null
  const drafts = query.data?.drafts || []
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState('')
  const [countResult, setCount] = useState(null)
  const [renderResult, setRendered] = useState(null)
  const [error, setError] = useState('')
  const [addressError, setAddressError] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [busy, setBusy] = useState('')
  const [selected, setSelected] = useState([])
  const [externalKeys, setExternalKeys] = useState([])
  const [addressDraft, setAddressDraft] = useState('')
  const [review, setReview] = useState(null)
  const [delivery, setDelivery] = useState(null)
  const previewContext = useRef(null)
  const previewRequest = useRef(0)
  const reviewRequest = useRef(0)
  const live = useRef(null)
  const fingerprint = editorFingerprint({
    accountId: account?.id,
    editing,
    form,
    selected,
    externalKeys,
  })
  live.current = {
    accountId: account?.id,
    fingerprint,
  }
  previewContext.current = {
    form,
    selected,
    externalKeys,
    editing,
    source: query.data,
    accountId: account?.id,
    available: Boolean(reach?.canDraft),
  }
  const count = sameAudience(countResult?.context, previewContext.current)
    ? countResult.count
    : null
  const rendered = sameEmail(renderResult?.context, previewContext.current)
    ? renderResult.html
    : ''
  const [personQuery, setPersonQuery] = useState('')
  const [peopleResult, setPeopleResult] = useState({ query: '', people: [] })
  const personResults =
    peopleResult.query === personQuery ? peopleResult.people : []

  const reviewIsCurrent = (item) => {
    if (!item || item.accountId !== account?.id) return false
    if (item.fingerprint !== fingerprint) return false
    const draft = drafts.find((entry) => entry.id === item.draftId)
    return Boolean(
      draft &&
      draft.status === 'draft' &&
      Number(draft.revision) === Number(item.revision),
    )
  }

  useEffect(() => {
    if (!review) return
    if (reviewIsCurrent(review)) return
    setReview(null)
    setReviewNote('This review is out of date. Review the saved draft again.')
  }, [review, fingerprint, account?.id, drafts])

  const load = () => {
    setError('')
    setSelected([])
    setExternalKeys([])
    setAddressDraft('')
    setCount(null)
    setRendered(null)
    query.retry()
  }

  useEffect(() => {
    if (!reach?.canDraft) return
    setForm((current) => {
      if (current.title || current.message !== EMPTY.message || editing)
        return current
      return {
        ...current,
        scopeType: reach.everyone ? 'constituency' : 'working_group',
        wgSlug: current.wgSlug || reach.wgSlugs?.[0] || '',
      }
    })
  }, [reach, editing])

  const change = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setCount(null)
  }

  const scope = (keys = externalKeys) => ({
    type: form.scopeType,
    wgSlug: form.scopeType === 'working_group' ? form.wgSlug : null,
    accountIds: selected.map((person) => person.id),
    ...(form.scopeType === 'individual' && reach?.canSendExternal
      ? { externalEmails: keys }
      : {}),
  })

  const addPerson = (person) => {
    if (selected.some((item) => item.id === person.id)) return
    const next = [...selected, person]
    if (combinedCount(next, externalKeys) > MAIL_RECIPIENT_LIMIT) {
      setAddressError(RECIPIENT_CAP)
      return
    }
    setAddressError('')
    setSelected(next)
  }

  const commitAddresses = (raw) => {
    const result = acceptAddresses(raw, externalKeys, selected)
    if (!result.ok) {
      setAddressError(result.error)
      return null
    }
    if (result.keys !== externalKeys) setExternalKeys(result.keys)
    if (String(raw || '').trim()) {
      setAddressDraft('')
      setAddressError('')
    }
    return result.keys
  }

  useEffect(() => {
    let active = true
    setPeopleResult({ query: personQuery, people: [] })
    if (
      !reach?.canDraft ||
      form.scopeType !== 'individual' ||
      personQuery.trim().length < 2
    ) {
      return undefined
    }
    const timer = setTimeout(() => {
      apiGet(`/member/mail/people?q=${encodeURIComponent(personQuery.trim())}`)
        .then((data) => {
          if (active)
            setPeopleResult({ query: personQuery, people: data.people || [] })
        })
        .catch((searchError) => {
          if (active) {
            setPeopleResult({ query: personQuery, people: [] })
            setError(searchError.message)
          }
        })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [form.scopeType, personQuery, account?.id, reach])

  const renderPreview = async () => {
    const context = previewContext.current
    const request = ++previewRequest.current
    setBusy('render')
    setError('')
    setRendered(null)
    try {
      const result = await apiPost('/member/mail/render', {
        title: form.title || 'Preview',
        html: form.message,
        actionUrl: form.actionUrl,
      })
      if (
        request === previewRequest.current &&
        sameEmail(context, previewContext.current)
      )
        setRendered({ context, html: result.html || '' })
    } catch (renderError) {
      if (
        request === previewRequest.current &&
        sameEmail(context, previewContext.current)
      )
        setError(renderError.message)
    } finally {
      if (request === previewRequest.current) setBusy('')
    }
  }

  const preview = async () => {
    const keys = addressDraft.trim()
      ? commitAddresses(addressDraft)
      : externalKeys
    if (!keys) return
    previewContext.current = { ...previewContext.current, externalKeys: keys }
    const context = previewContext.current
    const request = ++previewRequest.current
    setBusy('preview')
    setError('')
    setCount(null)
    try {
      const result = await apiPost('/member/mail/preview', {
        scope: scope(keys),
      })
      if (
        request === previewRequest.current &&
        sameAudience(context, previewContext.current)
      )
        setCount({
          context,
          count: result.count,
          excluded: result.excluded || 0,
        })
    } catch (previewError) {
      if (
        request === previewRequest.current &&
        sameAudience(context, previewContext.current)
      )
        setError(previewError.message)
    } finally {
      if (request === previewRequest.current) setBusy('')
    }
  }

  const save = async (event) => {
    event.preventDefault()
    const keys = addressDraft.trim()
      ? commitAddresses(addressDraft)
      : externalKeys
    if (!keys) return
    setBusy('save')
    setError('')
    try {
      const payload = {
        title: form.title,
        html: form.message,
        actionUrl: form.actionUrl,
        scope: scope(keys),
      }
      if (editing) await apiPatch(`/member/mail/drafts/${editing}`, payload)
      else await apiPost('/member/mail/drafts', payload)
      setForm((current) => ({
        ...EMPTY,
        message: '<p></p>',
        wgSlug: current.wgSlug,
        scopeType: current.scopeType,
      }))
      setRendered(null)
      setEditing('')
      setSelected([])
      setExternalKeys([])
      setAddressDraft('')
      setReview(null)
      await load()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy('')
    }
  }

  const openReview = async (draft) => {
    setReviewNote('')
    if (
      editing === draft.id &&
      fingerprint !== savedFingerprint(draft, account?.id)
    ) {
      setError(SAVE_BEFORE_REVIEW)
      setReviewNote(SAVE_BEFORE_REVIEW)
      return
    }
    const token = ++reviewRequest.current
    const accountId = account?.id
    const captured = fingerprint
    setBusy(draft.id)
    setError('')
    setReview(null)
    try {
      const result = await apiPost(`/member/mail/drafts/${draft.id}/review`)
      if (token !== reviewRequest.current) return
      if (live.current.accountId !== accountId) return
      if (live.current.fingerprint !== captured) return
      setReview({
        ...result,
        token,
        draftId: draft.id,
        accountId,
        fingerprint: captured,
      })
    } catch (reviewError) {
      if (token === reviewRequest.current) setError(reviewError.message)
    } finally {
      if (token === reviewRequest.current) setBusy('')
    }
  }

  const confirmQueue = async (item) => {
    if (!reviewIsCurrent(item) || item.externalBlocked) return
    const token = item.token
    setBusy(item.draftId)
    setError('')
    try {
      await apiPost(`/member/mail/drafts/${item.draftId}/queue`, {
        reviewId: item.reviewId,
      })
      const report = await apiGet(
        `/member/mail/drafts/${item.draftId}/delivery`,
      )
      if (token === reviewRequest.current) {
        setDelivery({ draftId: item.draftId, report })
        setReview(null)
      }
      await load()
    } catch (queueError) {
      setError(queueError.message)
    } finally {
      if (token === reviewRequest.current) setBusy('')
    }
  }

  const showDelivery = async (id) => {
    setBusy(id)
    setError('')
    try {
      const report = await apiGet(`/member/mail/drafts/${id}/delivery`)
      setDelivery({ draftId: id, report })
    } catch (deliveryError) {
      setError(deliveryError.message)
    } finally {
      setBusy('')
    }
  }

  const discard = async (id) => {
    setBusy(id)
    setError('')
    try {
      await apiPost(`/member/mail/drafts/${id}/discard`)
      if (editing === id) setEditing('')
      if (review?.draftId === id) setReview(null)
      await load()
    } catch (discardError) {
      setError(discardError.message)
    } finally {
      setBusy('')
    }
  }

  if (!account) {
    return (
      <div>
        <PageHeader icon={Mail} title="Mail drafts" />
        <p>
          <A href="/">Sign in</A> to draft mail for your mandate.
        </p>
      </div>
    )
  }

  const groupOptions = reach?.everyone
    ? WORKING_GROUPS.map((group) => group.slug)
    : reach?.wgSlugs || []
  const currentReview = reviewIsCurrent(review) ? review : null

  return (
    <div className="stack">
      <PageHeader
        icon={Mail}
        title="Mail drafts"
        description="Save a draft, review who it reaches, then confirm. Nothing is queued until you confirm."
      />
      {query.data && !query.error && (
        <Button disabled={query.loading || Boolean(busy)} onClick={load}>
          Refresh drafts
        </Button>
      )}
      {query.loading && <p role="status">Loading mail drafts…</p>}
      {query.error && <ErrorCard message={query.error} onRetry={load} />}
      {reach && !reach.canDraft && (
        <Section label="Not available">
          <p>This desk is for focal points and working-group contact points.</p>
        </Section>
      )}
      {reach?.canDraft && (
        <>
          <Section label="Drafts">
            {reviewNote && (
              <p className="formError" role="alert">
                {reviewNote}
              </p>
            )}
            {drafts.length ? (
              <ul className="profileList">
                {drafts.map((draft) => (
                  <li key={draft.id}>
                    <strong>{draft.title}</strong>
                    <p className="meta">
                      {audienceLabel(draft)}
                      {' · '}
                      {draft.status === 'queued'
                        ? `Queued for ${draft.recipientCount || 0}`
                        : 'Draft'}
                    </p>
                    {draft.status === 'draft' && (
                      <div className="rowGap">
                        <Button
                          sm
                          type="button"
                          onClick={() => {
                            setEditing(draft.id)
                            document
                              .getElementById('draft-editor')
                              ?.scrollIntoView({ block: 'start' })
                            setSelected(draft.recipients || [])
                            setExternalKeys(draft.externalRecipients || [])
                            setAddressDraft('')
                            setAddressError('')
                            setReview(null)
                            setForm({
                              title: draft.title,
                              message: draft.message,
                              actionUrl: draft.actionUrl || '',
                              scopeType: draft.scopeType,
                              wgSlug: draft.wgSlug || '',
                            })
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          sm
                          type="button"
                          disabled={busy === draft.id}
                          onClick={() => openReview(draft)}
                        >
                          Review send
                        </Button>
                        <Button
                          sm
                          type="button"
                          disabled={busy === draft.id}
                          onClick={() => discard(draft.id)}
                        >
                          Discard
                        </Button>
                      </div>
                    )}
                    {draft.status === 'queued' && (
                      <Button
                        sm
                        type="button"
                        disabled={busy === draft.id}
                        onClick={() => showDelivery(draft.id)}
                      >
                        Delivery status
                      </Button>
                    )}
                    {currentReview?.draftId === draft.id && (
                      <div className="stack">
                        <p>
                          <strong>Subject:</strong> {currentReview.subject}
                        </p>
                        <p className="meta">
                          From {currentReview.from || 'Not configured'}
                          {' · '}
                          Reply-To {currentReview.replyTo || 'Not configured'}
                        </p>
                        <p className="meta">
                          {currentReview.count}{' '}
                          {currentReview.count === 1
                            ? 'recipient'
                            : 'recipients'}
                          {currentReview.scopeType === 'working_group'
                            ? ` in ${workingGroupLabel(currentReview.wgSlug)}`
                            : ''}
                          {currentReview.scopeType === 'constituency'
                            ? ' in the constituency'
                            : ''}
                        </p>
                        {currentReview.excluded > 0 && (
                          <p>
                            {currentReview.excluded}{' '}
                            {currentReview.excluded === 1
                              ? 'address is'
                              : 'addresses are'}{' '}
                            not included.
                          </p>
                        )}
                        {currentReview.destinations?.length > 0 && (
                          <ul className="profileList">
                            {currentReview.destinations.map((item) => (
                              <li key={`${item.kind}:${item.email}`}>
                                {item.kind === 'person' ? (
                                  <span>
                                    {item.name}{' '}
                                    <span className="meta">{item.email}</span>
                                  </span>
                                ) : (
                                  <span>
                                    <span className="chip chip-neutral">
                                      External
                                    </span>{' '}
                                    <span>{item.email}</span>
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        <iframe
                          className="htmlMailPreview"
                          title="Review email"
                          sandbox=""
                          srcDoc={currentReview.html || ''}
                        />
                        {currentReview.externalBlocked && (
                          <p className="formError" role="alert">
                            External sending is switched off. Member mail is
                            unchanged. This review includes an address, so it
                            cannot be queued.
                          </p>
                        )}
                        <Button
                          variant="primary"
                          type="button"
                          disabled={
                            Boolean(busy) || currentReview.externalBlocked
                          }
                          onClick={() => confirmQueue(currentReview)}
                        >
                          Confirm and queue
                        </Button>
                      </div>
                    )}
                    {delivery?.draftId === draft.id && (
                      <DeliveryReport report={delivery.report} />
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">No drafts yet.</p>
            )}
          </Section>
          <details className="deskDisclosure">
            <summary>Who this account can write to</summary>
            <p>
              {reach.everyone
                ? 'A focal point or operational contact can write to the constituency, to one group, or to any active member.'
                : 'A contact point can write to their own groups, or to individual members of those groups.'}
            </p>
            {reach.canSendExternal && (
              <p className="meta">
                This account can also name an address. An address is not added
                to the Hub and is not included in later broadcasts.
              </p>
            )}
          </details>
          <form id="draft-editor" className="stack" onSubmit={save}>
            <label className="field">
              <span>Audience</span>
              <select
                className="input"
                aria-label="Audience"
                name="scopeType"
                value={form.scopeType}
                onChange={change}
              >
                {reach.everyone && (
                  <option value="constituency">Whole constituency</option>
                )}
                <option value="working_group">One working group</option>
                <option value="individual">Selected people</option>
              </select>
            </label>
            {form.scopeType === 'individual' && (
              <div className="field">
                <span>People</span>
                <Button
                  sm
                  type="button"
                  onClick={() =>
                    addPerson({
                      id: account.id,
                      name: account.name || 'You',
                      email: account.email,
                    })
                  }
                >
                  Add myself
                </Button>
                <input
                  className="input"
                  aria-label="Search recipients"
                  value={personQuery}
                  placeholder="Search by name or email"
                  onChange={(event) => setPersonQuery(event.target.value)}
                />
                {personResults.length > 0 && (
                  <ul className="profileList">
                    {personResults.map((person) => (
                      <li key={person.id}>
                        <span>
                          {person.name}{' '}
                          <span className="meta">{person.email}</span>
                        </span>
                        <Button
                          sm
                          type="button"
                          onClick={() => addPerson(person)}
                        >
                          Add
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {selected.length > 0 && (
                  <ul className="profileList">
                    {selected.map((person) => (
                      <li key={person.id}>
                        <span>
                          {person.name}{' '}
                          <span className="meta">{person.email}</span>
                        </span>
                        <Button
                          sm
                          type="button"
                          onClick={() => {
                            const next = selected.filter(
                              (item) => item.id !== person.id,
                            )
                            setSelected(next)
                            if (
                              combinedCount(next, externalKeys) <=
                              MAIL_RECIPIENT_LIMIT
                            )
                              setAddressError('')
                          }}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="meta">
                  A draft can name at most 20 recipients
                  {reach.canSendExternal
                    ? ', counting people from the directory and addresses together'
                    : ''}
                  .
                </p>
                {reach.canSendExternal && (
                  <>
                    <label className="field">
                      <span>Email addresses</span>
                      <textarea
                        className="input"
                        aria-label="Email addresses"
                        aria-describedby="mail-address-help"
                        rows={3}
                        value={addressDraft}
                        placeholder="name@example.org"
                        onChange={(event) =>
                          setAddressDraft(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            commitAddresses(addressDraft)
                          }
                          if (
                            event.key === 'Backspace' &&
                            addressDraft === '' &&
                            externalKeys.length
                          ) {
                            event.preventDefault()
                            setExternalKeys((current) => current.slice(0, -1))
                          }
                        }}
                      />
                    </label>
                    <p id="mail-address-help" className="meta">
                      Press Enter to add an address. Separate several with
                      commas, semicolons, or new lines. An address is not added
                      to the Hub and is not included in later broadcasts.
                    </p>
                    {!reach.externalSendEnabled && (
                      <p className="meta">
                        External sending is switched off. You can save and
                        review an address. Confirmation will not queue it.
                      </p>
                    )}
                    {externalKeys.length > 0 && (
                      <ul className="profileList">
                        {externalKeys.map((key) => (
                          <li key={key}>
                            <span className="chip chip-neutral">External</span>
                            <span>{key}</span>
                            <Button
                              sm
                              type="button"
                              aria-label={`Remove ${key}`}
                              onClick={() =>
                                setExternalKeys((current) =>
                                  current.filter((item) => item !== key),
                                )
                              }
                            >
                              Remove
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
                {addressError && (
                  <p className="formError" role="alert" aria-live="assertive">
                    {addressError}
                  </p>
                )}
              </div>
            )}
            {form.scopeType === 'working_group' && (
              <label className="field">
                <span>Working group</span>
                <select
                  className="input"
                  aria-label="Working group"
                  name="wgSlug"
                  value={form.wgSlug}
                  onChange={change}
                  required
                >
                  <option value="">Choose a group</option>
                  {groupOptions.map((slug) => (
                    <option key={slug} value={slug}>
                      {workingGroupLabel(slug)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {reach.everyone && form.scopeType === 'working_group' && (
              <p className="meta">
                Focal points and operational-team liaisons can also choose a
                group they do not hold, because they may already write to
                everyone.
              </p>
            )}
            <label className="field">
              <span>Title</span>
              <input
                className="input"
                name="title"
                value={form.title}
                onChange={change}
                required
              />
            </label>
            <div className="field">
              <span>Message</span>
              <HtmlEmailEditor
                value={form.message}
                onChange={(html) => {
                  setForm((current) => ({ ...current, message: html }))
                  setRendered(null)
                }}
              />
            </div>
            <label className="field">
              <span>Link, optional</span>
              <input
                className="input"
                name="actionUrl"
                value={form.actionUrl}
                onChange={change}
                placeholder="https://"
              />
            </label>
            {error && (
              <p className="formError" role="alert">
                {error}
              </p>
            )}
            <div className="rowGap">
              <Button type="button" disabled={busy} onClick={renderPreview}>
                Preview email
              </Button>
              <Button type="button" disabled={busy} onClick={preview}>
                {count === null ? 'Count recipients' : `${count} recipients`}
              </Button>
              <Button variant="primary" type="submit" disabled={busy}>
                {editing ? 'Update draft' : 'Save draft'}
              </Button>
            </div>
            {count !== null && countResult?.excluded > 0 && (
              <p className="meta">
                {countResult.excluded}{' '}
                {countResult.excluded === 1 ? 'address is' : 'addresses are'}{' '}
                not included.
              </p>
            )}
          </form>
          {rendered && (
            <Section label="Email preview">
              <iframe
                className="htmlMailPreview"
                title="Rendered email"
                sandbox=""
                srcDoc={rendered}
              />
            </Section>
          )}
        </>
      )}
    </div>
  )
}

function DeliveryReport({ report }) {
  const counts = report?.counts || {}
  const recipients = report?.recipients || []
  return (
    <div className="stack" aria-live="polite">
      <p className="meta">
        {Object.entries(STATUS_LABEL)
          .filter(([key]) => counts[key])
          .map(([key, label]) => `${label}: ${counts[key]}`)
          .join(' · ') || 'No delivery rows yet.'}
      </p>
      {recipients.length > 0 && (
        <ul className="profileList">
          {recipients.map((item) => (
            <li key={`${item.kind}:${item.email}:${item.status}`}>
              {item.kind === 'person' ? (
                <span>
                  {item.name} <span className="meta">{item.email}</span>
                </span>
              ) : (
                <span>
                  <span className="chip chip-neutral">External</span>{' '}
                  {item.email}
                </span>
              )}
              <span className="meta">
                {STATUS_LABEL[item.status] || item.status}
                {item.errorCode ? ` · ${item.errorCode}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
