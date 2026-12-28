import { TbMapPin as CoysIcon } from 'react-icons/tb'
import { useState } from 'react'
import { useApi } from '../lib/api.js'
import {
  Async,
  Empty,
  FilterPill,
  PageHeader,
  SortButton,
} from '../components/ui.jsx'
import { coyDisplayStatus } from '../../shared/coyStatus.js'
import { CoyCard } from '../components/cards.jsx'
import { regionFilterPrefix, regionLabel } from '../lib/regions.js'
import {
  TbSortAscendingLetters as ArrowDownAZ,
  TbGlobe as Globe2,
  TbStack3 as Layers3,
  TbMap as Map,
  TbMapPin as MapPin,
  TbSearch as Search,
} from 'react-icons/tb'
import {
  activeFilterCount,
  matchesFilters,
  toggleFilter,
} from '../lib/filterState.js'

const TYPES = [
  { key: 'all', label: 'All', icon: Layers3 },
  { key: 'lcoy', label: 'LCOY', icon: MapPin },
  { key: 'rcoy', label: 'RCOY', icon: Map },
  { key: 'coy', label: 'COY', icon: Globe2 },
]
const REGIONS = [
  { key: 'all', label: 'All regions' },
  { key: 'africa', label: regionLabel('africa') },
  { key: 'apac', label: regionLabel('apac') },
  { key: 'eca', label: regionLabel('eca') },
  { key: 'lac', label: regionLabel('lac') },
  { key: 'mena', label: regionLabel('mena') },
  { key: 'noram', label: regionLabel('noram') },
  { key: 'weog', label: regionLabel('weog') },
]

export function Coys() {
  const [typeFilters, updateTypeFilters] = useState({})
  const [regionFilters, updateRegionFilters] = useState({})
  const [typesOpen, setTypesOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('title')
  const [status, setStatus] = useState('all')
  const [limit, setLimit] = useState(12)
  const setTypeFilters = (next) => {
    updateTypeFilters(next)
    setLimit(12)
  }
  const setRegionFilters = (next) => {
    updateRegionFilters(next)
    setLimit(12)
  }
  const count = activeFilterCount(regionFilters)
  const filtered =
    count || activeFilterCount(typeFilters) || search.trim() || status !== 'all'
  const reset = () => {
    setTypeFilters({})
    setRegionFilters({})
    setSearch('')
    setStatus('all')
    setLimit(12)
  }
  const query = useApi('/coys?type=all&region=all')

  return (
    <div className="explorePage coyPage">
      <PageHeader
        icon={CoysIcon}
        title="COY tracker"
        description="Explore Conferences of Youth by location, type and participation status."
      />
      <Async
        query={query}
        empty={(d) =>
          d.items.length === 0 ? (
            <Empty
              icon={MapPin}
              title="No conferences published yet"
              body="Conference listings will appear here when published."
            />
          ) : null
        }
      >
        {(data) => {
          const needle = search.trim().toLocaleLowerCase()
          const items = data.items
            .filter(
              (coy) =>
                (status === 'all' || coyDisplayStatus(coy) === status) &&
                matchesFilters(coy.type, typeFilters) &&
                matchesFilters(coy.region, regionFilters) &&
                (!needle ||
                  [coy.title, coy.city, coy.country, coy.organizerName]
                    .join(' ')
                    .toLocaleLowerCase()
                    .includes(needle)),
            )
            .sort((a, b) => {
              if (sort === 'region') {
                const regionOrder = REGIONS.findIndex(
                  (region) => region.key === a.region,
                )
                const otherRegionOrder = REGIONS.findIndex(
                  (region) => region.key === b.region,
                )
                return (
                  regionOrder - otherRegionOrder ||
                  a.title.localeCompare(b.title)
                )
              }
              return a.title.localeCompare(b.title)
            })
          return (
            <>
              <div className="catalogTools">
                <div className="catalogSearchRow">
                  <label className="searchInputWrap">
                    <span className="srOnly">Search conferences</span>
                    <Search size={18} strokeWidth={1.75} aria-hidden />
                    <input
                      className="input"
                      type="search"
                      placeholder="Search conferences or locations"
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setLimit(12)
                      }}
                    />
                  </label>
                  <div className="sortControl" aria-label="Sort conferences">
                    <SortButton
                      active={sort === 'title'}
                      icon={ArrowDownAZ}
                      onClick={() => setSort('title')}
                    >
                      Title A–Z
                    </SortButton>
                    <SortButton
                      active={sort === 'region'}
                      icon={Map}
                      onClick={() => setSort('region')}
                    >
                      Region
                    </SortButton>
                  </div>
                  <select
                    className="input coyStatus"
                    aria-label="Conference status"
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value)
                      setLimit(12)
                    }}
                  >
                    <option value="all">All statuses</option>
                    {[
                      ...new Set(
                        data.items
                          .map((coy) => coyDisplayStatus(coy))
                          .filter(Boolean),
                      ),
                    ]
                      .sort()
                      .map((value) => (
                        <option key={value} value={value}>
                          {value.charAt(0).toUpperCase() +
                            value.slice(1).replaceAll('_', ' ')}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="exploreFilters">
                  <button
                    className="btn btn-secondary typeToggle"
                    aria-controls="listing-types"
                    aria-expanded={typesOpen}
                    onClick={() => setTypesOpen(!typesOpen)}
                  >
                    Type ({activeFilterCount(typeFilters) || 'All'})
                  </button>
                  <fieldset id="listing-types" className="filterLevel">
                    <legend className="srOnly">Conference type</legend>
                    <div className="pillRow">
                      {TYPES.map((item) => (
                        <FilterPill
                          key={item.key}
                          active={
                            item.key === 'all' &&
                            activeFilterCount(typeFilters) === 0
                          }
                          state={
                            item.key === 'all'
                              ? undefined
                              : typeFilters[item.key] || 'neutral'
                          }
                          icon={item.icon}
                          onClick={() => {
                            if (item.key === 'all') setTypeFilters({})
                            else {
                              setTypeFilters((current) =>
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
                    <summary>Regions{count > 0 && ' (' + count + ')'}</summary>
                    <fieldset className="filterLevel">
                      <legend className="srOnly">Region</legend>
                      <div className="pillRow">
                        {REGIONS.map((item) => (
                          <FilterPill
                            key={item.key}
                            active={
                              item.key === 'all' &&
                              activeFilterCount(regionFilters) === 0
                            }
                            state={
                              item.key === 'all'
                                ? undefined
                                : regionFilters[item.key] || 'neutral'
                            }
                            icon={item.key === 'all' ? Map : undefined}
                            prefix={
                              item.key === 'all'
                                ? undefined
                                : regionFilterPrefix(item.key, item.label)
                            }
                            onClick={() => {
                              if (item.key === 'all') setRegionFilters({})
                              else {
                                setRegionFilters((current) =>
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
                  </details>
                </div>
              </div>
              <div className="exploreCount">
                <span role="status">
                  {items.length}{' '}
                  {items.length === 1 ? 'conference' : 'conferences'}
                </span>
                {Boolean(filtered) && (
                  <button className="btn btn-secondary" onClick={reset}>
                    Clear filters
                  </button>
                )}
              </div>
              {items.length ? (
                <>
                  <div className="cardGrid">
                    {items.slice(0, limit).map((c) => (
                      <CoyCard
                        key={c.slug}
                        coy={c}
                        typeFilterState={typeFilters[c.type] || 'neutral'}
                        regionFilterState={regionFilters[c.region] || 'neutral'}
                        onTypeFilter={() =>
                          setTypeFilters((current) =>
                            toggleFilter(current, c.type),
                          )
                        }
                        onRegionFilter={() =>
                          setRegionFilters((current) =>
                            toggleFilter(current, c.region),
                          )
                        }
                      />
                    ))}
                  </div>
                  {limit < items.length && (
                    <button
                      className="btn btn-secondary exploreMore"
                      onClick={() => setLimit((n) => n + 12)}
                    >
                      Show more conferences ({items.length - limit} remaining)
                    </button>
                  )}
                </>
              ) : (
                <Empty
                  icon={Search}
                  title="No conferences match"
                  body="Try a different type, region, or search term."
                />
              )}
            </>
          )
        }}
      </Async>
    </div>
  )
}
