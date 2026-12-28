import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  TbFileCertificate as PolicyIcon,
  TbMinus as Minus,
  TbPlus as Plus,
  TbSearch as Search,
} from 'react-icons/tb'
import { A, Async, Empty, PageHeader } from '../components/ui.jsx'
import {
  languageName,
  policyDateLine,
  policyFlag,
  policyHref,
  policyTitle,
  readPolicyLanguage,
  savePolicyLanguage,
  searchPolicies,
  usePolicyLibrary,
} from '../lib/policies.js'
import { replace } from '../lib/router.js'

const PHONE = '(max-width: 759px)'

function subscribePhone(callback) {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function languageNote(policy, language) {
  if (policy.languages.length < 2) return 'English only'
  return language !== 'EN' && policyHref(policy, language)
    ? languageName(language)
    : `${policy.languages.length} languages`
}

function PolicyRow({ policy, language }) {
  const flag = policyFlag(policy)
  return (
    <li className="policyRow">
      <div className="policyRowMain">
        <div className="policyRowTitle">
          <A className="inlineLink" href={`/policies/${policy.id}`}>
            {policyTitle(policy)}
          </A>
          {flag && <span className="chip chip-warn">{flag}</span>}
        </div>
        <p>{policy.summary}</p>
      </div>
      <span className="policyRowMeta">{policyDateLine(policy)}</span>
      <span className="policyRowMeta">{languageNote(policy, language)}</span>
    </li>
  )
}

function PolicyGroup({ group, language, collapsible, open, onToggle }) {
  const listId = `policies-${group.id}-list`
  return (
    <section
      className="policyGroup"
      id={`policies-${group.id}`}
      aria-labelledby={`policies-${group.id}-title`}
    >
      <h2 id={`policies-${group.id}-title`}>
        {collapsible ? (
          <button
            type="button"
            className="policyGroupToggle"
            aria-expanded={open}
            aria-controls={listId}
            onClick={onToggle}
          >
            <span>{group.label}</span>
            <span className="policyGroupCount">
              {group.items.length}
              {open ? (
                <Minus size={18} aria-hidden />
              ) : (
                <Plus size={18} aria-hidden />
              )}
            </span>
          </button>
        ) : (
          group.label
        )}
      </h2>
      <ul id={listId} className="policyRows" hidden={!open}>
        {group.items.map((policy) => (
          <PolicyRow key={policy.id} policy={policy} language={language} />
        ))}
      </ul>
    </section>
  )
}

export function Policies() {
  const library = usePolicyLibrary()
  return (
    <div className="policiesPage">
      <PageHeader
        icon={PolicyIcon}
        title="Policies and guidelines"
        description="The rules YOUNGO works by, and what each one is for."
      />
      <Async query={library}>{(data) => <Register library={data} />}</Async>
    </div>
  )
}

function Register({ library }) {
  const [query, setQuery] = useState(
    () => new URLSearchParams(window.location.search).get('q') || '',
  )
  const [language, setLanguage] = useState(readPolicyLanguage)
  const [openGroups, setOpenGroups] = useState(() => new Set(['conduct']))
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
  const searching = Boolean(query.trim())
  const matches = searchPolicies(library.items, query)
  const groups = library.categories
    .map((category) => ({
      ...category,
      items: matches.filter((policy) => policy.category === category.id),
    }))
    .filter((group) => group.items.length)
  const agreed = library.registrationIds
    .map((id) => library.items.find((policy) => policy.id === id))
    .filter(Boolean)

  // The search lives in the address, so Back and shared links restore it.
  useEffect(() => {
    const search = searching
      ? `?${new URLSearchParams({ q: query.trim() })}`
      : ''
    if (search !== window.location.search)
      replace(`/policies${search}`, { scroll: false })
  }, [query, searching])

  const toggle = (id) =>
    setOpenGroups((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <>
      <div className="policyControls">
        <label className="searchInputWrap">
          <Search size={18} aria-hidden />
          <span className="srOnly">Search policies</span>
          <input
            className="input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search policies"
          />
        </label>
        <label className="policyLanguage">
          <span>Read in</span>
          <select
            className="input"
            value={language}
            onChange={(event) => {
              setLanguage(event.target.value)
              savePolicyLanguage(event.target.value)
            }}
          >
            {library.languages.map(({ code }) => (
              <option key={code} value={code} lang={code.toLowerCase()}>
                {languageName(code)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!searching && (
        <section
          className="policyAgreed"
          aria-labelledby="policies-agreed-title"
        >
          <h2 id="policies-agreed-title">
            Members agree to these when they register
          </h2>
          <ul>
            {agreed.map((policy) => (
              <li key={policy.id}>
                <A className="inlineLink" href={`/policies/${policy.id}`}>
                  {policyTitle(policy)}
                </A>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="policyIndex">
        <p role="status">
          {searching
            ? `${matches.length} of ${library.items.length} documents`
            : `${library.items.length} documents`}
        </p>
        {!phone && !searching && (
          <nav aria-label="Policy categories">
            {groups.map((group) => (
              <a
                key={group.id}
                className="inlineLink"
                href={`#policies-${group.id}`}
              >
                {group.label}
              </a>
            ))}
          </nav>
        )}
      </div>
      {groups.length ? (
        groups.map((group) => (
          <PolicyGroup
            key={group.id}
            group={group}
            language={language}
            collapsible={phone && !searching}
            open={!phone || searching || openGroups.has(group.id)}
            onToggle={() => toggle(group.id)}
          />
        ))
      ) : (
        <Empty
          icon={Search}
          title="No matching policies"
          body="Try another word, or clear the search."
          cta={
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setQuery('')}
            >
              Clear search
            </button>
          }
        />
      )}
      <p className="policySourceNote">
        The full documents are in the{' '}
        <a
          className="inlineLink"
          href={library.folder.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          YOUNGO policies folder on Google Drive
        </a>
        .
      </p>
    </>
  )
}
