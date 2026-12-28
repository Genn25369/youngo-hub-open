import { useEffect, useState } from 'react'
import {
  TbChevronLeft as ChevronLeft,
  TbChevronRight as ChevronRight,
  TbListCheck as ListCheck,
  TbSearch as Search,
  TbUserMinus as UserMinus,
  TbUsers as Users,
} from 'react-icons/tb'
import { PageSectionNav } from '../components/PageSectionNav.jsx'
import { useAccount } from '../lib/accountContext.jsx'
import { useApi } from '../lib/api.js'
import { Async, Button, Empty, PageHeader, Section } from '../components/ui.jsx'

export const REMOVAL_KIND_LABELS = {
  unsubscribed: 'Unsubscribed',
  leaving_request: 'Asked to leave YOUNGO',
  admin: 'Removed by an admin',
}

const HUB_STATUS = {
  active: 'Hub member, active',
  terminated: 'Hub account, membership ended',
  expired: 'Hub account, membership expired',
  rejected: 'Hub account, rejected',
}

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function hubLabel(hubAccount) {
  if (!hubAccount) return 'No Hub account'
  return (
    HUB_STATUS[hubAccount.membershipStatus] ||
    `Hub account (${hubAccount.membershipStatus})`
  )
}

function useDebounced(value, ms = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

export function VerifiedMembers() {
  const { account } = useAccount()
  const teamRoles = account?.access?.teamRoles || []
  const isTeam = teamRoles.includes('membership_team')
  const [view, setView] = useState('current')
  const [searchInput, setSearchInput] = useState('')
  const search = useDebounced(searchInput.trim())
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [view, search])
  const params = new URLSearchParams({
    status: view,
    search,
    page: String(page),
    pageSize: '50',
  })
  const query = useApi(`/member/team/membership/verified-list?${params}`, [
    view,
    search,
    page,
  ])
  const shown = query.data ? { ...query, loading: false } : query

  return (
    <div>
      <PageHeader
        icon={ListCheck}
        title="Verified membership list"
        description="The YOUNGO constituency list, kept current. People who unsubscribe or ask to leave are taken off and listed with the reason. Visible to admins and the Membership Team only."
      >
        {isTeam && <PageSectionNav section="membership" />}
      </PageHeader>
      <Async query={shown} skeletons={5}>
        {(data) => {
          const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
          const s = data.summary
          return (
            <>
              <div
                className="metricGrid"
                role="group"
                aria-label="Verified list summary"
              >
                <div className="metricCard">
                  <Users size={18} aria-hidden />
                  <strong data-testid="verified-current-count">
                    {s.current.toLocaleString('en-GB')}
                  </strong>
                  <span>on the verified list now</span>
                </div>
                <div className="metricCard">
                  <UserMinus size={18} aria-hidden />
                  <strong data-testid="verified-removed-count">
                    {s.removed.toLocaleString('en-GB')}
                  </strong>
                  <span>
                    taken off ({s.removedByKind.unsubscribed} unsubscribed
                    {s.removedByKind.leaving_request
                      ? `, ${s.removedByKind.leaving_request} asked to leave`
                      : ''}
                    {s.removedByKind.admin
                      ? `, ${s.removedByKind.admin} by an admin`
                      : ''}
                    )
                  </span>
                </div>
                <div className="metricCard">
                  <ListCheck size={18} aria-hidden />
                  <strong>{s.everOnList.toLocaleString('en-GB')}</strong>
                  <span>on the list as received</span>
                </div>
              </div>

              <div className="catalogTools verifiedTools">
                <div
                  className="pillRow"
                  role="group"
                  aria-label="Which people to show"
                >
                  <button
                    type="button"
                    className={`pill ${view === 'current' ? 'active' : ''}`}
                    aria-pressed={view === 'current'}
                    onClick={() => setView('current')}
                  >
                    On the list
                  </button>
                  <button
                    type="button"
                    className={`pill ${view === 'removed' ? 'active' : ''}`}
                    aria-pressed={view === 'removed'}
                    onClick={() => setView('removed')}
                  >
                    Taken off
                  </button>
                </div>
                <label className="searchInputWrap">
                  <Search size={18} aria-hidden />
                  <span className="srOnly">Search by email or name</span>
                  <input
                    className="input"
                    type="search"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Search by email or name"
                  />
                </label>
              </div>

              <Section
                label={
                  view === 'removed' ? 'Taken off the list' : 'On the list'
                }
                feedback={false}
                action={
                  <span>
                    {data.total.toLocaleString('en-GB')} result
                    {data.total === 1 ? '' : 's'}
                  </span>
                }
              >
                {data.items.length ? (
                  <div
                    className="verifiedTable"
                    role="region"
                    aria-label={
                      view === 'removed'
                        ? 'People taken off the verified list'
                        : 'People on the verified list'
                    }
                    tabIndex={0}
                  >
                    <table>
                      <thead>
                        {view === 'removed' ? (
                          <tr>
                            <th scope="col">Email</th>
                            <th scope="col">Why</th>
                            <th scope="col">Requested (UK time)</th>
                            <th scope="col">Hub account</th>
                          </tr>
                        ) : (
                          <tr>
                            <th scope="col">Email</th>
                            <th scope="col">On list from</th>
                            <th scope="col">Hub account</th>
                          </tr>
                        )}
                      </thead>
                      <tbody>
                        {data.items.map((item) =>
                          view === 'removed' ? (
                            <tr key={item.id} data-kind={item.removalKind}>
                              <td data-label="Email">
                                <span className="verifiedEmail">
                                  {item.email}
                                </span>
                                {item.name && (
                                  <span className="metaMuted">{item.name}</span>
                                )}
                              </td>
                              <td data-label="Why">
                                <span
                                  className={`chip ${item.removalKind === 'leaving_request' ? 'chip-warn' : 'chip-neutral'}`}
                                >
                                  {REMOVAL_KIND_LABELS[item.removalKind] ||
                                    item.removalKind}
                                </span>
                                <span className="metaMuted verifiedReason">
                                  {item.removalReason}
                                </span>
                                {item.removalSource && (
                                  <span className="metaMuted">
                                    Seen in: {item.removalSource}
                                  </span>
                                )}
                              </td>
                              <td data-label="Requested (UK time)">
                                {formatDate(item.removalRequestedAt)}
                                <span className="metaMuted">
                                  Taken off {formatDate(item.removedAt)}
                                </span>
                              </td>
                              <td data-label="Hub account">
                                {hubLabel(item.hubAccount)}
                              </td>
                            </tr>
                          ) : (
                            <tr key={item.id}>
                              <td className="verifiedEmail" data-label="Email">
                                {item.email}
                              </td>
                              <td data-label="On list from">
                                {item.listSource.replace(/_/g, ' ')}
                              </td>
                              <td data-label="Hub account">
                                {hubLabel(item.hubAccount)}
                              </td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    icon={Search}
                    title={
                      search
                        ? 'No one matches that search'
                        : view === 'removed'
                          ? 'No one has been taken off the list'
                          : 'The verified list has not been loaded yet'
                    }
                    body={search ? 'Change or clear the search.' : undefined}
                  />
                )}
                {pages > 1 && (
                  <nav className="pagination" aria-label="List pages">
                    <Button
                      sm
                      variant="ghost"
                      disabled={data.page <= 1}
                      onClick={() => setPage((value) => Math.max(1, value - 1))}
                    >
                      <ChevronLeft size={16} aria-hidden />
                      Previous
                    </Button>
                    <span className="meta">
                      Page {data.page} of {pages}
                    </span>
                    <Button
                      sm
                      variant="ghost"
                      disabled={data.page >= pages}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      Next
                      <ChevronRight size={16} aria-hidden />
                    </Button>
                  </nav>
                )}
              </Section>
            </>
          )
        }}
      </Async>
    </div>
  )
}
