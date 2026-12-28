import { useState } from 'react'
import {
  TbWorldSearch,
  TbSearch,
  TbCalendarTime,
  TbCircleCheck,
} from 'react-icons/tb'
import { Async, PageHeader, Empty, A } from '../components/ui.jsx'
import { useApi } from '../lib/api.js'
import { POLICY_STREAMS, selectPolicyNews } from '../../shared/policyNews.js'

export function PolicyNews() {
  const query = useApi('/resources')
  const [stream, setStream] = useState('')
  const [search, setSearch] = useState('')
  const filtered = Boolean(search.trim() || stream)
  const reset = () => {
    setSearch('')
    setStream('')
  }
  return (
    <div className="explorePage policyPage">
      <PageHeader
        icon={TbWorldSearch}
        title="Policy news"
        description="Selected EU, UNFCCC and G20 updates, reviewed for their relevance to youth engagement."
      />
      <div className="catalogTools policyTools">
        <label className="searchInputWrap">
          <TbSearch size={18} aria-hidden />
          <span className="srOnly">Search updates</span>
          <input
            className="input"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search policy updates"
          />
        </label>
        <label>
          <span className="srOnly">Policy stream</span>
          <select
            className="input"
            value={stream}
            onChange={(event) => setStream(event.target.value)}
          >
            <option value="">All streams</option>
            {Object.entries(POLICY_STREAMS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Async query={query}>
        {(data) => {
          const items = selectPolicyNews(data.items || [], { stream, search })
          return items.length ? (
            <>
              <div className="exploreCount">
                <span role="status">
                  {items.length} {items.length === 1 ? 'update' : 'updates'}
                </span>
                {filtered && (
                  <button className="btn btn-secondary" onClick={reset}>
                    Clear filters
                  </button>
                )}
                <A className="inlineLink" href="/resources">
                  Browse all resources
                </A>
              </div>
              <div className="cardGrid">
                {items.map((item) => (
                  <NewsCard key={item.slug} item={item} />
                ))}
              </div>
            </>
          ) : (
            <Empty
              icon={TbWorldSearch}
              title={
                filtered
                  ? 'No matching policy updates'
                  : 'No policy updates yet'
              }
              body={
                filtered
                  ? 'Try another stream or search term.'
                  : 'New updates will appear here after review. You can explore the resource catalogue in the meantime.'
              }
              cta={
                <div className="rowGap">
                  {filtered && (
                    <button className="btn btn-secondary" onClick={reset}>
                      Clear filters
                    </button>
                  )}
                  <A className="btn btn-secondary" href="/resources">
                    Browse all resources
                  </A>
                </div>
              }
            />
          )
        }}
      </Async>
    </div>
  )
}

const dateOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
}
const date = new Intl.DateTimeFormat('en-GB', dateOptions)
const deadline = new Intl.DateTimeFormat('en-GB', {
  ...dateOptions,
  hour: '2-digit',
  minute: '2-digit',
})

function NewsCard({ item }) {
  const news = item.policyNews
  return (
    <article className="card newsCard">
      <div className="exploreCount">
        <span className="chip chip-accent">{POLICY_STREAMS[news.stream]}</span>
        <time className="meta" dateTime={news.sourcePublishedAt}>
          Published {date.format(new Date(news.sourcePublishedAt))}
        </time>
      </div>
      <h2>
        <a
          className="inlineLink"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {item.title}
        </a>
      </h2>
      <p className="meta">
        {[item.publisher, news.status].filter(Boolean).join(' / ')}
      </p>
      {news.deadlineAt && (
        <p className="newsDeadline">
          <TbCalendarTime size={18} aria-hidden />
          <time dateTime={news.deadlineAt}>
            Deadline {deadline.format(new Date(news.deadlineAt))} UTC
          </time>
        </p>
      )}
      <p>{item.summary}</p>
      <div className="newsImpact">
        <strong>Youth participation</strong>
        <p>{news.significance}</p>
      </div>
      <footer className="entityCardFooter">
        <div className="rowGap">
          {news.citations.map((url, i) => (
            <a
              key={url}
              className="inlineLink"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Source {i + 1} / {new URL(url).hostname}
            </a>
          ))}
        </div>
        <p className="meta">{news.caveat}</p>
        <p className="meta rowGap">
          <TbCircleCheck size={17} aria-hidden />
          Checked {date.format(new Date(news.checkedAt))}
        </p>
      </footer>
    </article>
  )
}
