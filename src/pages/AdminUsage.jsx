import { useState } from 'react'
import { TbChartBar as ChartBar } from 'react-icons/tb'
import { useApi } from '../lib/api.js'
import {
  Async,
  BackLink,
  Empty,
  FilterPill,
  PageHeader,
  Section,
} from '../components/ui.jsx'

const PERIODS = [7, 30, 90]

function dayLabel(day) {
  return new Date(day).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
}

function Figure({ label, value, note }) {
  return (
    <div className="card cardTight usageFigure">
      <span className="meta">{label}</span>
      <strong>{value.toLocaleString('en-GB')}</strong>
      {note && <span className="metaMuted">{note}</span>}
    </div>
  )
}

/** The axis top: the smallest round number that fits the busiest day. */
function axisTop(value) {
  const step = 10 ** Math.floor(Math.log10(Math.max(value, 1)))
  return [1, 2, 3, 4, 5, 6, 8, 10].map((n) => n * step).find((n) => n >= value)
}

function DailyChart({ daily }) {
  const [picked, setPicked] = useState(null)
  const top = axisTop(Math.max(...daily.map((d) => d.new + d.returning)))
  const index = Math.min(picked ?? daily.length - 1, daily.length - 1)
  const day = daily[index]
  const move = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    setPicked(Math.min(daily.length - 1, Math.max(0, index + step)))
  }

  return (
    <div className="card usageChartCard">
      <div className="usageChartTop">
        <p aria-live="polite">
          <strong>{day.new + day.returning}</strong> on {dayLabel(day.day)}
          <span className="metaMuted">
            {' '}
            · {day.returning} returning, {day.new} new
          </span>
        </p>
        <div className="usageLegend">
          <span data-series="returning">Returning</span>
          <span data-series="new">Signed up that day</span>
        </div>
      </div>
      <div className="usagePlot">
        <div className="usageAxis" aria-hidden="true">
          <span>{top}</span>
          <span>0</span>
        </div>
        <div
          className="usageBars"
          role="group"
          tabIndex={0}
          aria-label="Active people by day. Use the left and right arrow keys to read each day."
          onKeyDown={move}
          onPointerLeave={() => setPicked(null)}
        >
          {daily.map((entry, i) => (
            <div
              key={entry.day}
              className="usageBar"
              data-picked={i === index || undefined}
              onPointerEnter={() => setPicked(i)}
            >
              {entry.new > 0 && (
                <span
                  data-series="new"
                  style={{ height: `${(entry.new / top) * 100}%` }}
                />
              )}
              {entry.returning > 0 && (
                <span
                  data-series="returning"
                  style={{ height: `${(entry.returning / top) * 100}%` }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="usageDays metaMuted" aria-hidden="true">
        <span>{dayLabel(daily[0].day)}</span>
        {daily.length > 1 && <span>{dayLabel(daily.at(-1).day)}</span>}
      </div>
      <details className="usageDetails">
        <summary>Show as a table</summary>
        <UsageTable
          headings={['Day', 'Returning', 'New', 'Total']}
          rows={[...daily]
            .reverse()
            .map((d) => [
              d.day,
              dayLabel(d.day),
              d.returning,
              d.new,
              d.new + d.returning,
            ])}
        />
      </details>
    </div>
  )
}

/** Rows are [key, label, ...numbers]; headings leave out the key. */
function UsageTable({ headings, rows }) {
  return (
    <table className="usageTable">
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading} scope="col">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([key, label, ...values]) => (
          <tr key={key}>
            <th scope="row">{label}</th>
            {values.map((value, i) => (
              <td key={headings[i + 1]}>{value.toLocaleString('en-GB')}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function UsageContent({ data }) {
  if (!data.accounts || (!data.enabled && !data.daily.length))
    return (
      <Empty
        icon={ChartBar}
        title="Usage counting is off"
        body="Nothing is being recorded. It can be turned on once the privacy notice covers it."
      />
    )
  const { accounts, daily, pages, actions } = data
  const finished = daily.slice(0, -1)
  const average = finished.length
    ? Math.round(
        finished.reduce((sum, d) => sum + d.new + d.returning, 0) /
          finished.length,
      )
    : null

  return (
    <>
      {!data.enabled && (
        <p className="meta" role="status">
          Counting is off. These are the totals recorded before it stopped.
        </p>
      )}
      <div className="usageFigures">
        <Figure
          label="Active today"
          value={accounts.activeToday}
          note={
            average === null ? 'So far' : `So far. Daily average: ${average}`
          }
        />
        <Figure label="Active in 7 days" value={accounts.active7} />
        <Figure label="Active in 30 days" value={accounts.active30} />
        <Figure
          label="Accounts"
          value={accounts.total}
          note={`${accounts.fullAccess.toLocaleString('en-GB')} with full access`}
        />
      </div>

      <Section label="Active people by day" feedback={false}>
        {daily.length ? (
          <DailyChart daily={daily} />
        ) : (
          <p className="meta">No activity recorded in this period yet.</p>
        )}
      </Section>

      <Section label="Pages people open" feedback={false}>
        {pages.length ? (
          <div className="card">
            <UsageTable
              headings={['Page', 'Opens', 'People a day']}
              rows={pages.map((p) => [
                p.key,
                p.label,
                p.total,
                p.peoplePerDay || 'Under 0.1',
              ])}
            />
          </div>
        ) : (
          <p className="meta">No pages recorded in this period yet.</p>
        )}
      </Section>

      <Section label="Things people do" feedback={false}>
        {actions.length ? (
          <div className="card">
            <p className="meta">
              Did not work means the Hub refused the attempt or had an error,
              such as a wrong password or a missing field.
            </p>
            <UsageTable
              headings={['Action', 'Attempts', 'Did not work']}
              rows={actions.map((a) => [a.key, a.label, a.total, a.failed])}
            />
          </div>
        ) : (
          <p className="meta">No actions recorded in this period yet.</p>
        )}
      </Section>
    </>
  )
}

/** Admin view: how many people use the Hub, and what they use. */
export function AdminUsage() {
  const [days, setDays] = useState(30)
  const usage = useApi(`/member/admin/usage?days=${days}`)
  return (
    <div>
      <BackLink href="/admin">Admin</BackLink>
      <PageHeader
        icon={ChartBar}
        title="Usage"
        description="How many people use the Hub, and which parts. These are daily totals; they do not show who opened or did what. Days are in UTC."
      >
        <div className="pillRow" role="group" aria-label="Period">
          {PERIODS.map((n) => (
            <FilterPill key={n} active={days === n} onClick={() => setDays(n)}>
              Last {n} days
            </FilterPill>
          ))}
        </div>
      </PageHeader>
      <Async query={usage} skeletons={4}>
        {(data) => <UsageContent data={data} />}
      </Async>
    </div>
  )
}
