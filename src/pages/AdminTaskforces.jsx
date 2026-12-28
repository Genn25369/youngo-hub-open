import { useState } from 'react'
import { TbDownload as Download, TbFlag as Flag } from 'react-icons/tb'
import { useApi } from '../lib/api.js'
import { Async, Empty, PageHeader } from '../components/ui.jsx'

function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const SOURCE_LABELS = {
  hub_join: 'Tapped Join on the Hub',
  hub_confirm: 'Marked as joined',
  admin: 'Recorded by an admin',
}

/** Admin view: who joined each taskforce via the Hub, with CSV export. */
export function AdminTaskforces() {
  const overview = useApi('/member/admin/taskforces')
  const [scope, setScope] = useState('')
  const members = useApi(
    `/member/admin/taskforces/members${scope ? `?taskforce=${encodeURIComponent(scope)}` : ''}`,
    [scope],
  )

  return (
    <div className="stack">
      <PageHeader
        icon={Flag}
        title="Taskforce joins"
        description="Who joined each taskforce via the Hub. The Hub cannot see WhatsApp, so these are taps on Join, not confirmed group membership."
      />
      <Async query={overview} skeletons={2}>
        {(data) =>
          data.campaigns.length === 0 ? (
            <Empty
              icon={Flag}
              title="No taskforces yet"
              body="Seed a campaign to start tracking joins."
            />
          ) : (
            data.campaigns.map((campaign) => (
              <section key={campaign.key} className="card">
                <div className="taskforceAdminActions">
                  <h2>{campaign.title}</h2>
                  <a
                    className="btn btn-secondary btn-sm"
                    href={`/api/member/admin/taskforces/export.csv?campaign=${encodeURIComponent(campaign.key)}`}
                  >
                    <Download size={15} aria-hidden /> Export campaign CSV
                  </a>
                </div>
                <div className="taskforceAdminScroll">
                  <table className="taskforceAdminTable taskforceAdminSummary">
                    <thead>
                      <tr>
                        <th>Taskforce</th>
                        <th>Joined</th>
                        <th>Left</th>
                        <th>Last join (UK)</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaign.taskforces.map((tf) => (
                        <tr key={tf.key}>
                          <td>
                            {tf.title}
                            {tf.status === 'closed' ? ' (closed)' : ''}
                          </td>
                          <td data-label="Joined">{tf.activeCount}</td>
                          <td data-label="Left">{tf.leftCount}</td>
                          <td data-label="Last join (UK)">
                            {formatDate(tf.lastJoinedAt)}
                          </td>
                          <td className="taskforceAdminActions">
                            <button
                              type="button"
                              className="linkButton"
                              onClick={() =>
                                setScope(scope === tf.key ? '' : tf.key)
                              }
                            >
                              {scope === tf.key ? 'Show all' : 'Show people'}
                            </button>
                            <a
                              className="linkButton"
                              href={`/api/member/admin/taskforces/export.csv?taskforce=${encodeURIComponent(tf.key)}`}
                            >
                              CSV
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )
        }
      </Async>

      <section className="card">
        <div className="taskforceAdminActions">
          <h2>{scope ? 'People' : 'All people'}</h2>
          <a
            className="btn btn-secondary btn-sm"
            href={`/api/member/admin/taskforces/export.csv${scope ? `?taskforce=${encodeURIComponent(scope)}` : ''}`}
          >
            <Download size={15} aria-hidden /> Export CSV
          </a>
        </div>
        <Async query={members} skeletons={2}>
          {(data) =>
            data.items.length === 0 ? (
              <p className="meta">No joins recorded yet.</p>
            ) : (
              <div
                className="taskforceAdminScroll"
                role="region"
                aria-label="People who joined, scroll sideways for more columns"
                tabIndex={0}
              >
                <table className="taskforceAdminTable taskforceAdminPeople">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Country</th>
                      <th>Taskforce</th>
                      <th>Status</th>
                      <th>Joined (UK)</th>
                      <th>Left (UK)</th>
                      <th>How</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((m) => (
                      <tr key={`${m.taskforce_key}-${m.accountId}`}>
                        <td>{m.name}</td>
                        <td>{m.email}</td>
                        <td>{m.country || '—'}</td>
                        <td>{m.taskforce_title}</td>
                        <td>{m.status === 'left' ? 'Left' : 'Joined'}</td>
                        <td>{formatDate(m.joined_at)}</td>
                        <td>{formatDate(m.left_at)}</td>
                        <td>{SOURCE_LABELS[m.source] || m.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Async>
      </section>
    </div>
  )
}
