import { ASSIGNMENT_LABELS } from '../../shared/responsibilities.js'
import { useEffect, useMemo, useState } from 'react'
import { apiGet, useApi } from '../lib/api.js'
import {
  A,
  Async,
  Button,
  Empty,
  ErrorCard,
  StatusChip,
  PageHeader,
} from '../components/ui.jsx'
import { useAccount } from '../lib/accountContext.jsx'
import {
  TbArrowRight as ArrowRight,
  TbBriefcase as Briefcase,
  TbKey as Key,
  TbMail as Mail,
  TbListCheck as ListChecks,
  TbRadio as Radio,
  TbUsers as Users,
} from 'react-icons/tb'

function roleForGroup(access, slug) {
  return (
    access.wgAssignments?.find((item) => item.wgSlug === slug)?.role ||
    (access.manageAllWgs ? 'admin' : 'contact')
  )
}

export function CpOverview() {
  const [search, setSearch] = useState('')
  const { account } = useAccount()
  const groups = useApi('/groups', [account?.id])
  const access = account?.access || { wgAssignments: [], manageAllWgs: false }
  const [reviews, setReviews] = useState(null)
  const [reviewAttempt, setReviewAttempt] = useState(0)

  const assignedSlugs = useMemo(() => {
    if (access.manageAllWgs) return null
    return new Set(
      (access.wgAssignments || []).map((item) => item.wgSlug).filter(Boolean),
    )
  }, [access.manageAllWgs, access.wgAssignments])

  const source = !groups.loading && !groups.error ? groups.data : null
  const assigned = useMemo(() => {
    const items = source?.items || []
    return access.manageAllWgs
      ? items
      : items.filter((group) => assignedSlugs?.has(group.slug))
  }, [source, access.manageAllWgs, assignedSlugs])

  useEffect(() => {
    if (!source) return undefined
    let cancelled = false
    Promise.all(
      assigned.map(async (group) => {
        try {
          const data = await apiGet(
            `/member/cp/${encodeURIComponent(group.slug)}/members`,
          )
          const pending = (data.items || []).filter(
            (m) => m.status === 'pending_approval' || m.status === 'interested',
          ).length
          return [group.slug, pending]
        } catch {
          return [group.slug, null]
        }
      }),
    ).then((pairs) => {
      if (cancelled) return
      setReviews({
        source,
        assigned,
        accountId: account?.id,
        attempt: reviewAttempt,
        counts: Object.fromEntries(pairs),
      })
    })
    return () => {
      cancelled = true
    }
  }, [source, assigned, account?.id, reviewAttempt])

  const pendingByWg =
    reviews?.source === source &&
    reviews?.assigned === assigned &&
    reviews?.accountId === account?.id &&
    reviews?.attempt === reviewAttempt
      ? reviews.counts
      : null
  const reviewFailed =
    pendingByWg && Object.values(pendingByWg).some((count) => count === null)
  const pendingTotal =
    pendingByWg && !reviewFailed
      ? Object.values(pendingByWg).reduce((sum, n) => sum + n, 0)
      : null

  return (
    <div className="mcConsole cpIndex">
      <PageHeader
        icon={Briefcase}
        title="Working Group workspaces"
        description="Review membership requests and organise activities in your assigned groups."
      />
      {groups.data && !groups.error && (
        <Button disabled={groups.loading} onClick={groups.retry}>
          Refresh workspaces
        </Button>
      )}
      {groups.loading && <p role="status">Loading working group workspaces…</p>}
      {source && !pendingByWg && <p role="status">Checking pending reviews…</p>}
      {reviewFailed && (
        <ErrorCard
          message="Some review counts could not be loaded. The total is unavailable until all assigned groups are checked."
          onRetry={() => setReviewAttempt((attempt) => attempt + 1)}
        />
      )}
      <div className="metricGrid">
        <div className="metricCard">
          <Users size={20} aria-hidden />
          <strong>
            {access.manageAllWgs ? 'All' : access.wgAssignments?.length || 0}
          </strong>
          <span>Accessible groups</span>
        </div>
        <div className="metricCard">
          <ListChecks size={20} aria-hidden />
          <strong>
            {groups.error || reviewFailed
              ? 'Unavailable'
              : pendingTotal === null
                ? 'Checking…'
                : pendingTotal}
          </strong>
          <span>Awaiting review</span>
        </div>
        <A href="/mail" className="metricCard">
          <Mail size={20} aria-hidden />
          <strong>Mail</strong>
          <span>Draft a note to your group</span>
        </A>
        <A href="/account/agent" className="metricCard">
          <Key size={20} aria-hidden />
          <strong>Agent</strong>
          <span>Connect your AI agent as this mandate</span>
        </A>
      </div>
      <section className="mcSection">
        <div className="mcSectionHead">
          <h2>Your WG workspaces</h2>
          <span className="mcSectionHint">
            <Radio size={14} aria-hidden /> Open a group to review joiners
          </span>
        </div>

        <input
          type="search"
          className="input"
          aria-label="Search workspaces"
          placeholder="Search workspaces"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Async
          query={groups}
          empty={(data) =>
            !data.items?.length ? (
              <Empty icon={Briefcase} title="No working groups available" />
            ) : null
          }
        >
          {() => {
            if (!assigned.length) {
              return (
                <Empty
                  icon={Briefcase}
                  title="No WG assignment yet"
                  body="An administrator can record your selected Contact Point mandate, with its appointment evidence and term."
                />
              )
            }
            const shown = assigned.filter((g) =>
              [g.name, g.focusLine]
                .join(' ')
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
            )
            if (!shown.length)
              return <p role="status">No matching workspaces.</p>
            return (
              <div className="cardGrid">
                {shown.map((group) => {
                  const pending = pendingByWg?.[group.slug]
                  const role = roleForGroup(access, group.slug)
                  return (
                    <A
                      key={group.slug}
                      href={`/cp/${group.slug}`}
                      className="card entityCard"
                    >
                      <div className="mcWgTileTop">
                        <Users size={22} aria-hidden />
                        <StatusChip status="active" />
                      </div>
                      <h3>{group.name}</h3>
                      <p className="mcWgFocus">{group.focusLine}</p>
                      <div className="mcWgMeta">
                        <span className="mcPill mono">
                          {role === 'admin'
                            ? 'Administrative access'
                            : ASSIGNMENT_LABELS[role] || role}
                        </span>
                        {pending == null ? (
                          <span className="mcPill mono">
                            {pending === null
                              ? 'Review count unavailable'
                              : 'Checking reviews…'}
                          </span>
                        ) : pending > 0 ? (
                          <span className="mcPill mcPillWarn mono">
                            <ListChecks size={12} aria-hidden />
                            {pending} pending
                          </span>
                        ) : (
                          <span className="mcPill mono">
                            <Users size={12} aria-hidden />
                            clear
                          </span>
                        )}
                      </div>
                      <span className="mcWgCta">
                        Sessions and members{' '}
                        <ArrowRight size={15} aria-hidden />
                      </span>
                    </A>
                  )
                })}
              </div>
            )
          }}
        </Async>
      </section>
    </div>
  )
}
