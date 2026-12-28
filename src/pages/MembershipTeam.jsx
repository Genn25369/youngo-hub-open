import { useEffect, useState } from 'react'
import { PageSectionNav } from '../components/PageSectionNav.jsx'
import { apiPatch, apiPost, useApi } from '../lib/api.js'
import { Async, PageHeader, Section } from '../components/ui.jsx'
import { ApplicationQueue } from '../features/membership-team/ApplicationQueue.jsx'
import { EndMembershipPanel } from '../features/membership-team/EndMembershipPanel.jsx'
import { GuardianRequests } from '../features/membership-team/GuardianRequests.jsx'
import {
  TbClock as Clock3,
  TbRefresh as RefreshCw,
  TbUserCheck as UserCheck,
} from 'react-icons/tb'

export function MembershipTeam() {
  const [ending, setEnding] = useState(null)
  const [reason, setReason] = useState('')
  const [filter, setFilter] = useState('inactive')
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])
  const params = new URLSearchParams({ view: filter, search: term, page })
  const query = useApi(`/member/team/membership/overview?${params}`)
  // Moving to another view, search or page keeps the last list on screen.
  const [last, setLast] = useState(null)
  useEffect(() => {
    if (query.data) setLast(query.data)
  }, [query.data])
  const latest = query.data || (query.error ? null : last)
  const [busy, setBusy] = useState(null)
  // Errors are shown next to the section whose action failed.
  const [actionError, setActionError] = useState(null)
  const fail = (scope, error) =>
    setActionError({ scope, message: error.message })

  const setStatus = async (id, status, confirmed = false) => {
    if (status === 'terminated' && !confirmed) {
      setReason('')
      setActionError(null)
      setEnding(id)
      return
    }
    setBusy(id)
    try {
      setActionError(null)
      await apiPatch(`/member/team/membership/accounts/${id}/status`, {
        status,
        reason,
      })
      setEnding(null)
      query.retry()
    } catch (error) {
      fail(ending ? 'panel' : 'queue', error)
    } finally {
      setBusy(null)
    }
  }

  const reviewAppeal = async (item, decision) => {
    setBusy(item.id)
    try {
      setActionError(null)
      await apiPost(
        `/member/team/membership/appeals/${item.appeal.id}/review`,
        { decision },
      )
      query.retry()
    } catch (error) {
      fail('queue', error)
    } finally {
      setBusy(null)
    }
  }

  const closeGuardianEnquiry = async (id) => {
    setBusy(id)
    try {
      setActionError(null)
      await apiPost(`/member/team/membership/guardian-enquiries/${id}/close`)
      query.retry()
    } catch (error) {
      fail('guardian', error)
    } finally {
      setBusy(null)
    }
  }

  // Keep the list on screen while it refreshes after an action, rather than
  // replacing it with skeletons (which also drops scroll position).
  const view = latest ? { ...query, data: latest, loading: false } : query
  const errorFor = (scope) =>
    actionError?.scope === scope ? actionError.message : null

  return (
    <div>
      <PageHeader
        icon={UserCheck}
        title="GCT · Membership"
        description="Read the full registration form, then activate, renew, or end membership."
      >
        <PageSectionNav section="membership" />
      </PageHeader>
      {query.loading && latest && (
        <p className="metaMuted" role="status">
          Refreshing…
        </p>
      )}
      <Async query={view} skeletons={5}>
        {(data) => {
          const { counts } = data
          return (
            <>
              <div
                className="metricGrid"
                role="group"
                aria-label="Membership summary"
              >
                <div className="metricCard">
                  <Clock3 size={18} aria-hidden />
                  <strong>{counts.inactive}</strong>
                  <span>not active</span>
                </div>
                <div className="metricCard">
                  <UserCheck size={18} aria-hidden />
                  <strong>{counts.verified}</strong>
                  <span>active members</span>
                </div>
                <div className="metricCard">
                  <RefreshCw size={18} aria-hidden />
                  <strong>{counts.renewals}</strong>
                  <span>renewals due</span>
                </div>
              </div>
              <ApplicationQueue
                items={data.items}
                counts={counts}
                total={data.total}
                page={data.page}
                pages={data.pages}
                onPage={setPage}
                filter={filter}
                onFilter={(next) => {
                  setFilter(next)
                  setPage(1)
                }}
                search={search}
                onSearch={setSearch}
                busyId={busy}
                error={errorFor('queue')}
                onStatus={setStatus}
                onAppealReview={reviewAppeal}
              />
              <GuardianRequests
                enquiries={data.guardianEnquiries || []}
                busyId={busy}
                error={errorFor('guardian')}
                onClose={closeGuardianEnquiry}
              />
            </>
          )
        }}
      </Async>
      {ending && (
        <EndMembershipPanel
          member={latest?.items.find((item) => item.id === ending)}
          reason={reason}
          onReason={setReason}
          error={errorFor('panel')}
          busy={busy === ending}
          onConfirm={() => setStatus(ending, 'terminated', true)}
          onClose={() => setEnding(null)}
        />
      )}
    </div>
  )
}
