import { SidePanel } from '../components/SidePanel.tsx'
import { TbBuildingCommunity as OrganisationIcon } from 'react-icons/tb'
import { useEffect, useState } from 'react'
import { apiGet, apiPost, apiPatch } from '../lib/api.js'
import { useAccount } from '../lib/accountContext.jsx'
import { usePath } from '../lib/router.js'
import {
  A,
  Button,
  Section,
  Empty,
  ErrorCard,
  PageHeader,
} from '../components/ui.jsx'
import { DatePicker, SearchableSelect } from '../components/FormControls.jsx'
import { NgoOpportunities } from '../components/NgoOpportunities.jsx'
import {
  NGO_REQUEST_KINDS,
  NGO_REQUEST_STATUS_LABELS,
  PRIVATE_REQUEST_KIND,
  ngoRequestKindLabel,
} from '../../shared/ngoRequests.js'
import {
  TbAward as Award,
  TbRosetteDiscountCheck as BadgeCheck,
  TbUserPlus as UserPlus,
} from 'react-icons/tb'

export function NgoPortal() {
  const [panel, setPanel] = useState(null)
  const { account, setAccount } = useAccount()
  const path = usePath()
  const [data, setData] = useState(null)
  // The organisation being shown, for people with seats in more than one.
  const [orgId, setOrgId] = useState('')
  const [error, setError] = useState(null)
  const [form, setForm] = useState({
    kind: 'endorse',
    title: '',
    body: '',
    deadlineAt: '',
  })
  const [invite, setInvite] = useState({
    email: '',
    name: '',
    seatRole: 'representative',
  })
  // Seat role the organisation intends to grant, per pending request.
  const [decisionRole, setDecisionRole] = useState({})
  const [inviteResult, setInviteResult] = useState(null)
  const [acceptMsg, setAcceptMsg] = useState(null)
  const [inviteToken, setInviteToken] = useState(null)
  const [invitePreview, setInvitePreview] = useState(null)

  const load = () => {
    setError(null)
    apiGet(
      `/member/ngo/requests${orgId ? `?orgId=${encodeURIComponent(orgId)}` : ''}`,
    )
      .then(setData)
      .catch((e) => setError(e.message))
  }

  useEffect(() => {
    if (!path.includes('accept')) load()
  }, [path, orgId])

  // Preview first; accepting requires an explicit user action.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const token = params.get('token')
    if (!path.includes('accept') && !token) return
    if (!token) return
    setInviteToken(token)
    apiGet(`/member/ngo/invite/${encodeURIComponent(token)}`)
      .then(({ seat }) => setInvitePreview(seat))
      .catch((e) => setError(e.message))
  }, [path])

  const acceptInvite = () => {
    if (!inviteToken) return
    setError(null)
    apiPost(`/member/ngo/invite/${encodeURIComponent(inviteToken)}/accept`, {})
      .then((res) => {
        setAcceptMsg('You joined the organisation team.')
        if (res.account) setAccount(res.account)
        setInvitePreview(null)
        setInviteToken(null)
        load()
        window.history.replaceState({}, '', '/ngo')
      })
      .catch((e) => setError(e.message))
  }

  const create = async (e) => {
    e.preventDefault()
    try {
      await apiPost('/member/ngo/requests', {
        ...form,
        orgId: data?.orgAccountId,
        deadlineAt: form.deadlineAt
          ? new Date(form.deadlineAt).toISOString()
          : null,
      })
      setForm({ kind: 'endorse', title: '', body: '', deadlineAt: '' })
      setPanel(null)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const sendInvite = async (e) => {
    e.preventDefault()
    setInviteResult(null)
    try {
      const res = await apiPost('/member/ngo/seats/invite', {
        ...invite,
        orgId: data?.orgAccountId,
      })
      setInviteResult(res)
      setInvite({ email: '', name: '', seatRole: 'representative' })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const revoke = async (id) => {
    try {
      await apiPost(`/member/ngo/seats/${id}/revoke`, {
        orgId: data?.orgAccountId,
      })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const decideAffiliation = async (id, decision) => {
    try {
      await apiPost(`/member/ngo/affiliations/${id}/decide`, {
        decision,
        seatRole: decisionRole[id] || 'affiliate',
        orgId: data?.orgAccountId,
      })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const markDone = async (id) => {
    try {
      await apiPatch(`/member/ngo/requests/${id}`, {
        status: 'done',
        orgId: data?.orgAccountId,
      })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const sendToYoungo = async (id) => {
    try {
      await apiPost(`/member/ngo/requests/${id}/submit`, {
        orgId: data?.orgAccountId,
      })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const organisations = data?.organisations || []
  const organisationName =
    organisations.find((item) => item.orgAccountId === data?.orgAccountId)
      ?.organizationName ||
    account?.organizationName ||
    'Your organisation'

  return (
    <div>
      <PageHeader
        icon={OrganisationIcon}
        title="NGO platform"
        action={
          <div className="rowGap">
            {data?.permissions?.canWriteRequests && (
              <Button
                onClick={() => {
                  setError(null)
                  setPanel('request')
                }}
              >
                Send a request
              </Button>
            )}
            {data?.permissions?.canManageSeats && (
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null)
                  setPanel('invite')
                }}
              >
                <UserPlus size={17} aria-hidden />
                Invite representative
              </Button>
            )}
          </div>
        }
        description={`${organisationName} — requests, opportunities, and team seats.`}
      />
      {acceptMsg && (
        <p className="meta" style={{ color: 'var(--accent)' }}>
          {acceptMsg}
        </p>
      )}
      {error && !panel && <ErrorCard message={error} onRetry={load} />}
      {invitePreview && (
        <div className="card stack" style={{ marginTop: 16 }}>
          <h2>Join {invitePreview.organizationName || 'organisation team'}?</h2>
          <p className="meta">
            This invitation is for {invitePreview.email} with the{' '}
            {invitePreview.seatRole} role.
          </p>
          <Button variant="primary" onClick={acceptInvite}>
            Accept invitation
          </Button>
        </div>
      )}

      {organisations.length > 1 && (
        <SearchableSelect
          label="Organisation"
          options={organisations.map((item) => ({
            value: item.orgAccountId,
            label: item.organizationName || 'Organisation',
          }))}
          value={data.orgAccountId}
          onChange={setOrgId}
          searchPlaceholder="Search organisations…"
        />
      )}

      {data && (
        <NgoOpportunities key={data.orgAccountId} orgId={data.orgAccountId} />
      )}

      {data && (
        <Section label="Requests to YOUNGO">
          {!data?.items?.length ? (
            <Empty
              title="No requests yet"
              body="Ask YOUNGO for an endorsement, a submission, badge support or representation. The answer appears here."
            />
          ) : (
            <div className="stackSm">
              {data.items.map((r) => (
                <div key={r.id} className="card cardTight rowBetween">
                  <div>
                    <span className="chip chip-info">
                      {ngoRequestKindLabel(r.kind)}
                    </span>
                    <h3 style={{ marginTop: 6 }}>{r.title}</h3>
                    <p className="meta">
                      {NGO_REQUEST_STATUS_LABELS[r.status] || r.status}
                      {!r.submitted_at &&
                        r.kind !== PRIVATE_REQUEST_KIND &&
                        ' · not sent to YOUNGO yet'}
                      {r.deadline_at
                        ? ` · due ${new Date(r.deadline_at).toLocaleDateString()}`
                        : ''}
                    </p>
                    {r.staff_note && (
                      <p style={{ whiteSpace: 'pre-line' }}>
                        <strong>YOUNGO replied:</strong> {r.staff_note}
                      </p>
                    )}
                  </div>
                  {data.permissions?.canWriteRequests &&
                    ['open', 'in_progress'].includes(r.status) && (
                      <div className="rowGap">
                        {!r.submitted_at && r.kind !== PRIVATE_REQUEST_KIND && (
                          <Button
                            sm
                            variant="primary"
                            onClick={() => sendToYoungo(r.id)}
                          >
                            Send to YOUNGO
                          </Button>
                        )}
                        <Button
                          sm
                          variant="secondary"
                          onClick={() => markDone(r.id)}
                        >
                          Close
                        </Button>
                      </div>
                    )}
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {data?.permissions?.canWriteRequests && panel === 'request' && (
        <SidePanel title="Send a request" onClose={() => setPanel(null)}>
          {error && <ErrorCard message={error} />}
          <form className="stack" onSubmit={create}>
            <SearchableSelect
              label="Type"
              options={NGO_REQUEST_KINDS}
              value={form.kind}
              onChange={(kind) => setForm((current) => ({ ...current, kind }))}
              searchPlaceholder="Search request types…"
            >
              <p className="metaMuted" style={{ marginTop: 4 }}>
                {form.kind === PRIVATE_REQUEST_KIND
                  ? 'Only your organisation sees this.'
                  : 'YOUNGO admins and the Membership Team receive this and reply here.'}
              </p>
            </SearchableSelect>
            <label className="field">
              <span>Title</span>
              <input
                className="input"
                required
                value={form.title}
                onChange={(e) =>
                  setForm((f) => ({ ...f, title: e.target.value }))
                }
              />
            </label>
            <label className="field">
              <span>Notes</span>
              <textarea
                className="input textarea"
                rows={3}
                value={form.body}
                onChange={(e) =>
                  setForm((f) => ({ ...f, body: e.target.value }))
                }
              />
            </label>
            <DatePicker
              label="Deadline"
              value={form.deadlineAt}
              onChange={(deadlineAt) =>
                setForm((current) => ({ ...current, deadlineAt }))
              }
            />
            <Button type="submit" variant="primary">
              {form.kind === PRIVATE_REQUEST_KIND
                ? 'Save reminder'
                : 'Send to YOUNGO'}
            </Button>
          </form>
        </SidePanel>
      )}

      {data && (
        <>
          {/* People who asked to be linked to this organisation. The org
              decides whether that is a label only, or also opens the portal. */}
          {(data?.seats || []).some((s) => s.status === 'requested') && (
            <Section label="Affiliation requests">
              <div className="stack">
                {(data?.seats || [])
                  .filter((s) => s.status === 'requested')
                  .map((s) => (
                    <div key={s.id} className="card affiliationRequest">
                      <div>
                        <strong>{s.memberName || s.name || s.email}</strong>
                        <p className="meta">
                          {s.email} — asked to be listed as part of this
                          organisation.
                        </p>
                      </div>
                      {data.permissions?.canManageSeats ? (
                        <div className="affiliationDecide">
                          <SearchableSelect
                            label="Approve as"
                            options={[
                              {
                                value: 'affiliate',
                                label: 'Affiliation only (no portal access)',
                              },
                              { value: 'viewer', label: 'Viewer (read-only)' },
                              {
                                value: 'representative',
                                label: 'Representative (can act)',
                              },
                            ]}
                            value={decisionRole[s.id] || 'affiliate'}
                            onChange={(seatRole) =>
                              setDecisionRole((current) => ({
                                ...current,
                                [s.id]: seatRole,
                              }))
                            }
                          />
                          <div className="affiliationActions">
                            <Button
                              sm
                              variant="primary"
                              onClick={() => decideAffiliation(s.id, 'approve')}
                            >
                              Approve
                            </Button>
                            <Button
                              sm
                              variant="ghost"
                              onClick={() => decideAffiliation(s.id, 'decline')}
                            >
                              Decline
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="metaMuted">
                          An owner of this organisation can decide.
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            </Section>
          )}

          <Section label="Team seats">
            <div className="stack">
              {(data?.seats || [])
                .filter((s) => s.status !== 'requested')
                .map((s) => (
                  <div key={s.id} className="card cardTight rowBetween">
                    <div>
                      <strong>{s.memberName || s.name || s.email}</strong>
                      <p className="meta">
                        {s.email} · {s.seatRole} · {s.status}
                      </p>
                    </div>
                    {data.permissions?.canManageSeats &&
                      s.seatRole !== 'owner' &&
                      s.status !== 'revoked' && (
                        <Button sm variant="ghost" onClick={() => revoke(s.id)}>
                          Revoke
                        </Button>
                      )}
                  </div>
                ))}
              {!data?.seats?.length && (
                <Empty
                  title="No seats yet"
                  body="Invite representatives who can act for this NGO."
                />
              )}
            </div>

            {data.permissions?.canManageSeats && panel === 'invite' && (
              <SidePanel
                title="Invite representative"
                onClose={() => setPanel(null)}
              >
                {error && <ErrorCard message={error} />}
                {inviteResult && <p role="status">{inviteResult.note}</p>}
                <form
                  className="stack"
                  style={{ marginTop: 12 }}
                  onSubmit={sendInvite}
                >
                  <div className="formRow">
                    <label className="field">
                      <span>Email *</span>
                      <input
                        className="input"
                        type="email"
                        required
                        value={invite.email}
                        onChange={(e) =>
                          setInvite((f) => ({ ...f, email: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Name</span>
                      <input
                        className="input"
                        value={invite.name}
                        onChange={(e) =>
                          setInvite((f) => ({ ...f, name: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <SearchableSelect
                    label="Seat role"
                    options={[
                      { value: 'representative', label: 'Representative' },
                      { value: 'viewer', label: 'Viewer' },
                    ]}
                    value={invite.seatRole}
                    onChange={(seatRole) =>
                      setInvite((current) => ({ ...current, seatRole }))
                    }
                    searchPlaceholder="Search seat roles…"
                  />
                  <Button type="submit" variant="primary">
                    <UserPlus size={18} strokeWidth={1.75} aria-hidden />
                    Send invite
                  </Button>
                </form>
              </SidePanel>
            )}

            {data.permissions?.canManageSeats && inviteResult && (
              <div className="card cardTight" style={{ marginTop: 12 }}>
                <p className="meta">{inviteResult.note}</p>
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  )
}
