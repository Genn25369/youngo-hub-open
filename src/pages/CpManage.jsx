import { SidePanel } from '../components/SidePanel.tsx'
import { TbUsers as Users, TbPlus as Plus } from 'react-icons/tb'
import { ASSIGNMENT_LABELS } from '../../shared/responsibilities.js'
import { useMemo, useState } from 'react'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  Async,
  BackLink,
  Button,
  Empty,
  ErrorCard,
  PageHeader,
  FilterPill,
} from '../components/ui.jsx'
import { SearchableSelect } from '../components/FormControls.jsx'
import { WG_ACTIVITY_KINDS } from '../../shared/workflows.js'
import { workingGroupLabel } from '../../shared/workingGroups.js'
import { CpSessions } from '../features/cp-sessions/CpSessions.jsx'
import { PublicActionsPilot } from '../features/public-actions/PublicActionsPilot.jsx'
import { CpContactRequests } from '../features/wg-contact/CpContactRequests.jsx'
import { MandateAccessRequests } from '../features/wg-contact/MandateAccessRequests.jsx'

export function CpManage({ slug }) {
  const { account } = useAccount()
  const access = account?.access
  const manages =
    access?.manageAllWgs || access?.managedWgs?.includes(slug) || false
  if (!manages && access?.sessionWgs?.includes(slug))
    return <SessionPublisherWorkspace key={slug} slug={slug} />
  return <CpManageWorkspace key={slug} slug={slug} />
}

// A session publisher posts sessions only: no roster, approvals or activities.
function SessionPublisherWorkspace({ slug }) {
  const name = workingGroupLabel(slug)
  return (
    <div className="stack">
      <PageHeader
        icon={Users}
        title={name}
        description="Post sessions for this group. You can edit or cancel the sessions you posted."
      />
      <CpSessions slug={slug} groupName={name} />
      <PublicActionsPilot slug={slug} />
    </div>
  )
}

function CpManageWorkspace({ slug }) {
  const { account } = useAccount()
  const [activityBusy, setActivityBusy] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [filter, setFilter] = useState('pending')
  const groups = useApi('/groups', [account?.id])
  const memberQuery = useApi(`/member/cp/${encodeURIComponent(slug)}/members`, [
    account?.id,
  ])
  const members =
    !memberQuery.loading && !memberQuery.error
      ? memberQuery.data?.items || []
      : []
  const [roleBusy, setRoleBusy] = useState(false)
  const [error, setError] = useState(null)
  const [form, setForm] = useState({
    kind: 'call',
    title: '',
    body: '',
    startsAt: '',
  })
  const [msg, setMsg] = useState(null)

  const load = () => {
    setError(null)
    setMsg(null)
    memberQuery.retry()
  }

  const setRole = async (accountId, role, status) => {
    if (
      roleBusy ||
      activityBusy ||
      memberQuery.loading ||
      memberQuery.error ||
      groups.loading ||
      groups.error
    )
      return
    setRoleBusy(true)
    setError(null)
    try {
      await apiPost(
        `/member/cp/${encodeURIComponent(slug)}/members/${accountId}/role`,
        { role, status },
      )
      load()
    } catch (e) {
      setError(e.message)
      if ([401, 403].includes(e.status)) memberQuery.retry()
    } finally {
      setRoleBusy(false)
    }
  }

  const addActivity = async (e) => {
    e.preventDefault()
    if (
      roleBusy ||
      activityBusy ||
      memberQuery.loading ||
      memberQuery.error ||
      groups.loading ||
      groups.error
    )
      return
    setMsg(null)
    setError(null)
    setActivityBusy(true)
    try {
      await apiPost(`/member/cp/${encodeURIComponent(slug)}/activities`, {
        ...form,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      })
      setForm({ kind: 'call', title: '', body: '', startsAt: '' })
      setActivityOpen(false)
      setMsg('Activity registered.')
    } catch (err) {
      setError(err.message)
      if ([401, 403].includes(err.status)) memberQuery.retry()
    } finally {
      setActivityBusy(false)
    }
  }

  const pending = useMemo(
    () =>
      members.filter(
        (m) => m.status === 'pending_approval' || m.status === 'interested',
      ),
    [members],
  )
  const active = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  )

  return (
    <div className="stack">
      <BackLink href="/cp">Working Group workspaces</BackLink>
      {memberQuery.data && !memberQuery.error && (
        <Button
          disabled={memberQuery.loading || roleBusy || activityBusy}
          onClick={load}
        >
          Refresh membership
        </Button>
      )}
      {memberQuery.loading && <p role="status">Loading group membership…</p>}

      <Async query={groups} skeletons={2}>
        {(g) => {
          const group = (g.items || []).find((x) => x.slug === slug)
          return (
            <Async query={{ ...memberQuery, retry: load }} skeletons={2}>
              {() => (
                <>
                  <PageHeader
                    icon={Users}
                    title={group?.name || slug}
                    description="Contact Point workspace · Post sessions, review membership requests and organise group activities."
                    action={
                      <Button
                        disabled={roleBusy || activityBusy}
                        onClick={() => {
                          setError(null)
                          setActivityOpen(true)
                        }}
                      >
                        <Plus size={18} aria-hidden />
                        Add activity
                      </Button>
                    }
                  />
                  <CpContactRequests slug={slug} />
                  <MandateAccessRequests />
                  <CpSessions slug={slug} groupName={group?.name} />
                  <PublicActionsPilot slug={slug} />
                  <div className="filterRow" aria-label="Membership requests">
                    <FilterPill
                      active={filter === 'pending'}
                      onClick={() => setFilter('pending')}
                    >
                      Awaiting review ({pending.length})
                    </FilterPill>
                    <FilterPill
                      active={filter === 'active'}
                      onClick={() => setFilter('active')}
                    >
                      Active members ({active.length})
                    </FilterPill>
                    <FilterPill
                      active={filter === 'all'}
                      onClick={() => setFilter('all')}
                    >
                      All ({members.length})
                    </FilterPill>
                  </div>
                  {error && !activityOpen && (
                    <ErrorCard message={error} onRetry={load} />
                  )}
                  {msg && <p className="mcFlash">{msg}</p>}

                  <div>
                    <section className="card">
                      <div className="mcSectionHead">
                        <h2>Group membership</h2>
                        <span className="mcSectionHint mono">
                          {members.length} records
                        </span>
                      </div>
                      {(filter === 'pending'
                        ? pending
                        : filter === 'active'
                          ? active
                          : members
                      ).length === 0 ? (
                        <Empty
                          title="No members in this view"
                          body="When members unlock this workspace they appear here."
                        />
                      ) : (
                        <div className="mcQueue">
                          {(filter === 'pending'
                            ? pending
                            : filter === 'active'
                              ? active
                              : members
                          ).map((m) => {
                            const needsReview =
                              m.status === 'pending_approval' ||
                              m.status === 'interested'
                            return (
                              <div
                                key={`${m.account_id}-${m.wg_slug}`}
                                className={`mcQueueRow${needsReview ? ' mcQueueRowWarn' : ''}`}
                              >
                                <div className="mcQueueCopy">
                                  <strong>{m.name || m.email}</strong>
                                  <p className="mcQueueMeta mono">
                                    {m.email}
                                    <span aria-hidden> · </span>
                                    {m.status.replaceAll('_', ' ')}
                                    <span aria-hidden> · </span>
                                    {ASSIGNMENT_LABELS[m.role_in_wg] ||
                                      m.role_in_wg}
                                  </p>
                                </div>
                                {needsReview && (
                                  <div className="mcQueueActions">
                                    <Button
                                      sm
                                      disabled={roleBusy || activityBusy}
                                      variant="secondary"
                                      onClick={() =>
                                        setRole(
                                          m.account_id,
                                          'member',
                                          'active',
                                        )
                                      }
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      sm
                                      disabled={roleBusy || activityBusy}
                                      variant="ghost"
                                      onClick={() =>
                                        setRole(
                                          m.account_id,
                                          'member',
                                          'rejected',
                                        )
                                      }
                                    >
                                      Reject
                                    </Button>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </section>

                    {activityOpen && (
                      <SidePanel
                        title="Add activity"
                        onClose={() => setActivityOpen(false)}
                      >
                        {error && <ErrorCard message={error} />}
                        <form className="stack" onSubmit={addActivity}>
                          <SearchableSelect
                            label="Kind"
                            options={WG_ACTIVITY_KINDS.map(
                              ([value, label]) => ({
                                value,
                                label,
                              }),
                            )}
                            value={form.kind}
                            onChange={(kind) =>
                              setForm((current) => ({ ...current, kind }))
                            }
                            searchPlaceholder="Search activity types…"
                          />
                          <label className="field">
                            <span>Title</span>
                            <input
                              className="input"
                              value={form.title}
                              onChange={(e) =>
                                setForm((f) => ({
                                  ...f,
                                  title: e.target.value,
                                }))
                              }
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Details</span>
                            <textarea
                              className="input textarea"
                              aria-label="Details"
                              rows={3}
                              value={form.body}
                              onChange={(e) =>
                                setForm((f) => ({ ...f, body: e.target.value }))
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Starts (optional)</span>
                            <input
                              className="input"
                              type="datetime-local"
                              value={form.startsAt}
                              onChange={(e) =>
                                setForm((f) => ({
                                  ...f,
                                  startsAt: e.target.value,
                                }))
                              }
                            />
                          </label>
                          <Button
                            type="submit"
                            variant="primary"
                            disabled={activityBusy || roleBusy}
                          >
                            {activityBusy ? 'Saving…' : 'Add activity'}
                          </Button>
                        </form>
                      </SidePanel>
                    )}
                  </div>
                </>
              )}
            </Async>
          )
        }}
      </Async>
    </div>
  )
}
