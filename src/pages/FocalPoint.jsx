import { useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  A,
  Async,
  Button,
  Empty,
  PageHeader,
  Section,
} from '../components/ui.jsx'
import { ContactCard } from '../components/cards.jsx'
import { formatDate } from '../features/platform/api.ts'
import {
  TbWorld as FocalIcon,
  TbCalendar as Calendar,
  TbFileText as FileText,
  TbGavel as Gavel,
  TbArrowUpRight as Arrow,
  TbUsers as Users,
  TbKey as Key,
  TbMail as Mail,
} from 'react-icons/tb'

export function FocalPoint() {
  const { account } = useAccount()
  const query = useApi('/member/focal/overview', [account?.id])
  return (
    <div>
      <PageHeader
        icon={FocalIcon}
        title="Global Focal Point"
        description="Follow constituency work, connect with mandate holders and coordinate UNFCCC communications."
      />
      {query.data && !query.error && (
        <Button disabled={query.loading} onClick={query.retry}>
          Refresh overview
        </Button>
      )}
      {query.loading && <p role="status">Loading focal point overview…</p>}
      <Async query={query} skeletons={5}>
        {(data) => (
          <>
            <div className="metricGrid">
              {[
                [Calendar, data.events.length, 'upcoming calls', '/calendar'],
                [
                  FileText,
                  data.submissions.length,
                  'open submissions',
                  '/submissions',
                ],
                [
                  Gavel,
                  data.decisions.length,
                  'active decisions in your bodies',
                  '/council',
                ],
              ].map(([Icon, count, label, href]) => (
                <A key={href} href={href} className="metricCard">
                  <Icon size={20} aria-hidden />
                  <strong>{count}</strong>
                  <span>{label}</span>
                </A>
              ))}
            </div>
            <div className="focalLinks">
              <A href="/mail" className="card cardTight roleHubCard">
                <span className="iconTile" aria-hidden>
                  <Mail size={20} strokeWidth={1.75} />
                </span>
                <span className="roleHubCopy">
                  <strong>Mail drafts</strong>
                  <span className="meta">
                    Write to one working group or to the whole constituency.
                  </span>
                </span>
                <Arrow size={17} aria-hidden />
              </A>
              <A href="/account/agent" className="card cardTight roleHubCard">
                <span className="iconTile" aria-hidden>
                  <Key size={20} strokeWidth={1.75} />
                </span>
                <span className="roleHubCopy">
                  <strong>Connect an agent</strong>
                  <span className="meta">
                    Mint a personal key so your AI agent can act as this
                    mandate.
                  </span>
                </span>
                <Arrow size={17} aria-hidden />
              </A>
            </div>
            <nav className="focalNav" aria-label="Dashboard sections">
              {['Calls and decisions', 'Submissions', 'Contacts', 'Groups'].map(
                (label, i) => (
                  <button
                    key={label}
                    className="btn"
                    onClick={() =>
                      document
                        .getElementById('focal-' + i)
                        ?.scrollIntoView({ block: 'start' })
                    }
                  >
                    {label}
                  </button>
                ),
              )}
            </nav>
            <div id="focal-0" className="workspaceColumns">
              <Section
                label="Upcoming calls"
                action={
                  <A href="/calendar" className="inlineLink">
                    Calendar <Arrow size={16} aria-hidden />
                  </A>
                }
              >
                <div className="stackSm">
                  {data.events.slice(0, 4).map((event) => (
                    <A
                      key={event.slug}
                      href={`/calendar/${event.slug}`}
                      className="card recordRow"
                    >
                      <Calendar size={20} aria-hidden />
                      <div>
                        <strong>{event.title}</strong>
                        <p className="meta">{formatDate(event.startsAt)}</p>
                        <p className="meta">
                          {event.wg?.name || 'Constituency'}
                        </p>
                      </div>
                      <Arrow size={17} aria-hidden />
                    </A>
                  ))}
                  {!data.events.length && (
                    <Empty icon={Calendar} title="No upcoming calls" />
                  )}
                </div>
              </Section>
              <Section
                label="Active decisions"
                action={
                  <A href="/council" className="inlineLink">
                    All decisions <Arrow size={16} aria-hidden />
                  </A>
                }
              >
                <div className="stackSm">
                  {data.decisions.slice(0, 4).map((item) => (
                    <A
                      key={item.id}
                      href={`/council/${item.id}`}
                      className="card recordRow"
                    >
                      <Gavel size={20} aria-hidden />
                      <div>
                        <strong>{item.title}</strong>
                        <p className="meta">{item.bodyName}</p>
                        <span className="chip chip-neutral">
                          {item.stage
                            .replaceAll('_', ' ')
                            .replace(/^./, (c) => c.toUpperCase())}
                        </span>
                      </div>
                      <Arrow size={17} aria-hidden />
                    </A>
                  ))}
                  {!data.decisions.length && (
                    <Empty
                      icon={Gavel}
                      title="No active decisions in your bodies"
                    />
                  )}
                </div>
              </Section>
            </div>
            <div id="focal-1">
              <Section
                label="Open submissions"
                action={
                  <A href="/submissions" className="inlineLink">
                    All submissions <Arrow size={16} aria-hidden />
                  </A>
                }
              >
                <div className="cardGrid">
                  {data.submissions.slice(0, 3).map((item) => (
                    <A
                      key={item.slug}
                      href={`/submissions/${item.slug}`}
                      className="card entityCard"
                    >
                      <FileText size={22} aria-hidden />
                      <h3>{item.title}</h3>
                      <p className="meta">
                        {item.wg?.name || 'Cross-constituency'}
                      </p>
                      <span className="chip chip-neutral">Open</span>
                    </A>
                  ))}
                </div>
                {!data.submissions.length && (
                  <Empty icon={FileText} title="No open submissions" />
                )}
              </Section>
            </div>
            <div id="focal-2">
              <Section
                label="Mandate-holder contacts"
                action={
                  <A href="/directory" className="inlineLink">
                    Full directory <Arrow size={16} aria-hidden />
                  </A>
                }
              >
                <div className="cardGrid">
                  {data.mandateContacts.slice(0, 3).map((contact, i) => (
                    <ContactCard key={i} contact={contact} />
                  ))}
                </div>
                {!data.mandateContacts.length && (
                  <Empty icon={Users} title="No mandate contacts yet" />
                )}
              </Section>
            </div>
            <div id="focal-3">
              <Section
                label="Working groups"
                action={
                  <A href="/groups" className="inlineLink">
                    All groups <Arrow size={16} aria-hidden />
                  </A>
                }
              >
                <div className="cardGrid">
                  {data.groups.map((group) => (
                    <A
                      key={group.slug}
                      href={`/groups/${group.slug}`}
                      className="card entityCard"
                    >
                      <Users size={22} aria-hidden />
                      <h3>{group.name}</h3>
                      <p className="meta">{group.focusLine}</p>
                      <span className="inlineLink">
                        View group <Arrow size={16} aria-hidden />
                      </span>
                    </A>
                  ))}
                </div>
              </Section>
            </div>
          </>
        )}
      </Async>
    </div>
  )
}
