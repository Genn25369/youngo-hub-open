import { SplitInspector } from '../components/SplitInspector.tsx'
import { TbUsers as UsersIcon } from 'react-icons/tb'
import { PageSectionNav } from '../components/PageSectionNav.jsx'
import { useState } from 'react'
import { useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { A, Async, Button, Empty, PageHeader } from '../components/ui.jsx'
import {
  ContactCard,
  OrganisationCard,
  PersonCard,
  WorkingGroupContactCard,
} from '../components/cards.jsx'
import { DIRECTORY_LAYERS } from '../content/directory.js'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'
import {
  TbAt as AtSign,
  TbSearch as Search,
  TbUsers as Users,
} from 'react-icons/tb'

function PeopleDirectory() {
  const { account } = useAccount()
  const [selection, setSelection] = useState(null)
  const [draftSearch, setDraftSearch] = useState('')
  const [search, setSearch] = useState('')
  const [workingGroup, setWorkingGroup] = useState('')
  const [tag, setTag] = useState('')
  const [kind, setKind] = useState('')
  const params = new URLSearchParams({ pageSize: '24' })
  if (search) params.set('search', search)
  if (workingGroup) params.set('workingGroup', workingGroup)
  if (tag) params.set('tag', tag)
  if (kind) params.set('kind', kind)
  const path = `/member/people?${params.toString()}`
  const query = useApi(path, [account?.id, search, workingGroup, tag, kind])
  const selectedPerson =
    !query.loading &&
    !query.error &&
    selection?.source === query.data &&
    selection?.path === path &&
    selection?.accountId === account?.id
      ? query.data?.items.find((person) => person.id === selection.id)
      : null
  const refresh = () => {
    setSelection(null)
    query.retry()
  }

  return (
    <section aria-label="Member profiles">
      <div className="directoryTools">
        <form
          className="peopleDirectoryTools"
          onSubmit={(event) => {
            event.preventDefault()
            setSearch(draftSearch.trim())
          }}
        >
          <label className="searchInputWrap">
            <span className="srOnly">
              Search people, organisations, skills, or topics
            </span>
            <Search size={18} aria-hidden />
            <input
              className="input"
              type="search"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
              placeholder="Search people, organisations, or topics"
            />
          </label>
          <label className="field peopleGroupFilter">
            <span className="srOnly">Filter by working group</span>
            <select
              className="input"
              aria-label="Filter by working group"
              value={workingGroup}
              onChange={(event) => setWorkingGroup(event.target.value)}
            >
              <option value="">All working groups</option>
              {WORKING_GROUPS.map((group) => (
                <option key={group.slug} value={group.slug}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-secondary">
            Search
          </button>
          {(search || workingGroup || tag || kind) && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setDraftSearch('')
                setSearch('')
                setWorkingGroup('')
                setTag('')
                setKind('')
              }}
            >
              Clear
            </button>
          )}
        </form>
        <div className="directoryBar">
          <div className="directoryKinds" role="group" aria-label="Show">
            {[
              ['', 'Everyone'],
              ['people', 'People'],
              ['organisations', 'Organisations'],
            ].map(([value, label]) => (
              <button
                key={label}
                type="button"
                className="agendaFilter"
                aria-pressed={kind === value}
                onClick={() => setKind(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {query.data && !query.error && (
            <Button disabled={query.loading} onClick={refresh}>
              Refresh members
            </Button>
          )}
        </div>
      </div>
      {query.data && !query.error && !query.loading && (
        <p className="directoryCount" role="status">
          {query.data.items.length === query.data.total ||
          query.data.total == null
            ? query.data.items.length
            : query.data.items.length + ' of ' + query.data.total}{' '}
          {query.data.total === 1 ? 'profile' : 'profiles'}
        </p>
      )}
      {query.loading && <p role="status">Loading member profiles…</p>}
      {tag && (
        <p className="filterContext" role="status">
          Filtering by tag: <strong>{tag}</strong>
        </p>
      )}
      <div
        className={`splitWorkspace${selectedPerson ? ' has-inspector' : ''}`}
      >
        <div className="splitWorkspaceList">
          <Async
            query={{ ...query, retry: refresh }}
            skeletons={3}
            empty={(data) =>
              data.items.length === 0 ? (
                <Empty
                  icon={Users}
                  title="No visible profiles match"
                  body={
                    search || workingGroup || kind || tag
                      ? 'Clear the filters or try a different search.'
                      : 'Members choose whether to share a profile with the directory.'
                  }
                  cta={
                    <A
                      className="btn btn-secondary"
                      href="/profile#directory-visibility"
                    >
                      Manage profile visibility
                    </A>
                  }
                />
              ) : null
            }
          >
            {(data) => (
              <div className="peopleGrid">
                {data.items.map((person) => {
                  const open = () =>
                    setSelection({
                      id: person.id,
                      source: data,
                      path,
                      accountId: account?.id,
                    })
                  return person.kind === 'organisation' ? (
                    <OrganisationCard
                      key={person.id}
                      org={person}
                      onTagClick={(value) => setTag(value)}
                      onOpen={open}
                    />
                  ) : (
                    <PersonCard
                      key={person.id}
                      person={person}
                      onTagClick={(value) => setTag(value)}
                      onOpen={open}
                    />
                  )
                })}
              </div>
            )}
          </Async>
        </div>
        {selectedPerson && (
          <SplitInspector
            title={
              selectedPerson.kind === 'organisation'
                ? 'Organisation'
                : 'Member profile'
            }
            backLabel="Back to directory"
            onClose={() => setSelection(null)}
            actions={
              <Button sm onClick={refresh}>
                Refresh profile
              </Button>
            }
          >
            {selectedPerson.kind === 'organisation' ? (
              <OrganisationCard org={selectedPerson} expanded />
            ) : (
              <PersonCard person={selectedPerson} expanded />
            )}
          </SplitInspector>
        )}
      </div>
    </section>
  )
}

export function Directory() {
  const { account } = useAccount()
  const query = useApi('/directory', [account?.id])
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('')
  const needle = search.trim().toLocaleLowerCase()
  return (
    <div className="contactsPage">
      <PageHeader
        icon={UsersIcon}
        title="Directory"
        description="Find a contact by name, team or responsibility."
        action={
          query.data && !query.error ? (
            <Button disabled={query.loading} onClick={query.retry}>
              Refresh contacts
            </Button>
          ) : null
        }
      >
        <PageSectionNav section="people" />
      </PageHeader>
      <div className="directoryTools">
        <label className="searchInputWrap">
          <Search size={18} aria-hidden />
          <span className="srOnly">Search contacts</span>
          <input
            type="search"
            className="input"
            placeholder="Search contacts or teams"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="directoryKinds" role="group" aria-label="Contact scope">
          <button
            className="agendaFilter"
            aria-pressed={!scope}
            onClick={() => setScope('')}
          >
            All contacts
          </button>
          {DIRECTORY_LAYERS.map((layer) => (
            <button
              key={layer.id}
              className="agendaFilter"
              aria-pressed={scope === layer.id}
              onClick={() => setScope(layer.id)}
            >
              {layer.title}
            </button>
          ))}
          {(scope || search) && (
            <button
              className="btn btn-ghost"
              onClick={() => {
                setScope('')
                setSearch('')
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>
      {query.loading && <p role="status">Loading directory contacts…</p>}
      <Async
        query={query}
        empty={(d) =>
          d.items.length === 0 ? (
            <Empty icon={AtSign} title="Directory is empty" />
          ) : null
        }
      >
        {(data) => {
          const groups = new Map()
          for (const contact of data.items) {
            if (!groups.has(contact.group)) groups.set(contact.group, [])
            groups.get(contact.group).push(contact)
          }
          const layers = DIRECTORY_LAYERS.filter(
            (layer) => !scope || layer.id === scope,
          )
            .map((layer) => ({
              ...layer,
              contacts: layer.groups
                .flatMap((group) => groups.get(group) || [])
                .filter(
                  (contact) =>
                    !needle ||
                    [
                      layer.title,
                      layer.eyebrow,
                      contact.personName,
                      contact.roleTitle,
                      contact.description,
                      contact.publicEmail,
                      contact.wg?.name,
                      typeof contact.wg === 'string'
                        ? contact.wg
                        : contact.wg?.slug,
                    ]
                      .join(' ')
                      .toLocaleLowerCase()
                      .includes(needle),
                ),
            }))
            .filter((layer) => layer.contacts.length > 0)

          return (
            <>
              {!layers.length && (
                <Empty
                  icon={AtSign}
                  title="No matching contacts"
                  body="Try another name or team, or clear the filters."
                />
              )}
              <ol
                className="contactSections"
                aria-label="YOUNGO contact structure"
              >
                {layers.map((layer) => (
                  <li
                    key={layer.id}
                    className={`contactSection contactSection-${layer.level}`}
                  >
                    <section aria-labelledby={`directory-${layer.id}`}>
                      <h2 id={`directory-${layer.id}`}>{layer.title}</h2>

                      <div className="directoryContacts">
                        {layer.contacts.map((contact) =>
                          layer.id === 'working-groups' && contact.wg ? (
                            <WorkingGroupContactCard
                              key={`${contact.group}-${contact.roleTitle}`}
                              contact={contact}
                            />
                          ) : (
                            <ContactCard
                              key={`${contact.group}-${contact.publicEmail || contact.roleTitle}`}
                              contact={contact}
                            />
                          ),
                        )}
                      </div>
                    </section>
                  </li>
                ))}
              </ol>
            </>
          )
        }}
      </Async>
    </div>
  )
}

export function Members() {
  return (
    <div className="membersPage">
      <PageHeader
        icon={UsersIcon}
        title="Members"
        description="Search shared member profiles and verified organisations."
      >
        <PageSectionNav section="people" />
      </PageHeader>
      <PeopleDirectory />
    </div>
  )
}
