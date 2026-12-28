import { TbSpeakerphone as OpportunitiesIcon } from 'react-icons/tb'
import { useState } from 'react'
import { useApi } from '../lib/api.js'
import { CardSchedule } from '../components/cards.jsx'
import {
  activeFilterCount,
  matchesFilters,
  toggleFilter,
} from '../lib/filterState.js'
import {
  Async,
  Empty,
  FilterChip,
  A,
  FilterPill,
  PageHeader,
  Section,
  SortButton,
  LifecycleTiming,
} from '../components/ui.jsx'
import {
  TbArrowUpRight as ArrowUpRight,
  TbSortAscendingLetters as ArrowDownAZ,
  TbCalendarTime as CalendarClock,
  TbCalendar as CalendarDays,
  TbCode as Code2,
  TbSchool as GraduationCap,
  TbStack3 as Layers3,
  TbBlendMode as Blend,
  TbSpeakerphone as Megaphone,
  TbMap as Map,
  TbMapPin as MapPin,
  TbDevices as MonitorSmartphone,
  TbPresentation as Presentation,
  TbSearch as Search,
  TbSparkles as Sparkles,
  TbVideo as Video,
} from 'react-icons/tb'
import { groupOpportunitiesByStatus } from '../lib/opportunityStatus.js'
import { regionKey, regionLabel, regionFilterPrefix } from '../lib/regions.js'

const KINDS = [
  { key: 'all', label: 'All types', icon: Layers3 },
  { key: 'event', label: 'Event', icon: CalendarDays },
  { key: 'workshop', label: 'Workshop', icon: Presentation },
  { key: 'hackathon', label: 'Hackathon', icon: Code2 },
  { key: 'opportunity', label: 'Opportunity', icon: Sparkles },
  { key: 'call', label: 'Open call', icon: Megaphone },
  { key: 'training', label: 'Training', icon: GraduationCap },
]

const FORMATS = [
  { key: 'all', label: 'Any format', icon: MonitorSmartphone },
  { key: 'online', label: 'Online', icon: Video },
  { key: 'in_person', label: 'In person', icon: MapPin },
  { key: 'hybrid', label: 'Hybrid', icon: Blend },
]

const KIND_LABEL = Object.fromEntries(
  KINDS.filter((k) => k.key !== 'all').map((k) => [k.key, k.label]),
)

const FORMAT_LABEL = {
  online: 'Online',
  in_person: 'In person',
  hybrid: 'Hybrid',
}

function OpportunityCard({
  item,
  closed,
  kindFilterState,
  formatFilterState,
  regionFilterState,
  onKindFilter,
  onFormatFilter,
  onRegionFilter,
}) {
  const where = item.format === 'online' ? null : item.location
  return (
    <article className="card entityCard opportunityCard">
      <div className="entityCardHeading opportunityCardCopy">
        <h3>{item.title}</h3>
        {item.organizationName && (
          <p className="metaMuted">{item.organizationName}</p>
        )}
      </div>
      <div className="entityCardTags">
        <FilterChip
          tone="accent"
          state={kindFilterState}
          onClick={onKindFilter}
        >
          {KIND_LABEL[item.kind] || item.kind}
        </FilterChip>
        <FilterChip state={formatFilterState} onClick={onFormatFilter}>
          {FORMAT_LABEL[item.format] || item.format}
        </FilterChip>
        {item.region && (
          <FilterChip state={regionFilterState} onClick={onRegionFilter}>
            {regionLabel(item.region)}
          </FilterChip>
        )}
      </div>
      {item.summary && <p className="entityCardSummary">{item.summary}</p>}
      {where && (
        <p className="entityCardMetaRow">
          <MapPin size={14} aria-hidden />
          <span>{where}</span>
        </p>
      )}
      <div className="entityCardFooter">
        {item.deadlineAt && (
          <LifecycleTiming
            iso={item.deadlineAt}
            label={closed ? 'Closed' : 'Apply by'}
            showCountdown={!closed}
          />
        )}
        {item.startsAt && <CardSchedule iso={item.startsAt} label="Starts" />}
        {(item.body || item.linkUrl) && (
          <div className="postingActions">
            {item.body && (
              <details className="postingDetails">
                <summary>Details</summary>
                <p>{item.body}</p>
              </details>
            )}
            {item.linkUrl && (
              <a
                className="btn btn-secondary"
                href={item.linkUrl}
                target="_blank"
                rel="noreferrer noopener"
                aria-label={
                  (closed ? 'Original post' : 'Check eligibility') +
                  ' for ' +
                  item.title +
                  ' (opens in a new tab)'
                }
              >
                {closed ? 'Original post' : 'Check eligibility'}{' '}
                <ArrowUpRight size={18} aria-hidden />
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

export function Opportunities() {
  const [kindFilters, setKindFilters] = useState({})
  const [formatFilters, setFormatFilters] = useState({})
  const [regionFilters, setRegionFilters] = useState({})
  const [typesOpen, setTypesOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('deadline')
  const moreCount =
    activeFilterCount(formatFilters) + activeFilterCount(regionFilters)
  const filtered = Boolean(
    search.trim() || activeFilterCount(kindFilters) || moreCount,
  )
  const reset = () => {
    setSearch('')
    setKindFilters({})
    setFormatFilters({})
    setRegionFilters({})
  }
  const query = useApi('/member/opportunities?kind=all&format=all')

  return (
    <div className="explorePage opportunitiesPage">
      <PageHeader
        icon={OpportunitiesIcon}
        title="Opportunities"
        description="Find open calls, fellowships, training and events from YOUNGO and partner organisations."
      />
      <Async
        query={query}
        empty={(data) =>
          data.items.length === 0 ? (
            <Empty
              icon={Megaphone}
              title="No opportunities published yet"
              body="New calls and events will appear here as they are published."
              cta={
                <A className="btn btn-secondary" href="/calendar">
                  Explore the calendar
                </A>
              }
            />
          ) : null
        }
      >
        {(data) => {
          const normalizedItems = data.items.map((item) => ({
            ...item,
            region: regionKey(item.region),
          }))
          const regions = [
            ...new Set(normalizedItems.map((item) => item.region)),
          ]
            .filter(Boolean)
            .sort((a, b) => regionLabel(a).localeCompare(regionLabel(b)))
          const needle = search.trim().toLocaleLowerCase()
          const items = normalizedItems
            .filter(
              (item) =>
                matchesFilters(item.kind, kindFilters) &&
                matchesFilters(item.format, formatFilters) &&
                matchesFilters(item.region, regionFilters) &&
                (!needle ||
                  [
                    item.title,
                    item.organizationName,
                    item.summary,
                    item.location,
                    regionLabel(item.region),
                  ]
                    .join(' ')
                    .toLocaleLowerCase()
                    .includes(needle)),
            )
            .sort((a, b) => {
              if (sort === 'title') return a.title.localeCompare(b.title)
              const now = Date.now()
              const aTime = new Date(a.deadlineAt || 0).getTime()
              const bTime = new Date(b.deadlineAt || 0).getTime()
              const aUpcoming = aTime >= now
              const bUpcoming = bTime >= now
              if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1
              return aUpcoming ? aTime - bTime : bTime - aTime
            })
          const groupedItems = groupOpportunitiesByStatus(items)
          const renderCards = (group, closed = false) =>
            group.map((item) => (
              <OpportunityCard
                key={item.id}
                item={item}
                closed={closed}
                kindFilterState={kindFilters[item.kind] || 'neutral'}
                formatFilterState={formatFilters[item.format] || 'neutral'}
                regionFilterState={regionFilters[item.region] || 'neutral'}
                onKindFilter={() =>
                  setKindFilters((current) => toggleFilter(current, item.kind))
                }
                onFormatFilter={() =>
                  setFormatFilters((current) =>
                    toggleFilter(current, item.format),
                  )
                }
                onRegionFilter={
                  item.region
                    ? () =>
                        setRegionFilters((current) =>
                          toggleFilter(current, item.region),
                        )
                    : undefined
                }
              />
            ))

          return (
            <>
              <div className="catalogTools">
                <div className="catalogSearchRow">
                  <label className="searchInputWrap">
                    <span className="srOnly">Search opportunities</span>
                    <Search size={18} strokeWidth={1.75} aria-hidden />
                    <input
                      className="input"
                      type="search"
                      placeholder="Search opportunities"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </label>
                  <div className="sortControl" aria-label="Sort opportunities">
                    <SortButton
                      active={sort === 'deadline'}
                      icon={CalendarClock}
                      onClick={() => setSort('deadline')}
                    >
                      Deadline
                    </SortButton>
                    <SortButton
                      active={sort === 'title'}
                      icon={ArrowDownAZ}
                      onClick={() => setSort('title')}
                    >
                      Title A–Z
                    </SortButton>
                  </div>
                </div>
                <div className="exploreFilters">
                  <button
                    className="btn btn-secondary typeToggle"
                    aria-controls="listing-types"
                    aria-expanded={typesOpen}
                    onClick={() => setTypesOpen(!typesOpen)}
                  >
                    Type ({activeFilterCount(kindFilters) || 'All'})
                  </button>
                  <fieldset id="listing-types" className="filterLevel">
                    <legend className="srOnly">Type</legend>
                    <div className="pillRow">
                      {KINDS.map((item) => (
                        <FilterPill
                          key={item.key}
                          active={
                            item.key === 'all' &&
                            activeFilterCount(kindFilters) === 0
                          }
                          state={
                            item.key === 'all'
                              ? undefined
                              : kindFilters[item.key] || 'neutral'
                          }
                          icon={item.icon}
                          onClick={() => {
                            if (item.key === 'all') setKindFilters({})
                            else {
                              setKindFilters((current) =>
                                toggleFilter(current, item.key),
                              )
                            }
                          }}
                        >
                          {item.label}
                        </FilterPill>
                      ))}
                    </div>
                  </fieldset>
                  <details className="extraFilters">
                    <summary>
                      More filters{moreCount > 0 && ' (' + moreCount + ')'}
                    </summary>
                    <fieldset className="filterLevel">
                      <legend>Format</legend>
                      <div className="pillRow">
                        {FORMATS.map((item) => (
                          <FilterPill
                            key={item.key}
                            active={
                              item.key === 'all' &&
                              activeFilterCount(formatFilters) === 0
                            }
                            state={
                              item.key === 'all'
                                ? undefined
                                : formatFilters[item.key] || 'neutral'
                            }
                            icon={item.icon}
                            onClick={() => {
                              if (item.key === 'all') setFormatFilters({})
                              else {
                                setFormatFilters((current) =>
                                  toggleFilter(current, item.key),
                                )
                              }
                            }}
                          >
                            {item.label}
                          </FilterPill>
                        ))}
                      </div>
                    </fieldset>
                    {regions.length > 0 && (
                      <fieldset className="filterLevel">
                        <legend>Region</legend>
                        <div className="pillRow">
                          <FilterPill
                            active={activeFilterCount(regionFilters) === 0}
                            icon={Map}
                            onClick={() => setRegionFilters({})}
                          >
                            All regions
                          </FilterPill>
                          {regions.map((region) => (
                            <FilterPill
                              key={region}
                              state={regionFilters[region] || 'neutral'}
                              prefix={regionFilterPrefix(
                                region,
                                regionLabel(region),
                              )}
                              onClick={() =>
                                setRegionFilters((current) =>
                                  toggleFilter(current, region),
                                )
                              }
                            >
                              {regionLabel(region)}
                            </FilterPill>
                          ))}
                        </div>
                      </fieldset>
                    )}
                  </details>
                </div>
              </div>
              {filtered && (
                <div className="exploreCount">
                  <span role="status">{items.length} results</span>
                  <button className="btn btn-secondary" onClick={reset}>
                    Clear filters
                  </button>
                </div>
              )}
              {items.length ? (
                <div className="opportunityGroups">
                  {groupedItems.open.length > 0 && (
                    <Section
                      label="Open"
                      meta={`${groupedItems.open.length} ${
                        groupedItems.open.length === 1 ? 'posting' : 'postings'
                      }`}
                    >
                      <div className="cardGrid">
                        {renderCards(groupedItems.open)}
                      </div>
                    </Section>
                  )}
                  {groupedItems.closed.length > 0 && (
                    <details className="closedPostings">
                      <summary>
                        Closed opportunities ({groupedItems.closed.length})
                      </summary>
                      <Section
                        label="Closed"
                        meta={`${groupedItems.closed.length} ${
                          groupedItems.closed.length === 1
                            ? 'posting'
                            : 'postings'
                        }`}
                      >
                        <div className="cardGrid">
                          {renderCards(groupedItems.closed, true)}
                        </div>
                      </Section>
                    </details>
                  )}
                </div>
              ) : (
                <Empty
                  icon={Search}
                  title="No opportunities match"
                  body="Try clearing a filter or changing the search."
                />
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}
