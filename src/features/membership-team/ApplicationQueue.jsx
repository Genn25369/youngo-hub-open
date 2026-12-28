import {
  TbClipboardCheck as ClipboardCheck,
  TbClock as Clock3,
  TbStack3 as Layers3,
  TbSearch as Search,
  TbShieldCheck as ShieldCheck,
  TbUserCheck as UserCheck,
  TbUserX as UserX,
  TbScale as Scale,
} from 'react-icons/tb'
import { TEAM_LABELS } from '../../../shared/responsibilities.js'
import { SearchableSelect } from '../../components/FormControls.jsx'
import { MemberAvatar } from '../../components/MemberAvatar.jsx'
import {
  Button,
  Empty,
  ErrorCard,
  FilterPill,
  Section,
} from '../../components/ui.jsx'
import { ApplicationResponses, SocialLinks } from './ApplicationResponses.jsx'
import { AppealPanel } from './AppealPanel.jsx'
import { UnfcccListCheck } from './UnfcccListCheck.jsx'
import { ENTITY_LABELS, STATUS_LABELS, readable } from './labels.js'

const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({
  value,
  label,
}))

const EMPTY_VIEW = {
  inactive: {
    title: 'No accounts without active membership',
    body: 'Every account in the queue is already an active member.',
  },
  appeals: {
    title: 'No open appeals',
    body: 'Appeals from rejected applicants appear here for review.',
  },
  rejected: { title: 'No rejected applications' },
  verified: { title: 'No active members yet' },
  all: { title: 'No applications yet' },
}

// Views for browsing existing members. Everywhere else the registration
// answers stay open, because reviewers need them to decide.
const ANSWERS_COLLAPSED_IN = new Set(['all', 'verified'])

function ApplicationCard({
  item,
  busy,
  answersOpen,
  onStatus,
  onAppealReview,
}) {
  const nameId = `member-${item.id}-name`
  return (
    <article
      className="card cardTight membershipQueueCard"
      aria-labelledby={nameId}
    >
      <div className="queueRow">
        <div className="queueIdentity membershipQueueIdentity">
          <MemberAvatar
            person={{
              name: item.name,
              displayName: item.profile?.displayName,
              photoUrl: item.profile?.photoUrl,
            }}
            size="sm"
          />
          <div>
            <strong id={nameId}>{item.name}</strong>
            <p className="meta">
              {item.email} · {item.country || 'Country not set'}
              {item.organizationName ? ` · ${item.organizationName}` : ''}
            </p>
            <SocialLinks links={item.application?.links} />
            <div className="rowGap" style={{ marginTop: 6 }}>
              <span
                className={`taskState ${item.membershipStatus === 'active' ? 'taskState-complete' : 'taskState-review'}`}
              >
                {STATUS_LABELS[item.membershipStatus] || item.membershipStatus}
              </span>
              <span className="chip chip-neutral">
                {ENTITY_LABELS[item.entityType] || item.entityType}
              </span>
              <span className="chip chip-neutral">
                Hub access: {readable(item.hubAccessStatus)}
              </span>
              {item.teamRoles?.map((role) => (
                <span key={role} className="chip chip-neutral">
                  {TEAM_LABELS[role] || role.replaceAll('_', ' ')}
                </span>
              ))}
              <span className="chip chip-neutral">
                Directory: {item.profile?.directoryVisibility || 'private'}
              </span>
              {item.profile?.hasPhoto && (
                <span className="chip chip-neutral">Has photo</span>
              )}
            </div>
            <UnfcccListCheck check={item.unfcccCheck} />
          </div>
        </div>
        <div className="membershipQueueActions">
          <SearchableSelect
            label={`Membership status for ${item.name}`}
            hideLabel
            options={STATUS_OPTIONS}
            value={item.membershipStatus}
            onChange={(status) => onStatus(item.id, status)}
            disabled={busy}
            className="queueSelect"
            searchPlaceholder="Search statuses…"
          />
          {item.membershipStatus !== 'active' && (
            <Button
              sm
              variant="primary"
              disabled={busy}
              aria-describedby={nameId}
              onClick={() => onStatus(item.id, 'active')}
            >
              <ShieldCheck size={16} aria-hidden />
              {busy ? 'Saving…' : 'Activate'}
            </Button>
          )}
        </div>
      </div>
      <ApplicationResponses item={item} defaultOpen={answersOpen} />
      <AppealPanel
        item={item}
        nameId={nameId}
        busy={busy}
        onReview={onAppealReview}
      />
    </article>
  )
}

export function ApplicationQueue({
  items,
  counts,
  total,
  page,
  pages,
  onPage,
  filter,
  onFilter,
  search,
  onSearch,
  busyId,
  error,
  onStatus,
  onAppealReview,
}) {
  const query = search.trim()
  const count = (key) => counts[key] ?? 0
  const filters = [
    {
      key: 'inactive',
      label: `Not active (${count('inactive')})`,
      icon: Clock3,
    },
    { key: 'appeals', label: `Appeals (${count('appeals')})`, icon: Scale },
    {
      key: 'rejected',
      label: `Rejected (${count('rejected')})`,
      icon: UserX,
    },
    {
      key: 'verified',
      label: `Active (${count('verified')})`,
      icon: UserCheck,
    },
    { key: 'all', label: `All (${count('all')})`, icon: Layers3 },
  ]
  const empty = query
    ? {
        title: 'No matches in this view',
        body: `Nothing in this view matches “${search.trim()}”. Try a different name, email, or country, or switch to All.`,
      }
    : EMPTY_VIEW[filter] || EMPTY_VIEW.all
  return (
    <Section label="Application queue">
      {error && <ErrorCard message={error} />}
      <div className="queueToolbar">
        <div className="pillRow" role="group" aria-label="Filter applications">
          {filters.map((entry) => (
            <FilterPill
              key={entry.key}
              active={filter === entry.key}
              icon={entry.icon}
              onClick={() => onFilter(entry.key)}
            >
              {entry.label}
            </FilterPill>
          ))}
        </div>
        <label className="queueSearch">
          <Search size={16} aria-hidden />
          <span className="srOnly">Search members</span>
          <input
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search name, email…"
            autoComplete="off"
          />
        </label>
      </div>
      <p className="metaMuted" role="status">
        Showing {items.length} of {total} {total === 1 ? 'account' : 'accounts'}
      </p>
      {!items.length ? (
        <Empty
          icon={ClipboardCheck}
          title={empty.title}
          body={empty.body}
          cta={
            query ? (
              <Button sm onClick={() => onSearch('')}>
                Clear search
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="stackSm">
          {items.map((item) => (
            <ApplicationCard
              key={item.id}
              item={item}
              busy={busyId === item.id}
              answersOpen={!ANSWERS_COLLAPSED_IN.has(filter)}
              onStatus={onStatus}
              onAppealReview={onAppealReview}
            />
          ))}
        </div>
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label="Application pages">
          <Button
            sm
            variant="ghost"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </Button>
          <span className="meta">
            Page {page} of {pages}
          </span>
          <Button
            sm
            variant="ghost"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </Section>
  )
}
