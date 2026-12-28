import {
  TbEdit as ContentIcon,
  TbFilePencil as FilePenLine,
  TbInbox as Inbox,
  TbStack3 as Layers3,
} from 'react-icons/tb'
import { useMemo, useState } from 'react'
import { apiPatch, apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  A,
  Async,
  Button,
  Empty,
  ErrorCard,
  FilterPill,
  PageHeader,
  Section,
} from '../components/ui.jsx'
import { ContentEditorPanel } from '../features/content-workspace/ContentEditorPanel.jsx'
import { ContentQueueItem } from '../features/content-workspace/ContentQueueItem.jsx'
import { ContentReviewPanel } from '../features/content-workspace/ContentReviewPanel.jsx'
import { ReasonDialog } from '../features/content-workspace/ReasonDialog.jsx'
import {
  KIND_LABELS,
  blankPayload,
  draftBody,
  formFromPayload,
  queueActions,
} from '../features/content-workspace/contentForms.js'

export function ContentWorkspace() {
  const { account } = useAccount()
  return <AccountContentWorkspace key={account?.id || 'signed-out'} />
}

function AccountContentWorkspace() {
  const [editorOpen, setEditorOpen] = useState(false)
  const { account } = useAccount()
  const query = useApi('/member/content', [account?.id])
  const [contentType, setContentType] = useState('event')
  const [payload, setPayload] = useState(() => blankPayload('event'))
  const [editingId, setEditingId] = useState(null)
  const [editingVersion, setEditingVersion] = useState(null)
  const [busy, setBusy] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [reasonRequest, setReasonRequest] = useState(null)
  const [fields, setFields] = useState({})
  const [queueFilter, setQueueFilter] = useState('all')
  // The item open in the review panel. ?item=<id> (used by the review
  // notification) opens it directly.
  const [openId, setOpenId] = useState(() =>
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('item'),
  )
  const [editingStatus, setEditingStatus] = useState(null)

  const syncItemParam = (id) => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('item', id)
    else url.searchParams.delete('item')
    window.history.replaceState(window.history.state, '', url)
  }
  const openItem = (id) => {
    setActionError(null)
    setOpenId(id)
    syncItemParam(id)
  }
  const closeItem = () => {
    if (busy) return
    setOpenId(null)
    syncItemParam(null)
  }

  const resetForm = (type = contentType) => {
    setContentType(type)
    setPayload(blankPayload(type))
    setEditingId(null)
    setEditingVersion(null)
    setEditingStatus(null)
    setFields({})
  }

  const chooseType = (type) => {
    resetForm(type)
    setActionError(null)
  }

  const editPayload = (
    type,
    value,
    id = null,
    version = null,
    status = null,
  ) => {
    setContentType(type)
    setPayload(formFromPayload(type, value))
    setEditingId(id)
    setEditingVersion(version)
    setEditingStatus(status)
    setFields({})
    setActionError(null)
    setEditorOpen(true)
  }

  const set = (key, value) =>
    setPayload((current) => ({ ...current, [key]: value }))

  const save = async (event) => {
    event.preventDefault()
    if (busy || query.error) return
    setBusy('save')
    setActionError(null)
    setNotice(null)
    setFields({})
    try {
      const body = draftBody(contentType, payload)
      const savedId = editingId
      const wasInReview = editingStatus === 'in_review'
      const result = editingId
        ? await apiPatch(`/member/content/drafts/${editingId}`, {
            payload: body.payload,
            expectedVersion: editingVersion,
          })
        : await apiPost('/member/content/drafts', body)
      setNotice(
        wasInReview
          ? `Saved: ${payload.title || payload.slug}. It is still in review, and reviewers now see this version.`
          : `Draft saved: ${payload.title || payload.slug}. Check the preview, then send it for review.`,
      )
      resetForm(contentType)
      setEditorOpen(false)
      // Show the saved version as members will see it.
      const reopen = savedId || result?.item?.id
      if (reopen) openItem(reopen)
      query.retry()
    } catch (error) {
      setActionError(error.message)
      setFields(error.fields || {})
    } finally {
      setBusy(null)
    }
  }

  const act = async (key, call, done) => {
    if (busy || query.loading || query.error) return
    setBusy(key)
    setActionError(null)
    setNotice(null)
    try {
      await call()
      if (done) setNotice(done)
      query.retry()
    } catch (error) {
      setActionError(error.message)
      if ([401, 403, 409].includes(error.status)) query.retry()
    } finally {
      setBusy(null)
    }
  }

  const requestReview = (item) =>
    act(
      item.id,
      () =>
        apiPost(`/member/content/drafts/${item.id}/submit`, {
          expectedVersion: item.version,
        }),
      `Sent for review: ${item.payload.title}.`,
    )
  const submitReview = (item, decision, note) =>
    act(
      item.id,
      () =>
        apiPost(`/member/content/drafts/${item.id}/review`, {
          decision,
          note,
          expectedVersion: item.version,
        }),
      {
        approve: `Approved: ${item.payload.title}. A different publisher can now publish it.`,
        request_changes: `Changes requested on: ${item.payload.title}.`,
        reject: `Rejected: ${item.payload.title}.`,
      }[decision],
    )
  const approve = (
    item,
    { publish: andPublish = false, notify = true } = {},
  ) =>
    andPublish
      ? act(
          item.id,
          async () => {
            const approved = await apiPost(
              `/member/content/drafts/${item.id}/review`,
              { decision: 'approve', note: '', expectedVersion: item.version },
            )
            await apiPost(`/member/content/drafts/${item.id}/publish`, {
              expectedVersion: approved.item.version,
              notify,
            })
          },
          notify || item.contentType !== 'announcement'
            ? `Approved and published: ${item.payload.title}.`
            : `Approved and published quietly (no member notification): ${item.payload.title}.`,
        )
      : submitReview(item, 'approve', '')
  const publish = (item, { notify = true } = {}) =>
    act(
      item.id,
      () =>
        apiPost(`/member/content/drafts/${item.id}/publish`, {
          expectedVersion: item.version,
          notify,
        }),
      notify || item.contentType !== 'announcement'
        ? `Published: ${item.payload.title}.`
        : `Published quietly (no member notification): ${item.payload.title}.`,
    )
  const editItem = (item) => {
    setOpenId(null)
    syncItemParam(null)
    editPayload(
      item.contentType,
      item.payload,
      item.id,
      item.version,
      item.status,
    )
  }
  const withdraw = (page, publication, reason) =>
    act(
      page.slug,
      () =>
        apiPost(`/member/content/pages/${page.slug}/unpublish`, {
          revisionId: publication.revisionId,
          reason,
        }),
      `Withdrawn: ${page.title}.`,
    )

  const submitReason = (reason) => {
    const request = reasonRequest
    setReasonRequest(null)
    if (request.kind === 'review')
      submitReview(request.item, request.decision, reason)
    else withdraw(request.page, request.publication, reason)
  }

  const title = editingId
    ? 'Edit draft'
    : payload.slug
      ? `Update ${KIND_LABELS[contentType].toLowerCase()}`
      : `New ${KIND_LABELS[contentType].toLowerCase()}`
  const orderedItems = useMemo(
    () =>
      [...(query.data?.items || [])].sort((a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt)),
      ),
    [query.data?.items],
  )
  // Keep the queue on screen while it refreshes after an action, rather than
  // swapping it for skeletons (which also drops scroll position).
  const view = query.data ? { ...query, loading: false } : query
  // Actions wait for a refresh to finish so they never act on stale data.
  const locked = Boolean(busy) || query.loading

  return (
    <div>
      <PageHeader
        icon={ContentIcon}
        title="Content studio"
        action={
          <div className="rowGap">
            <Button
              disabled={query.loading || Boolean(busy)}
              onClick={() => query.retry()}
            >
              Refresh content
            </Button>
            {!query.loading &&
              !query.error &&
              query.data?.permissions.canDraft && (
                <Button
                  onClick={() => {
                    resetForm()
                    setActionError(null)
                    setEditorOpen(true)
                  }}
                >
                  New draft
                </Button>
              )}
            {account?.access?.capabilities?.includes('content.review') && (
              <A className="btn btn-secondary" href="/resources/issues">
                Resource issues & verification
              </A>
            )}
          </div>
        }
        description="Prepare public Hub updates, send them for independent review, and publish an approved version."
      />

      {query.loading && query.data && (
        <p className="metaMuted" role="status">
          Refreshing content…
        </p>
      )}
      <Async query={view} skeletons={5}>
        {(data) => {
          const rows = orderedItems.map((item) => ({
            item,
            ...queueActions(item, data.permissions, account?.id),
          }))
          // Items that need the user come first; each group keeps its
          // newest-first order (Array.sort is stable).
          const sortedRows = [...rows].sort(
            (a, b) => Number(b.actionable) - Number(a.actionable),
          )
          const actionableCount = rows.filter((row) => row.actionable).length
          const filteredRows =
            queueFilter === 'action'
              ? sortedRows.filter((row) => row.actionable)
              : sortedRows
          const openRow = openId
            ? rows.find((row) => row.item.id === openId)
            : null
          const awaitingReview = rows.filter((row) => row.reviewable).length
          const readyToPublish = rows.filter((row) => row.publishable).length
          return (
            <>
              {notice && (
                <p className="contentNotice" role="status">
                  {notice}
                </p>
              )}
              {actionError && !editorOpen && (
                <ErrorCard message={actionError} />
              )}

              {data.permissions.canDraft && editorOpen && (
                <ContentEditorPanel
                  title={title}
                  data={data}
                  contentType={contentType}
                  payload={payload}
                  fields={fields}
                  busy={busy}
                  error={actionError}
                  editingId={editingId}
                  editingStatus={editingStatus}
                  set={set}
                  onClose={() => {
                    if (!busy) setEditorOpen(false)
                  }}
                  onSave={save}
                  onChooseType={chooseType}
                  onEditPage={(page) => editPayload('page', page)}
                  onClear={() => resetForm(contentType)}
                />
              )}

              {openRow && !editorOpen && (
                <ContentReviewPanel
                  key={`${openRow.item.id}-${openRow.item.version}`}
                  item={openRow.item}
                  data={data}
                  actions={openRow}
                  busy={locked}
                  error={actionError}
                  notice={notice}
                  onClose={closeItem}
                  onEdit={() => editItem(openRow.item)}
                  onSubmit={() => requestReview(openRow.item)}
                  onApprove={(options) => approve(openRow.item, options)}
                  onSendBack={(note) =>
                    submitReview(openRow.item, 'request_changes', note)
                  }
                  onReject={(note) =>
                    submitReview(openRow.item, 'reject', note)
                  }
                  onPublish={(options) => publish(openRow.item, options)}
                />
              )}
              {openId && !openRow && !query.loading && (
                <p className="contentNotice" role="status">
                  That draft is not in your queue any more (it may have been
                  published or you may not have access).{' '}
                  <Button sm variant="ghost" onClick={closeItem}>
                    Dismiss
                  </Button>
                </p>
              )}

              {reasonRequest && (
                <ReasonDialog
                  title={
                    reasonRequest.kind === 'withdraw'
                      ? 'Withdraw public page'
                      : reasonRequest.decision === 'reject'
                        ? 'Reject draft'
                        : 'Request changes'
                  }
                  subject={
                    reasonRequest.kind === 'withdraw'
                      ? reasonRequest.page.title
                      : reasonRequest.item.payload.title
                  }
                  question={
                    reasonRequest.kind === 'withdraw'
                      ? 'Why should this public page be withdrawn?'
                      : reasonRequest.decision === 'request_changes'
                        ? 'What should the editor change?'
                        : 'Why is this being rejected?'
                  }
                  submitLabel={
                    reasonRequest.kind === 'withdraw'
                      ? 'Withdraw page'
                      : reasonRequest.decision === 'reject'
                        ? 'Reject draft'
                        : 'Request changes'
                  }
                  danger={reasonRequest.decision !== 'request_changes'}
                  onSubmit={submitReason}
                  onClose={() => setReasonRequest(null)}
                />
              )}

              <Section
                label="Draft and review queue"
                meta={
                  orderedItems.length
                    ? `${orderedItems.length} ${orderedItems.length === 1 ? 'draft' : 'drafts'}`
                    : undefined
                }
              >
                {(awaitingReview > 0 || readyToPublish > 0) && (
                  <p className="meta">
                    {[
                      awaitingReview > 0 &&
                        `${awaitingReview} awaiting your review`,
                      readyToPublish > 0 &&
                        `${readyToPublish} approved and ready to publish`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {orderedItems.length > 0 && (
                  <div
                    className="stackSm"
                    style={{ margin: 'var(--space-2) 0' }}
                  >
                    <div
                      className="pillRow"
                      role="group"
                      aria-label="Filter drafts"
                    >
                      <FilterPill
                        active={queueFilter === 'action'}
                        icon={Inbox}
                        onClick={() => setQueueFilter('action')}
                      >
                        {`Needs my action (${actionableCount})`}
                      </FilterPill>
                      <FilterPill
                        active={queueFilter === 'all'}
                        icon={Layers3}
                        onClick={() => setQueueFilter('all')}
                      >
                        {`All (${orderedItems.length})`}
                      </FilterPill>
                    </div>
                    <p className="metaMuted" role="status">
                      {queueFilter === 'action'
                        ? `Showing ${filteredRows.length} of ${orderedItems.length} ${orderedItems.length === 1 ? 'draft' : 'drafts'} that need your action`
                        : `Showing all ${orderedItems.length} ${orderedItems.length === 1 ? 'draft' : 'drafts'}, those needing your action first`}
                    </p>
                  </div>
                )}
                {!orderedItems.length ? (
                  <Empty
                    icon={FilePenLine}
                    title="No content drafts yet"
                    body={
                      data.permissions.canDraft
                        ? 'Choose New draft to create an event, announcement, or public page.'
                        : 'Drafts sent for review or approved for publication will appear here.'
                    }
                  />
                ) : !filteredRows.length ? (
                  <Empty
                    icon={Inbox}
                    title="Nothing needs your action"
                    body="No drafts are waiting for your review, publication, or revision."
                    cta={
                      <Button sm onClick={() => setQueueFilter('all')}>
                        Show all drafts
                      </Button>
                    }
                  />
                ) : (
                  <div className="stackSm">
                    {filteredRows.map(
                      ({
                        item,
                        own,
                        editable,
                        submittable,
                        reviewable,
                        publishable,
                      }) => (
                        <ContentQueueItem
                          key={item.id}
                          item={item}
                          own={own}
                          editable={editable}
                          submittable={submittable}
                          reviewable={reviewable}
                          publishable={publishable}
                          busy={locked}
                          onOpen={() => openItem(item.id)}
                          onEdit={() => editItem(item)}
                          onRequestReview={() => requestReview(item)}
                        />
                      ),
                    )}
                  </div>
                )}
              </Section>

              {data.permissions.canDraft && (
                <Section label="Public pages">
                  {data.pages.map((page) => {
                    const publication = data.publications.find(
                      (item) =>
                        item.contentType === 'page' &&
                        item.contentKey === page.slug &&
                        item.status === 'published',
                    )
                    return (
                      <article key={page.slug} className="card cardTight">
                        <h3>{page.title}</h3>
                        <p className="meta">
                          {publication
                            ? 'Published reviewed revision'
                            : 'Editorial baseline or withdrawn'}
                        </p>
                        <div className="rowGap">
                          <Button
                            disabled={locked}
                            onClick={() => editPayload('page', page)}
                          >
                            Edit {page.title}
                          </Button>
                          {publication && data.permissions.canPublish && (
                            <Button
                              variant="danger"
                              disabled={locked}
                              onClick={() =>
                                setReasonRequest({
                                  kind: 'withdraw',
                                  page,
                                  publication,
                                })
                              }
                            >
                              Withdraw {page.title}
                            </Button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </Section>
              )}
              {data.permissions.canDraft && (
                <Section label="Live content">
                  <p className="meta">
                    Select a live item to prepare an update. Changes go through
                    the same review as any other draft.
                  </p>
                  <div className="grid2">
                    <LiveList
                      heading="Events"
                      emptyText="No live events."
                      items={data.live.events}
                      onSelect={(event) => editPayload('event', event)}
                    />
                    <LiveList
                      heading="Announcements"
                      emptyText="No live announcements."
                      items={data.live.announcements}
                      onSelect={(announcement) =>
                        editPayload('announcement', announcement)
                      }
                    />
                  </div>
                </Section>
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}

function LiveList({ heading, emptyText, items, onSelect }) {
  return (
    <div className="card cardTight">
      <h3>{heading}</h3>
      {!items.length ? (
        <p className="meta">{emptyText}</p>
      ) : (
        <div className="contentLiveList">
          {items.map((item) => (
            <button
              key={item.slug}
              type="button"
              className="contentLiveItem"
              onClick={() => onSelect(item)}
            >
              <span>{item.title}</span>
              <small>{item.slug}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
