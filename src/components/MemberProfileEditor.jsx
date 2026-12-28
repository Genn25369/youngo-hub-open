import { regionLabel } from '../lib/regions.js'
import { useEffect, useRef, useState } from 'react'
import { MAX_PHOTO_BYTES, PHOTO_TYPES, preparePhoto } from '../lib/photoPrep.js'
import { apiDelete, apiPatch, apiPutFile } from '../lib/api.js'
import { Async, Button, ErrorCard } from './ui.jsx'
import { MemberAvatar } from './MemberAvatar.jsx'
import { signOut } from '../lib/logout.js'
import { useAccount } from '../lib/accountContext.jsx'
import {
  TbRosetteDiscountCheck as BadgeCheck,
  TbCamera as Camera,
  TbLogout as LogOut,
  TbMail as Mail,
  TbPhotoEdit as PhotoEdit,
  TbTrash as Trash,
  TbUsers as Users,
} from 'react-icons/tb'

function formFromProfile(profile) {
  return {
    displayName: profile.displayName || '',
    headline: profile.headline || '',
    bio: profile.bio || '',
    pronouns: profile.pronouns || '',
    expertiseTags: (profile.expertiseTags || []).join(', '),
    directoryVisibility: profile.directoryVisibility || 'private',
    showCountry: Boolean(profile.showCountry),
    showOrganization: Boolean(profile.showOrganization),
    showWorkingGroups: profile.showWorkingGroups !== false,
    showRoles: profile.showRoles !== false,
  }
}

function Detail({ term, children }) {
  if (!children) return null
  return (
    <div className="profileDetail">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function MemberProfileEditor({ query, account, roleLabel }) {
  const { setAccount } = useAccount()
  const [form, setForm] = useState(null)
  const [formSource, setFormSource] = useState(null)
  const currentForm = useRef(null)
  currentForm.current = form
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  // { tone: 'busy' | 'ok' | 'error', text } shown beside the photo buttons.
  const [photoStatus, setPhotoStatus] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const fileRef = useRef(null)
  const dirty = useRef(false)
  const profile = query.data?.profile

  useEffect(() => {
    if (profile && !dirty.current) {
      setForm(formFromProfile(profile))
      setFormSource(profile)
    }
  }, [profile])

  useEffect(() => {
    if (formSource && window.location.hash === '#directory-visibility') {
      document
        .getElementById('directory-visibility')
        ?.scrollIntoView({ block: 'center' })
    }
  }, [formSource])

  const change = (event) => {
    dirty.current = true
    const { name, type, checked, value } = event.target
    setForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const save = async (event) => {
    event.preventDefault()
    const submitted = form
    setSaving(true)
    setError('')
    setMessage('')
    setFieldErrors({})
    try {
      await apiPatch('/member/profile', {
        ...form,
        expertiseTags: form.expertiseTags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      })
      const unchanged = currentForm.current === submitted
      setMessage(
        unchanged
          ? 'Profile saved.'
          : 'Previous edits saved. Your newer edits still need saving.',
      )
      if (unchanged) dirty.current = false
      query.retry()
    } catch (caught) {
      setError(caught.message)
      setFieldErrors(caught.fields || {})
    } finally {
      setSaving(false)
    }
  }

  useEffect(
    () => () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview)
    },
    [photoPreview],
  )

  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPhotoBusy(true)
    setError('')
    setMessage('')
    setPhotoPreview(URL.createObjectURL(file))
    try {
      const needsWork =
        !PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES
      setPhotoStatus({
        tone: 'busy',
        text: needsWork ? 'Preparing photo…' : 'Uploading photo…',
      })
      const ready = await preparePhoto(file)
      if (ready !== file)
        setPhotoStatus({ tone: 'busy', text: 'Uploading photo…' })
      const uploaded = await apiPutFile('/member/profile/photo', ready)
      setPhotoStatus({ tone: 'ok', text: 'Photo updated.' })
      if (account) {
        setAccount({ ...account, photoUrl: uploaded.profile?.photoUrl || null })
      }
      query.retry()
    } catch (caught) {
      setPhotoPreview(null)
      setPhotoStatus({
        tone: 'error',
        text: caught.message || 'The photo could not be uploaded. Try again.',
      })
    } finally {
      setPhotoBusy(false)
    }
  }

  // Removing a photo is staged: the photo is hidden straight away and an Undo
  // toast is offered. The server delete only runs when the undo window ends
  // (or the page is left), so Undo simply cancels it.
  const pendingRemoval = useRef(null)
  const [photoPendingRemoval, setPhotoPendingRemoval] = useState(false)

  const commitPhotoRemoval = async () => {
    const pending = pendingRemoval.current
    if (!pending) return
    pendingRemoval.current = null
    clearTimeout(pending.timer)
    setPhotoBusy(true)
    try {
      await apiDelete('/member/profile/photo')
      setPhotoPreview(null)
      if (account) setAccount({ ...account, photoUrl: null })
      query.retry()
    } catch (caught) {
      setPhotoStatus({ tone: 'error', text: caught.message })
    } finally {
      setPhotoPendingRemoval(false)
      setPhotoBusy(false)
    }
  }

  const removePhoto = () => {
    if (pendingRemoval.current) return
    const timer = setTimeout(() => {
      commitPhotoRemoval()
      setPhotoStatus({ tone: 'ok', text: 'Photo removed.' })
    }, 8000)
    pendingRemoval.current = { timer }
    setPhotoPendingRemoval(true)
    setPhotoStatus({ tone: 'undo', text: 'Photo removed.' })
  }

  const undoPhotoRemoval = () => {
    const pending = pendingRemoval.current
    if (!pending) return
    clearTimeout(pending.timer)
    pendingRemoval.current = null
    setPhotoPendingRemoval(false)
    setPhotoStatus({ tone: 'ok', text: 'Photo kept.' })
  }

  useEffect(() => {
    const flush = () => {
      if (pendingRemoval.current) commitPhotoRemoval()
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  return (
    <section
      className="card memberProfileEditor"
      aria-label="Member profile settings"
    >
      {query.loading && query.data && (
        <Button sm disabled>
          Refresh profile
        </Button>
      )}
      {query.loading && <p role="status">Loading your profile…</p>}
      <Async query={query} skeletons={2}>
        {(data) => {
          const current = data.profile
          if (!form || (!dirty.current && formSource !== current)) return null
          return (
            <form onSubmit={save}>
              <header className="memberProfileEditorHeader">
                <div className="profileIdentity">
                  <MemberAvatar
                    person={{
                      ...current,
                      photoUrl: photoPendingRemoval
                        ? null
                        : photoPreview || current.photoUrl,
                      name: account?.name || account?.email,
                    }}
                    size="lg"
                  />
                  <div>
                    <h2 id="crm-profile-title">
                      {account?.name || 'YOUNGO member'}
                      {account?.isVerified && (
                        <BadgeCheck
                          className="profileVerified"
                          size={20}
                          strokeWidth={2}
                          aria-label="Verified member"
                        />
                      )}
                    </h2>
                    {account?.email && (
                      <a
                        className="profileEmail"
                        href={`mailto:${account.email}`}
                      >
                        <Mail size={15} aria-hidden />
                        {account.email}
                      </a>
                    )}
                    {!account?.isVerified && (
                      <span className="chip chip-warn profileStatus">
                        Onboarding in progress
                      </span>
                    )}
                  </div>
                </div>
                <div className="memberProfileHeaderActions">
                  <div className="profilePhotoActions">
                    {query.data && !query.error && (
                      <Button
                        sm
                        disabled={query.loading || saving || photoBusy}
                        onClick={() => {
                          setMessage('')
                          setError('')
                          setFieldErrors({})
                          query.retry()
                        }}
                      >
                        Refresh profile
                      </Button>
                    )}

                    <input
                      ref={fileRef}
                      className="srOnly"
                      type="file"
                      aria-label="Profile photo"
                      tabIndex={-1}
                      accept="image/*"
                      onChange={uploadPhoto}
                    />
                    <Button
                      sm
                      disabled={photoBusy}
                      onClick={() => fileRef.current?.click()}
                    >
                      {current.hasPhoto ? (
                        <PhotoEdit size={16} aria-hidden />
                      ) : (
                        <Camera size={16} aria-hidden />
                      )}
                      {photoBusy
                        ? 'Working…'
                        : current.hasPhoto
                          ? 'Change photo'
                          : 'Add photo'}
                    </Button>
                    {current.hasPhoto && !photoPendingRemoval && (
                      <Button
                        sm
                        variant="ghost"
                        disabled={photoBusy}
                        onClick={removePhoto}
                      >
                        <Trash size={16} aria-hidden />
                        Remove
                      </Button>
                    )}
                    <Button
                      sm
                      variant="secondary"
                      className="profileSignOut"
                      onClick={signOut}
                    >
                      <LogOut size={16} strokeWidth={1.75} aria-hidden />
                      Sign out
                    </Button>
                    {photoStatus ? (
                      <p
                        className={`profilePhotoStatus tone-${photoStatus.tone}`}
                        role={photoStatus.tone === 'error' ? 'alert' : 'status'}
                      >
                        {photoStatus.tone === 'busy' && (
                          <span className="profilePhotoSpinner" aria-hidden />
                        )}
                        {photoStatus.text}
                        {photoStatus.tone === 'undo' && photoPendingRemoval && (
                          <button
                            type="button"
                            className="linkButton photoUndo"
                            onClick={undoPhotoRemoval}
                          >
                            Undo
                          </button>
                        )}
                      </p>
                    ) : (
                      <small>Any photo · large ones are resized for you</small>
                    )}
                  </div>
                </div>
              </header>

              <div className="memberProfileOverview">
                <div>
                  <h3>Member directory</h3>
                  <p className="meta">
                    Choose what verified members can see. Your roles and groups
                    update automatically.
                  </p>
                </div>
                <div className="profileMembershipBlock">
                  <h3>Membership</h3>
                  <dl className="profileDetails">
                    <Detail term="Role">{roleLabel}</Detail>
                    <Detail term="Country">{account?.country}</Detail>
                    <Detail term="Region">
                      {regionLabel(account?.region)}
                    </Detail>
                    <Detail term="Course score">
                      {account?.courseScore == null
                        ? null
                        : `${account.courseScore} correct answers`}
                    </Detail>
                  </dl>
                  <p className="metaMuted profileHelp">
                    Need a correction?{' '}
                    <a
                      className="inlineLink"
                      href="mailto:membership@youngoclimate.org"
                    >
                      Contact the Membership Team
                    </a>
                    .
                  </p>
                </div>
              </div>

              {error && <ErrorCard message={error} />}
              <p className="srOnly" aria-live="polite">
                {message}
              </p>
              {message && <p className="profileSaveMessage">{message}</p>}

              <div className="memberProfileFields">
                <label className="field">
                  <span className="fieldLabel">Display name</span>
                  <input
                    className="input"
                    name="displayName"
                    value={form.displayName}
                    onChange={change}
                    maxLength={100}
                    aria-invalid={Boolean(fieldErrors.displayName)}
                  />
                  {fieldErrors.displayName && (
                    <small className="fieldError">
                      {fieldErrors.displayName}
                    </small>
                  )}
                </label>
                <label className="field">
                  <span className="fieldLabel">Pronouns</span>
                  <input
                    className="input"
                    name="pronouns"
                    value={form.pronouns}
                    onChange={change}
                    maxLength={40}
                    placeholder="Optional"
                  />
                </label>
                <label className="field memberProfileWide">
                  <span className="fieldLabel">Headline</span>
                  <input
                    className="input"
                    name="headline"
                    value={form.headline}
                    onChange={change}
                    maxLength={140}
                    placeholder="What you work on or can help with"
                  />
                </label>
                <label className="field memberProfileWide">
                  <span className="fieldLabel">About</span>
                  <textarea
                    className="input textarea"
                    name="bio"
                    value={form.bio}
                    onChange={change}
                    maxLength={1200}
                    rows={4}
                    placeholder="A short introduction for other YOUNGO members"
                  />
                </label>
                <label className="field memberProfileWide">
                  <span className="fieldLabel">Skills and topic tags</span>
                  <input
                    className="input"
                    name="expertiseTags"
                    value={form.expertiseTags}
                    onChange={change}
                    placeholder="Climate finance, facilitation, policy"
                    aria-invalid={Boolean(fieldErrors.expertiseTags)}
                  />
                  <small className="fieldHint">
                    Up to 8 tags, separated by commas. Tags become directory
                    filters.
                  </small>
                </label>
              </div>

              <fieldset id="directory-visibility" className="profileVisibility">
                <legend>
                  <Users size={17} aria-hidden /> Directory visibility
                </legend>
                <div className="profileVisibilityBody">
                  <label className="field">
                    <span className="fieldLabel">
                      Who can find this profile?
                    </span>
                    <select
                      className="input"
                      name="directoryVisibility"
                      value={form.directoryVisibility}
                      onChange={change}
                    >
                      <option value="private">Me &amp; Membership Team</option>
                      <option value="members">Verified Hub members</option>
                    </select>
                  </label>
                  <div className="profileVisibilityChecks">
                    {[
                      ['showCountry', 'Show my country'],
                      ['showOrganization', 'Show my organisation'],
                      ['showWorkingGroups', 'Show my working groups'],
                      ['showRoles', 'Show my Hub roles'],
                    ].map(([name, label]) => (
                      <label key={name} className="authCheck">
                        <input
                          type="checkbox"
                          name={name}
                          checked={form[name]}
                          onChange={change}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </fieldset>

              <footer className="memberProfileEditorFooter">
                <div className="memberProfileEditorFooterCopy">
                  <p className="metaMuted">
                    Email, phone, age, minority and guardian data are never
                    shown in the member directory.
                  </p>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving || photoBusy}
                >
                  {saving ? 'Saving…' : 'Save profile'}
                </Button>
              </footer>
            </form>
          )
        }}
      </Async>
    </section>
  )
}
