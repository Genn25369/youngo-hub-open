import {
  TbCalendar as CalendarDays,
  TbSpeakerphone as Megaphone,
} from 'react-icons/tb'
import { EVENT_TYPES } from '../../../shared/contentValidation.js'
import { SearchableSelect } from '../../components/FormControls.jsx'
import { PublicPageEditor } from '../../components/PublicPageEditor.jsx'
import { SidePanel } from '../../components/SidePanel.tsx'
import { Button, ErrorCard, FilterPill } from '../../components/ui.jsx'
import { ContentField, utcEcho } from './ContentField.jsx'
import { TYPE_LABELS, draftBody } from './contentForms.js'
import { MemberPreview } from './MemberPreview.jsx'

const LINK_HINT =
  'Links: paste a web address, or write [link text](https://…). Only http, https and mailto links work.'

function EventFields({ payload, set, fields, groups }) {
  return (
    <>
      <div className="formGrid">
        <SearchableSelect
          label="Event type"
          options={EVENT_TYPES.map((type) => ({
            value: type,
            label: TYPE_LABELS[type],
          }))}
          value={payload.type}
          onChange={(type) => set('type', type)}
          error={fields.type}
          searchPlaceholder="Search event types…"
        />
        <SearchableSelect
          label="Working group"
          options={[
            { value: '', label: 'Whole constituency' },
            ...groups.map((group) => ({
              value: group.slug,
              label: group.name,
            })),
          ]}
          value={payload.wg}
          onChange={(wg) => set('wg', wg)}
          error={fields.wg}
          searchPlaceholder="Search working groups…"
        />
      </div>
      <div className="formGrid">
        <ContentField
          label="Starts"
          required
          type="datetime-local"
          value={payload.startsAt}
          onChange={(event) => set('startsAt', event.target.value)}
          hint={utcEcho(payload.startsAt)}
          error={fields.startsAt}
        />
        <ContentField
          label="Ends"
          required
          type="datetime-local"
          value={payload.endsAt}
          onChange={(event) => set('endsAt', event.target.value)}
          hint={utcEcho(payload.endsAt)}
          error={fields.endsAt}
        />
      </div>
      <ContentField
        as="textarea"
        label="Description"
        rows="4"
        value={payload.description}
        onChange={(event) => set('description', event.target.value)}
        hint={LINK_HINT}
        error={fields.description}
      />
      <div className="formGrid">
        <ContentField
          label="Meeting link"
          type="url"
          value={payload.meetingUrl}
          onChange={(event) => set('meetingUrl', event.target.value)}
          placeholder="https://…"
          error={fields.meetingUrl}
        />
        <ContentField
          label="Recording link"
          type="url"
          value={payload.recordingUrl}
          onChange={(event) => set('recordingUrl', event.target.value)}
          placeholder="https://…"
          error={fields.recordingUrl}
        />
      </div>
      <ContentField
        label="Poster or image"
        value={payload.imageUrl}
        onChange={(event) => set('imageUrl', event.target.value)}
        placeholder="/events/poster.jpg"
        hint="A Hub path such as /events/poster.jpg, or an https:// image URL."
        error={fields.imageUrl}
      />
      <label className="contentCheck">
        <input
          type="checkbox"
          checked={
            payload.type === 'constituency_call' ||
            Boolean(payload.remindAllMembers)
          }
          disabled={payload.type === 'constituency_call'}
          onChange={(event) => set('remindAllMembers', event.target.checked)}
        />
        {payload.type === 'constituency_call'
          ? 'Constituency calls always send in-app and push reminders to all members'
          : 'Send in-app and push reminders to all members (day before, 1 hour before, and at start)'}
      </label>
    </>
  )
}

function EngagementFields({ payload, set, fields }) {
  const callout =
    payload.callout && typeof payload.callout === 'object'
      ? payload.callout
      : { title: '', body: payload.callout || '' }
  return (
    <>
      <ContentField
        as="textarea"
        label="Card introduction"
        rows="3"
        value={payload.intro || ''}
        onChange={(event) => set('intro', event.target.value)}
        hint={`Up to 320 characters. ${LINK_HINT}`}
        error={fields.intro}
      />
      <ContentField
        label="Badge"
        value={payload.badge || ''}
        onChange={(event) => set('badge', event.target.value)}
        hint="A short status line under the card. No links."
        error={fields.badge}
      />
      <div className="formGrid">
        <ContentField
          label="Callout title"
          value={callout.title || ''}
          onChange={(event) =>
            set('callout', { ...callout, title: event.target.value })
          }
          error={fields['callout.title']}
        />
        <ContentField
          as="textarea"
          label="Callout text"
          rows="2"
          value={callout.body || ''}
          onChange={(event) =>
            set('callout', { ...callout, body: event.target.value })
          }
          hint="Up to 240 characters. [link text](https://…) links work."
          error={fields['callout.body'] || fields.callout}
        />
      </div>
      <p className="metaMuted">
        Workstreams, chats, documents and consultations on this card are kept as
        they are; ask an admin to change those.
      </p>
    </>
  )
}

function AnnouncementFields({ payload, set, fields, groups = [] }) {
  return (
    <>
      <SearchableSelect
        label="Working group"
        options={[
          { value: '', label: 'Whole constituency' },
          ...groups.map((group) => ({
            value: group.slug,
            label: group.name,
          })),
        ]}
        value={payload.wg || ''}
        onChange={(wg) => set('wg', wg)}
        error={fields.wg}
        searchPlaceholder="Search working groups…"
      />
      <ContentField
        as="textarea"
        label="Announcement"
        required
        rows="8"
        value={payload.body}
        onChange={(event) => set('body', event.target.value)}
        hint={LINK_HINT}
        error={fields.body}
      />
      {payload.layout === 'engagement' && (
        <EngagementFields payload={payload} set={set} fields={fields} />
      )}
      <ContentField
        label="Poster or image"
        value={payload.imageUrl}
        onChange={(event) => set('imageUrl', event.target.value)}
        placeholder="/events/poster.jpg"
        hint="A Hub path such as /events/poster.jpg, or an https:// image URL."
        error={fields.imageUrl}
      />
      <label className="contentCheck">
        <input
          type="checkbox"
          checked={payload.pinned}
          onChange={(event) => set('pinned', event.target.checked)}
        />
        Pin this announcement on the home feed
      </label>
      <div className="formGrid">
        <ContentField
          label="Call-to-action link"
          type="url"
          value={payload.ctaUrl}
          onChange={(event) => set('ctaUrl', event.target.value)}
          placeholder="https://forms.gle/…"
          error={fields.ctaUrl}
        />
        <ContentField
          label="Call-to-action label"
          value={payload.ctaLabel}
          onChange={(event) => set('ctaLabel', event.target.value)}
          placeholder="Submit inputs"
          error={fields.ctaLabel}
        />
      </div>
      <ContentField
        label="Call-to-action deadline"
        type="datetime-local"
        value={payload.ctaDeadlineAt}
        onChange={(event) => set('ctaDeadlineAt', event.target.value)}
        hint={utcEcho(payload.ctaDeadlineAt)}
        error={fields.ctaDeadlineAt}
      />
    </>
  )
}

/** Side panel for creating or editing a draft of any content type. */
export function ContentEditorPanel({
  title,
  data,
  contentType,
  payload,
  fields,
  busy,
  error,
  editingId,
  editingStatus,
  set,
  onClose,
  onSave,
  onChooseType,
  onEditPage,
  onClear,
}) {
  return (
    <SidePanel title={title} onClose={onClose}>
      {error && <ErrorCard message={error} />}
      <div className="pillRow" role="group" aria-label="Content type">
        <FilterPill
          active={contentType === 'page'}
          disabled={Boolean(busy) || !data.pages.length}
          onClick={() => onEditPage(data.pages[0])}
        >
          Public page
        </FilterPill>
        <FilterPill
          active={contentType === 'event'}
          disabled={Boolean(busy)}
          icon={CalendarDays}
          onClick={() => onChooseType('event')}
        >
          Event
        </FilterPill>
        <FilterPill
          active={contentType === 'announcement'}
          disabled={Boolean(busy)}
          icon={Megaphone}
          onClick={() => onChooseType('announcement')}
        >
          Announcement
        </FilterPill>
      </div>

      <form className="contentForm stack" onSubmit={onSave}>
        <fieldset
          disabled={Boolean(busy)}
          className="stack"
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          {contentType === 'page' && (
            <div className="rowGap" role="group" aria-label="Choose a page">
              {data.pages.map((page) => (
                <Button
                  key={page.slug}
                  variant={page.slug === payload.slug ? 'primary' : 'secondary'}
                  aria-pressed={page.slug === payload.slug}
                  disabled={Boolean(busy)}
                  onClick={() => onEditPage(page)}
                >
                  {page.title}
                </Button>
              ))}
            </div>
          )}
          <div className="formGrid">
            <ContentField
              label="Slug"
              required
              readOnly={contentType === 'page'}
              value={payload.slug}
              onChange={(event) => set('slug', event.target.value)}
              placeholder="finance-call-august"
              hint={
                contentType === 'page' ? 'Fixed for public pages.' : undefined
              }
              error={fields.slug}
            />
            <ContentField
              label="Title"
              required
              value={payload.title}
              onChange={(event) => set('title', event.target.value)}
              error={fields.title}
            />
          </div>

          {contentType === 'page' ? (
            <PublicPageEditor
              payload={payload}
              set={set}
              fields={fields}
              busy={Boolean(busy)}
            />
          ) : contentType === 'event' ? (
            <EventFields
              payload={payload}
              set={set}
              fields={fields}
              groups={data.groups}
            />
          ) : (
            <AnnouncementFields
              payload={payload}
              set={set}
              fields={fields}
              groups={data.groups}
            />
          )}

          {contentType !== 'page' && (
            <details className="contentEditorPreview" open>
              <summary>Preview as members will see it</summary>
              <MemberPreview
                contentType={contentType}
                payload={draftBody(contentType, payload).payload}
                groups={data.groups}
              />
            </details>
          )}

          {editingStatus === 'in_review' && (
            <p className="contentNotice">
              This is in review. Saving updates the version reviewers see, and
              it stays in review. Any approval needs the new version.
            </p>
          )}
          <div className="rowGap">
            <Button type="submit" variant="primary" disabled={busy === 'save'}>
              {busy === 'save'
                ? 'Saving…'
                : editingStatus === 'in_review'
                  ? 'Save changes'
                  : 'Save draft'}
            </Button>
            {(editingId || payload.slug) && (
              <Button variant="ghost" onClick={onClear}>
                Clear form
              </Button>
            )}
          </div>
          <p className="metaMuted">
            {editingStatus === 'in_review'
              ? 'After saving, the item opens so you can check the preview and changes.'
              : 'Saving keeps this as a draft and opens it so you can check the preview, then send it for review.'}
          </p>
        </fieldset>
      </form>
    </SidePanel>
  )
}
