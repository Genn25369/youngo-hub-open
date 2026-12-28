import { useState } from 'react'
import { apiPost, useApi } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { Async, Button, ErrorCard } from './ui.jsx'
import { SearchableSelect } from './FormControls.jsx'
import { TbBuilding as Building2 } from 'react-icons/tb'

const STATUS_COPY = {
  requested: {
    chip: 'chip-warn',
    label: 'Awaiting decision',
    note: 'Waiting for the organisation to confirm.',
  },
  active: {
    chip: 'chip-accent',
    label: 'Confirmed',
    note: 'The organisation confirmed this affiliation.',
  },
  declined: {
    chip: 'chip-neutral',
    label: 'Not confirmed',
    note: 'The organisation did not confirm this affiliation.',
  },
  invited: {
    chip: 'chip-info',
    label: 'Invitation pending',
    note: 'The organisation invited you — open the invitation to accept.',
  },
}

/**
 * Lets a member say which organisation they work with. The organisation
 * confirms, and decides whether the link also opens its portal.
 */
export function OrgAffiliation() {
  const { account } = useAccount()
  const affiliations = useApi('/member/ngo/affiliations', [account?.id])
  const organisations = useApi('/member/ngo/organisations', [account?.id])
  const mine =
    !affiliations.loading && !affiliations.error
      ? affiliations.data?.items
      : null
  const orgs =
    !organisations.loading && !organisations.error
      ? organisations.data?.items || []
      : []
  const [choice, setChoice] = useState('')
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => {
    setChoice('')
    setError(null)
    setDone(null)
    affiliations.retry()
  }
  const loadOrganisations = () => {
    setChoice('')
    setError(null)
    setDone(null)
    organisations.retry()
  }

  const request = async () => {
    if (busy || !mine || !options.some((option) => option.value === choice))
      return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await apiPost('/member/ngo/affiliations', { orgAccountId: choice })
      setDone('Request sent. The organisation will confirm it.')
      setChoice('')
      affiliations.retry()
    } catch (err) {
      setError(err.message)
      if ([401, 403].includes(err.status)) affiliations.retry()
    } finally {
      setBusy(false)
    }
  }

  // Organisations already requested or joined should not be offered again.
  const taken = new Set((mine || []).map((m) => m.orgAccountId))
  const options = orgs
    .filter((o) => !taken.has(o.id))
    .map((o) => ({
      value: o.id,
      label: [
        o.country ? `${o.name} — ${o.country}` : o.name,
        o.reviewed === false && '(not yet reviewed by YOUNGO)',
      ]
        .filter(Boolean)
        .join(' '),
    }))

  return (
    <section
      className="card organisationCard"
      aria-labelledby="organisation-title"
    >
      <div className="organisationTitleRow">
        <span className="iconTile" aria-hidden>
          <Building2 size={20} strokeWidth={1.75} />
        </span>
        <div>
          <p className="pageEyebrow">Membership</p>
          <h2 id="organisation-title">Your organisation</h2>
        </div>
      </div>

      <div className="organisationBody">
        {affiliations.data && !affiliations.error && (
          <Button disabled={affiliations.loading || busy} onClick={load}>
            Refresh affiliations
          </Button>
        )}
        {affiliations.loading && (
          <p role="status">Loading your affiliations…</p>
        )}
        <Async query={{ ...affiliations, retry: load }} skeletons={1}>
          {(data) => (
            <>
              {(data.items || []).map((seat) => {
                const copy = STATUS_COPY[seat.status] || {
                  chip: 'chip-neutral',
                  label: seat.status,
                  note: '',
                }
                return (
                  <div key={seat.id} className="organisationSeat rowBetween">
                    <div>
                      <strong>{seat.organizationName || 'Organisation'}</strong>
                      <p className="meta">{copy.note}</p>
                    </div>
                    <span className={`chip ${copy.chip}`}>
                      <span className="cdot" />
                      {copy.label}
                    </span>
                  </div>
                )
              })}

              {data.items?.length === 0 && (
                <div className="organisationEmpty">
                  <strong>Not linked to an organisation</strong>
                  <p className="meta">
                    If you take part through a youth organisation, ask them to
                    confirm it here.
                  </p>
                </div>
              )}
            </>
          )}
        </Async>

        {organisations.data && !organisations.error && (
          <Button
            disabled={organisations.loading || busy}
            onClick={loadOrganisations}
          >
            Refresh organisations
          </Button>
        )}
        {organisations.loading && (
          <p role="status">Loading organisation choices…</p>
        )}
        {organisations.error && (
          <ErrorCard
            message={organisations.error}
            onRetry={loadOrganisations}
          />
        )}

        {mine && options.length > 0 && (
          <div className="organisationRequest">
            <h3>Ask an organisation to confirm you</h3>
            <p className="meta">
              Choose the organisation you work with. They decide whether to
              confirm, and whether it also gives you access to their portal.
            </p>
            <SearchableSelect
              label="Organisation"
              options={options}
              value={choice}
              onChange={setChoice}
              disabled={busy}
              searchPlaceholder="Search organisations…"
            />
            <div>
              <Button
                variant="primary"
                disabled={
                  busy || !options.some((option) => option.value === choice)
                }
                onClick={request}
              >
                Send request
              </Button>
            </div>
          </div>
        )}
        {mine &&
          organisations.data &&
          !organisations.loading &&
          !organisations.error &&
          options.length === 0 && (
            <p className="meta">
              No other organisations are available to request.
            </p>
          )}
        {done && (
          <p className="meta" style={{ color: 'var(--accent)' }}>
            {done}
          </p>
        )}
        {error && <p className="fieldError">{error}</p>}
      </div>
    </section>
  )
}
