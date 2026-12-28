import {
  TEAM_LABELS,
  ASSIGNMENT_LABELS,
  bodyRoles,
} from '../../../shared/responsibilities.js'
import { ReformDecisions } from './ReformDecisions.tsx'
import { SidePanel } from '../../components/SidePanel.tsx'
import {
  TbSitemap as BodiesIcon,
  TbClipboardCheck as WorkIcon,
  TbGavel as DecisionIcon,
  TbHeartHandshake as PartnershipIcon,
  TbPlus as Plus,
  TbPencil as Pencil,
  TbUser as UserIcon,
  TbCalendarTime as DueIcon,
  TbCircleCheck as DoneIcon,
  TbProgress as ProgressIcon,
  TbList as ListIcon,
} from 'react-icons/tb'
import { PageSectionNav } from '../../components/PageSectionNav.jsx'
import { Feedback } from './Feedback.tsx'
import { useState, type FormEvent } from 'react'
import { A, PageHeader, FilterPill, FilterChip } from '../../components/ui.jsx'
import {
  BODY_KINDS,
  type Overview,
  type Body,
  type Task,
  type Enquiry,
} from '../../../shared/platform.ts'
import { post, patch, usePlatform, values, formatDate } from './api.ts'
import { Field, Text, Select, localDate } from './fields.tsx'

const PAGE_ICONS = {
  bodies: BodiesIcon,
  work: WorkIcon,
  decisions: DecisionIcon,
  partnerships: PartnershipIcon,
}
const TASK_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  done: 'Completed',
}
const TASK_ICONS = { active: ProgressIcon, completed: DoneIcon, all: ListIcon }

type Tab = 'bodies' | 'work' | 'decisions' | 'partnerships'

const SECTIONS: Record<
  Tab,
  { href: string; label: string; description: string }
> = {
  bodies: {
    href: '/platform',
    label: 'Bodies & mandates',
    description:
      'Working groups, operational teams and the people responsible for them.',
  },
  work: {
    href: '/work',
    label: 'Work & follow-up',
    description:
      'Keep tasks, owners and deadlines connected to your bodies and decisions.',
  },
  decisions: {
    href: '/council',
    label: 'Decisions',
    description:
      'Draft proposals, contribute to consultations and follow agreed outcomes.',
  },
  partnerships: {
    href: '/platform/partnerships',
    label: 'Partnerships',
    description:
      'Review enquiries, organise follow-up and maintain approved partnerships.',
  },
}

export function Platform({
  initialTab = 'bodies',
  slug,
}: {
  initialTab?: Tab
  slug?: string
}) {
  const tab: Tab = slug === 'partnerships' ? slug : initialTab
  return <Workspace key={tab} tab={tab} />
}

function Workspace({ tab }: { tab: Tab }) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('')
  const [term, setTerm] = useState('')
  const [stage, setStage] = useState('')
  const [assignmentBody, setAssignmentBody] = useState('')
  const [attentionOpen, setAttentionOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [assignmentOpen, setAssignmentOpen] = useState(false)

  const { data, error, loading, reload } = usePlatform<Overview>('/overview')
  const [message, setMessage] = useState(''),
    [failure, setFailure] = useState(''),
    [busy, setBusy] = useState(false)
  const [body, setBody] = useState<Body | null>(null),
    [task, setTask] = useState<Task | null>(null),
    [taskBody, setTaskBody] = useState(''),
    [enquiry, setEnquiry] = useState<Enquiry | null>(null),
    [scope, setScope] = useState('body'),
    [process, setProcess] = useState('standard'),
    [workFilter, setWorkFilter] = useState('active')
  function openEditor() {
    setFailure('')
    setEditorOpen(true)
  }
  function closeEditor() {
    setBody(null)
    setTask(null)
    setTaskBody('')
    setEnquiry(null)
    setEditorOpen(false)
    setAssignmentOpen(false)
  }
  async function run(action: () => Promise<unknown>, form?: HTMLFormElement) {
    setBusy(true)
    setFailure('')
    setMessage('')
    try {
      await action()
      form?.reset()
      closeEditor()
      setMessage('Saved.')
      reload()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }
  const submit =
    (action: (input: Record<string, unknown>) => Promise<unknown>) =>
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const form = event.currentTarget
      void run(() => action(values(form)), form)
    }
  const bodyName = (id: string) =>
    data?.bodies.find((b) => b.id === id)?.name || id
  const visibleTasks =
    data?.tasks.filter(
      (task) =>
        workFilter === 'all' ||
        (workFilter === 'completed'
          ? task.status === 'done'
          : task.status !== 'done'),
    ) || []
  const needle = search.trim().toLowerCase()
  const matches = (...parts: string[]) =>
    parts.join(' ').toLowerCase().includes(needle)
  const bodies =
    data?.bodies.filter(
      (b) =>
        (!kind || b.kind === kind) &&
        matches(b.name, b.description, b.kind.replaceAll('_', ' ')),
    ) || []
  const now = Date.now()
  const assignments =
    data?.assignments
      .map((a) => {
        const status =
          a.status !== 'active'
            ? a.status
            : a.endsAt && Date.parse(a.endsAt) <= now
              ? 'expired'
              : a.startsAt && Date.parse(a.startsAt) > now
                ? 'upcoming'
                : 'active'
        const role =
          ASSIGNMENT_LABELS[a.role as keyof typeof ASSIGNMENT_LABELS] || a.role
        const scopeName =
          TEAM_LABELS[a.scopeId as keyof typeof TEAM_LABELS] ||
          bodyName(a.scopeId)
        return { ...a, term: status, roleLabel: role, scopeName }
      })
      .filter(
        (a) =>
          (!term || a.term === term) &&
          (!kind ||
            data?.bodies.some(
              (b) =>
                b.kind === kind &&
                b.id === a.scopeId &&
                (a.scopeType === 'body' || a.scopeType === 'working_group'),
            )) &&
          (matches(a.name, a.roleLabel, a.scopeName) ||
            bodies.some((b) => b.id === a.scopeId)),
      ) || []
  const decisions =
    data?.decisions.filter((d) => !stage || d.stage === stage) || []
  const due =
    data?.tasks
      .filter((t) => t.status !== 'done' && t.dueAt)
      .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!)) || []
  const bodyOptions = data?.bodies
    .filter((b) => b.canParticipate)
    .map((b) => (
      <option key={b.id} value={b.id}>
        {b.name}
      </option>
    ))
  // An administrator without a role in a body can only hand work to someone
  // who has one, so bodies with nobody to choose are left out.
  const ownersIn = (bodyId: string) =>
    data?.taskOwners.filter((owner) => owner.bodyId === bodyId) || []
  const taskBodies =
    data?.bodies.filter(
      (b) =>
        b.canWork ||
        b.id === task?.bodyId ||
        (data.canAdminister && ownersIn(b.id).length > 0),
    ) || []
  const chosenBody = task?.bodyId || taskBody || taskBodies[0]?.id || ''
  const owners = ownersIn(chosenBody)
  const canLeaveUnassigned = Boolean(
    taskBodies.find((b) => b.id === chosenBody)?.canWork,
  )
  return (
    <div className="platform stack">
      <PageHeader
        icon={PAGE_ICONS[tab]}
        title={SECTIONS[tab].label}
        description={SECTIONS[tab].description}
        action={
          data &&
          ((tab === 'bodies' && data.canAdminister) ||
            (tab === 'work' && taskBodies.length > 0) ||
            (tab === 'decisions' && Boolean(bodyOptions?.length))) ? (
            <button className="btn btn-primary" onClick={openEditor}>
              <Plus size={17} aria-hidden />
              {tab === 'bodies'
                ? body
                  ? 'Continue editing'
                  : 'Add a body'
                : tab === 'work'
                  ? task
                    ? 'Continue editing'
                    : 'Add a task'
                  : 'Draft a proposal'}
            </button>
          ) : undefined
        }
      >
        {tab === 'bodies' && <PageSectionNav section="groups" />}
      </PageHeader>
      {loading && !data && <p role="status">Loading workspace…</p>}
      {error && (
        <div role="alert" className="card">
          <p>{error}</p>
          <button className="btn" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      <Feedback
        error={editorOpen || assignmentOpen ? '' : failure}
        message={message}
      />
      {data && (
        <>
          {tab === 'work' && data.notices.length > 0 && (
            <div className="attentionSummary card">
              <div>
                <h2>
                  <DueIcon size={20} aria-hidden /> Upcoming & overdue
                </h2>
                <p className="meta">
                  {
                    data.notices.filter((n) => Date.parse(n.dueAt) < Date.now())
                      .length
                  }{' '}
                  overdue · {data.notices.length} items to review
                </p>
              </div>
              <button
                className="btn btn-secondary"
                onClick={() => setAttentionOpen(true)}
              >
                Review deadlines
              </button>
            </div>
          )}
          {attentionOpen && (
            <SidePanel
              title="Upcoming & overdue"
              onClose={() => setAttentionOpen(false)}
            >
              <p className="meta">
                Review deadlines and arrange follow-up. Decisions and mandates
                still require their agreed processes.
              </p>
              {Object.entries({
                task: 'Tasks',
                decision: 'Decision processes',
                handover: 'Mandate handovers',
                renewal: 'Membership renewals',
                review: 'Public information',
                partnership: 'Partnership follow-up',
              }).map(([kind, label]) => {
                const notices = data.notices.filter((n) => n.kind === kind)
                return (
                  notices.length > 0 && (
                    <section className="attentionGroup" key={kind}>
                      <h3>
                        {label} <span className="meta">({notices.length})</span>
                      </h3>
                      <ul className="attentionList">
                        {notices.map((n, i) => (
                          <li key={i}>
                            <span>{n.title}</span>
                            <time
                              dateTime={n.dueAt}
                              className={
                                Date.parse(n.dueAt) < Date.now()
                                  ? 'attentionOverdue'
                                  : 'meta'
                              }
                            >
                              {formatDate(n.dueAt)}
                              {Date.parse(n.dueAt) < Date.now()
                                ? ' · Overdue'
                                : ''}
                            </time>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                )
              })}
            </SidePanel>
          )}
          {tab === 'bodies' && (
            <>
              <section className="stack">
                <div className="deskTools">
                  <input
                    className="input"
                    type="search"
                    aria-label="Search bodies and mandates"
                    placeholder="Search bodies or people"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <select
                    className="input"
                    aria-label="Body type"
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    <option value="">All body types</option>
                    {[...new Set(data.bodies.map((b) => b.kind))].map((v) => (
                      <option key={v} value={v}>
                        {v.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                  <select
                    className="input"
                    aria-label="Assignment status"
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                  >
                    <option value="">All mandates</option>
                    {[
                      ...new Set([
                        'active',
                        'upcoming',
                        'expired',
                        ...data.assignments.map((a) => a.status),
                      ]),
                    ].map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  {(search || kind || term) && (
                    <button
                      className="btn"
                      onClick={() => {
                        setSearch('')
                        setKind('')
                        setTerm('')
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
                <h2>Recorded bodies</h2>
                {!bodies.length && data.bodies.length > 0 && (
                  <p role="status">No matching bodies.</p>
                )}
                {!data.bodies.length && (
                  <p className="card">
                    No bodies have been recorded yet. A platform administrator
                    can add a verified working group, team or Council and record
                    its current assignments below.
                  </p>
                )}
                <div className="cardGrid">
                  {bodies.map((b) => (
                    <article className="card entityCard bodyRecord" key={b.id}>
                      <h3>{b.name}</h3>
                      <p className="meta">{b.kind.replaceAll('_', ' ')}</p>
                      <p>{b.description}</p>
                      <details>
                        <summary>Public information for review</summary>
                        <p className="platformProse">
                          {b.publicSummary || 'No public summary yet.'}
                        </p>
                      </details>
                      <p className="meta">
                        {b.publishedVersion === b.version
                          ? 'Public information is current'
                          : b.publishedVersion
                            ? 'Public information has unpublished changes'
                            : 'Not yet published'}
                      </p>
                      {data.canPublish && b.publishedVersion && (
                        <details className="platformDisclosure">
                          <summary>Withdraw public information</summary>
                          <form
                            className="platformForm"
                            onSubmit={submit((input) =>
                              post(`/bodies/${b.id}/withdraw-publication`, {
                                ...input,
                                version: b.version,
                              }),
                            )}
                          >
                            <Field
                              label="Reason to withdraw public information"
                              name="reason"
                              required
                            />
                            <button className="btn" disabled={busy}>
                              Withdraw public information
                            </button>
                          </form>
                        </details>
                      )}
                      <div className="rowGap">
                        {(b.canManage || data.canAdminister) && (
                          <button
                            className="btn btn-secondary"
                            onClick={() => {
                              openEditor()
                              setBody(b)
                            }}
                          >
                            Edit body
                          </button>
                        )}
                        {b.kind === 'working_group' && !b.canParticipate && (
                          <button
                            disabled={busy}
                            className="btn"
                            onClick={() =>
                              void run(() => post(`/bodies/${b.id}/join`))
                            }
                          >
                            Join working group
                          </button>
                        )}
                        {data.canPublish &&
                          b.publishedVersion !== b.version && (
                            <button
                              disabled={busy}
                              className="btn"
                              onClick={() =>
                                void run(() =>
                                  post(`/bodies/${b.id}/publish`, {
                                    version: b.version,
                                  }),
                                )
                              }
                            >
                              Publish reviewed information
                            </button>
                          )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
              {editorOpen && (data.canAdminister || body) && (
                <SidePanel
                  title={body ? `Edit ${body.name}` : 'Add a body'}
                  onClose={closeEditor}
                >
                  <Feedback error={failure} message="" />
                  <form
                    className="platformForm"
                    key={body?.id || 'new-body'}
                    onSubmit={submit((input) =>
                      body
                        ? patch(`/bodies/${body.id}`, {
                            ...input,
                            version: body.version,
                          })
                        : post('/bodies', input),
                    )}
                  >
                    <Field
                      label="Name"
                      name="name"
                      defaultValue={body?.name}
                      required
                    />
                    {!body && (
                      <Field
                        label="Identifier (for example policy-team)"
                        name="id"
                        required
                      />
                    )}
                    <Select
                      label="Type"
                      name="kind"
                      defaultValue={body?.kind || 'working_group'}
                    >
                      {BODY_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </Select>
                    <Text
                      label="Member description"
                      name="description"
                      defaultValue={body?.description}
                    />
                    <Text
                      label="Public summary for review"
                      name="publicSummary"
                      defaultValue={body?.publicSummary}
                      maxLength={3000}
                    />
                    <Field
                      label="Next information review"
                      name="reviewDueAt"
                      type="datetime-local"
                      defaultValue={localDate(body?.reviewDueAt || null)}
                    />
                    <button disabled={busy} className="btn btn-primary">
                      Save draft information
                    </button>
                    {body && (
                      <button
                        type="button"
                        className="btn"
                        onClick={closeEditor}
                      >
                        Cancel edit
                      </button>
                    )}
                  </form>
                </SidePanel>
              )}
              <section className="stack">
                <h2>Assignments and mandates</h2>
                <p className="meta">
                  Assignments have a scope, term and appointment evidence. A
                  coordination role does not itself authorise a policy decision.
                </p>
                <div className="mandateRows">
                  {!assignments.length && (
                    <p role="status">No matching assignments.</p>
                  )}
                  {assignments.map((a) => (
                    <article className="card mandateRow" key={a.id}>
                      <div>
                        <h3>{a.name}</h3>
                        <p>{a.roleLabel}</p>
                      </div>
                      <div>
                        <strong>{a.scopeName}</strong>
                        <p className="meta">
                          {a.scopeType.replaceAll('_', ' ')}
                        </p>
                      </div>
                      <div>
                        {formatDate(a.startsAt)}
                        <p className="meta">
                          {a.endsAt
                            ? 'Until ' + formatDate(a.endsAt)
                            : 'No end date'}
                        </p>
                      </div>
                      <strong className="mandateStatus" data-term={a.term}>
                        {a.term}
                      </strong>
                      {a.evidence && (
                        <details>
                          <summary>Appointment evidence</summary>
                          <p>{a.evidence}</p>
                        </details>
                      )}
                      {data.canAdminister && a.status === 'active' && (
                        <details className="platformDisclosure">
                          <summary>End this assignment</summary>
                          <form
                            className="platformForm"
                            onSubmit={submit((input) =>
                              post(`/assignments/${a.id}/revoke`, input),
                            )}
                          >
                            <Field
                              label="Reason for ending assignment"
                              name="reason"
                              required
                            />
                            <button
                              disabled={busy}
                              className="btn btn-secondary"
                            >
                              End assignment
                            </button>
                          </form>
                        </details>
                      )}
                    </article>
                  ))}
                </div>
              </section>
              {data.canAdminister && (
                <>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      setFailure('')
                      setAssignmentOpen(true)
                    }}
                  >
                    <Plus size={17} aria-hidden /> Record an assignment
                  </button>
                  {assignmentOpen && (
                    <SidePanel
                      title="Record an assignment"
                      onClose={closeEditor}
                    >
                      <Feedback error={failure} message="" />
                      <form
                        className="platformForm"
                        onSubmit={submit((input) =>
                          post('/assignments', input),
                        )}
                      >
                        <Select label="Person" name="accountId">
                          {data.people
                            .filter((p) => p.entityType === 'individual')
                            .map((p) => (
                              <option value={p.id} key={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </Select>
                        <label className="platformField">
                          Scope
                          <select
                            className="input"
                            name="scopeType"
                            aria-label="Scope"
                            value={scope}
                            onChange={(e) => setScope(e.target.value)}
                          >
                            <option value="body">Body</option>
                            <option value="team">
                              Responsibility or website access
                            </option>
                            <option value="working_group">
                              Existing working group
                            </option>
                          </select>
                        </label>
                        {scope === 'body' ? (
                          <label className="platformField">
                            Body
                            <select
                              className="input"
                              name="scopeId"
                              value={assignmentBody || data.bodies[0]?.id || ''}
                              onChange={(e) =>
                                setAssignmentBody(e.target.value)
                              }
                            >
                              {data.bodies.map((b) => (
                                <option value={b.id} key={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : scope === 'team' ? (
                          <Select label="Responsibility" name="scopeId">
                            {[
                              'membership_team',
                              'partnerships',
                              'content_editor',
                              'content_publisher',
                              'gys_policy_team',
                            ].map((r) => (
                              <option key={r} value={r}>
                                {TEAM_LABELS[r as keyof typeof TEAM_LABELS] ||
                                  r.replaceAll('_', ' ')}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Field
                            label="Existing working group identifier"
                            name="scopeId"
                            required
                          />
                        )}
                        <Select
                          label="Responsibility"
                          name="role"
                          key={`${scope}-${assignmentBody}`}
                        >
                          {(scope === 'body'
                            ? bodyRoles(
                                data.bodies.find(
                                  (b) =>
                                    b.id ===
                                    (assignmentBody || data.bodies[0]?.id),
                                )?.kind,
                              )
                            : scope === 'team'
                              ? ['member']
                              : ['contact', 'session_publisher']
                          ).map((r: string) => (
                            <option key={r} value={r}>
                              {ASSIGNMENT_LABELS[
                                r as keyof typeof ASSIGNMENT_LABELS
                              ] || r}
                            </option>
                          ))}
                        </Select>
                        <p className="meta">
                          Record an existing appointment and its evidence.
                          Website drafting and publishing permissions do not
                          create YOUNGO roles.
                        </p>
                        <Field
                          label="Starts"
                          name="startsAt"
                          type="datetime-local"
                          required
                        />
                        <Field
                          label="Ends"
                          name="endsAt"
                          type="datetime-local"
                          required
                        />
                        <Text
                          label="Appointment or selection evidence"
                          name="evidence"
                          required
                          maxLength={2000}
                        />
                        <button disabled={busy} className="btn btn-primary">
                          Record assignment
                        </button>
                      </form>
                    </SidePanel>
                  )}
                </>
              )}
            </>
          )}
          {tab === 'work' && (
            <>
              <section className="stack">
                <div
                  className="pillRow platformTaskFilters"
                  role="group"
                  aria-label="Task status"
                >
                  {(['active', 'completed', 'all'] as const).map((filter) => (
                    <FilterPill
                      type="button"
                      key={filter}
                      active={workFilter === filter}
                      icon={TASK_ICONS[filter]}
                      onClick={() => setWorkFilter(filter)}
                    >
                      {filter === 'active'
                        ? 'Active'
                        : filter === 'completed'
                          ? 'Completed'
                          : 'All tasks'}
                    </FilterPill>
                  ))}
                </div>
                {due.length > 0 && (
                  <p className="meta" role="status">
                    {due.length} with deadlines ·{' '}
                    {due.filter((t) => Date.parse(t.dueAt!) < now).length}{' '}
                    overdue · Earliest due {formatDate(due[0].dueAt)}
                  </p>
                )}
                {!visibleTasks.length && (
                  <p className="card">
                    {workFilter === 'completed'
                      ? 'No completed tasks yet.'
                      : workFilter === 'active'
                        ? 'No active tasks for you or your teams. Check completed tasks for past work.'
                        : 'No tasks for you or your teams yet.'}
                  </p>
                )}
                <div className="cardGrid">
                  {visibleTasks.map((t) => (
                    <article className="card entityCard" key={t.id}>
                      <h3>{t.title}</h3>
                      <p className="platformProse">{t.description}</p>
                      <div className="platformCardMeta meta">
                        <span>
                          <BodiesIcon size={16} aria-hidden />
                          {bodyName(t.bodyId)}
                        </span>
                        <span>
                          <UserIcon size={16} aria-hidden />
                          {t.ownerName || 'Unassigned'}
                        </span>
                        <span>
                          <DueIcon size={16} aria-hidden />
                          {formatDate(t.dueAt)}
                        </span>
                      </div>
                      <FilterChip
                        tone={t.status === 'done' ? 'accent' : 'neutral'}
                        icon={t.status === 'done' ? DoneIcon : ProgressIcon}
                      >
                        {TASK_LABELS[t.status]}
                      </FilterChip>
                      {t.decisionId && (
                        <A href={`/council/${t.decisionId}`}>Linked decision</A>
                      )}
                      {t.canEdit && (
                        <button
                          className="btn btn-secondary"
                          onClick={() => {
                            openEditor()
                            setTask(t)
                          }}
                        >
                          <Pencil size={16} aria-hidden /> Update task
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </section>
              {editorOpen && taskBodies.length > 0 && (
                <SidePanel
                  title={task ? 'Update task' : 'Add a task'}
                  onClose={closeEditor}
                >
                  <Feedback error={failure} message="" />
                  <form
                    className="platformForm"
                    key={task?.id || 'new-task'}
                    onSubmit={submit((input) =>
                      task
                        ? patch(`/tasks/${task.id}`, {
                            ...input,
                            version: task.version,
                          })
                        : post('/tasks', input),
                    )}
                  >
                    <Select
                      label="Body"
                      name="bodyId"
                      value={chosenBody}
                      onChange={(e) => setTaskBody(e.target.value)}
                    >
                      {(task
                        ? taskBodies.filter((b) => b.id === task.bodyId)
                        : taskBodies
                      ).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                    <Field
                      label="Title"
                      name="title"
                      defaultValue={task?.title}
                      required
                    />
                    <Text
                      label="Description and document links"
                      name="description"
                      defaultValue={task?.description}
                    />
                    <Select
                      key={`owner-${chosenBody}`}
                      label="Owner"
                      name="ownerId"
                      defaultValue={
                        task?.ownerId ||
                        (canLeaveUnassigned ? '' : owners[0]?.id)
                      }
                    >
                      {canLeaveUnassigned && (
                        <option value="">Unassigned</option>
                      )}
                      {task?.ownerId &&
                        !owners.some((p) => p.id === task.ownerId) && (
                          <option value={task.ownerId}>
                            {task.ownerName} (no current role)
                          </option>
                        )}
                      {owners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                    <Field
                      label="Due"
                      name="dueAt"
                      type="datetime-local"
                      defaultValue={localDate(task?.dueAt || null)}
                    />
                    <Select
                      label="Status"
                      name="status"
                      defaultValue={task?.status || 'open'}
                    >
                      {['open', 'in_progress', 'done'].map((s) => (
                        <option key={s} value={s}>
                          {s.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </Select>
                    <Select
                      label="Adopted decision"
                      name="decisionId"
                      defaultValue={task?.decisionId || ''}
                    >
                      <option value="">No linked decision</option>
                      {task?.decisionId &&
                        !data.decisions.some(
                          (d) => d.id === task.decisionId,
                        ) && (
                          <option value={task.decisionId}>
                            Keep the linked decision
                          </option>
                        )}
                      {data.decisions
                        .filter((d) => d.stage === 'adopted')
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title}
                          </option>
                        ))}
                    </Select>
                    <button disabled={busy} className="btn btn-primary">
                      Save task
                    </button>
                    {task && (
                      <button
                        type="button"
                        className="btn"
                        onClick={closeEditor}
                      >
                        Cancel edit
                      </button>
                    )}
                  </form>
                </SidePanel>
              )}
            </>
          )}
          {tab === 'decisions' && (
            <>
              <ReformDecisions />
              <section className="stack">
                <p className="meta">
                  Decision processes from every body are shown to all signed-in
                  members. You can take part only in processes of bodies you
                  belong to; others are read-only. Adopted decisions can be
                  reviewed for publication.
                </p>
                {!!data.decisions.length && (
                  <div className="deskTools">
                    <select
                      className="input"
                      aria-label="Decision stage"
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                    >
                      <option value="">All stages</option>
                      {[...new Set(data.decisions.map((d) => d.stage))].map(
                        (v) => (
                          <option key={v} value={v}>
                            {v.replaceAll('_', ' ')}
                          </option>
                        ),
                      )}
                    </select>
                    <span role="status">
                      {decisions.length} of {data.decisions.length} decisions
                    </span>
                  </div>
                )}
                {!data.decisions.length && (
                  <p className="card">
                    No proposals in your bodies yet.{' '}
                    {bodyOptions?.length
                      ? 'Use “Draft a proposal” to get started.'
                      : ''}
                  </p>
                )}
                <div className="cardGrid">
                  {decisions.map((d) => (
                    <article className="card entityCard" key={d.id}>
                      <h3>
                        <A href={`/council/${d.id}`}>{d.title}</A>
                      </h3>
                      <span className="chip chip-neutral">
                        {d.stage
                          .replaceAll('_', ' ')
                          .replace(/^./, (c) => c.toUpperCase())}
                      </span>
                      <div className="meta platformCardMeta">
                        <span>
                          <BodiesIcon size={16} aria-hidden />
                          {d.bodyName}
                        </span>
                        {d.deadlineAt && (
                          <span>
                            <DueIcon size={16} aria-hidden />
                            {formatDate(d.deadlineAt)}
                          </span>
                        )}
                      </div>
                      {data.canPublish && d.isPublic && (
                        <details className="platformDisclosure">
                          <summary>Withdraw public outcome</summary>
                          <form
                            className="platformForm"
                            onSubmit={submit((input) =>
                              post(`/decisions/${d.id}/withdraw-publication`, {
                                ...input,
                                version: d.version,
                              }),
                            )}
                          >
                            <Field
                              label="Reason to withdraw the public outcome"
                              name="reason"
                              required
                            />
                            <button className="btn" disabled={busy}>
                              Withdraw public outcome
                            </button>
                          </form>
                        </details>
                      )}
                      {data.canPublish &&
                        d.stage === 'adopted' &&
                        !d.isPublic && (
                          <button
                            disabled={busy}
                            className="btn"
                            onClick={() =>
                              void run(() =>
                                post(`/decisions/${d.id}/publish`, {
                                  version: d.version,
                                }),
                              )
                            }
                          >
                            Publish reviewed outcome
                          </button>
                        )}
                    </article>
                  ))}
                </div>
              </section>
              {editorOpen && bodyOptions?.length !== 0 && (
                <SidePanel title="Draft a proposal" onClose={closeEditor}>
                  <Feedback error={failure} message="" />
                  <form
                    className="platformForm"
                    onSubmit={submit((input) => post('/decisions', input))}
                  >
                    <Select label="Decision-making body" name="bodyId">
                      {bodyOptions}
                    </Select>
                    <Field label="Title" name="title" required />
                    <Text
                      label="Proposal text"
                      name="proposal"
                      required
                      maxLength={20000}
                    />
                    <Field
                      label="Policy version or document reference"
                      name="policyVersion"
                      defaultValue="YOUNGO Decision-Making Processes 2025"
                      required
                    />
                    <Select
                      label="Process"
                      name="process"
                      value={process}
                      onChange={(event) => setProcess(event.target.value)}
                    >
                      <option value="standard">
                        Standard: 5 days + 24 hours + 24 hours
                      </option>
                      <option value="snap">
                        Snap: half, quarter, quarter of available time
                      </option>
                    </Select>
                    {process === 'snap' && (
                      <>
                        <Field
                          label="Available hours for a snap process"
                          name="snapHours"
                          type="number"
                          defaultValue="24"
                        />
                        <Text
                          label="Urgency and extension request evidence (required for snap processes)"
                          name="urgencyReason"
                          maxLength={2000}
                        />
                      </>
                    )}
                    <button disabled={busy} className="btn btn-primary">
                      Save draft proposal
                    </button>
                  </form>
                </SidePanel>
              )}
            </>
          )}
          {tab === 'partnerships' && !data.canManagePartnerships && (
            <p className="card">
              Partner enquiries are available to the partnerships team.
            </p>
          )}
          {tab === 'partnerships' && data.canManagePartnerships && (
            <>
              <section className="stack">
                <h2>Partner enquiries</h2>
                <p className="meta">
                  Contact details and messages stay in this restricted queue. A
                  public partnership requires a published approving decision and
                  a reviewed summary.
                </p>
                {!data.enquiries.length && (
                  <p className="card">
                    No enquiries yet. The public contact page accepts new
                    enquiries.
                  </p>
                )}
                <div className="cardGrid">
                  {data.enquiries.map((e) => (
                    <article className="card entityCard" key={e.id}>
                      <h3>{e.organisation}</h3>
                      <p>
                        {e.contactName} · {e.email}
                      </p>
                      <p className="platformProse">{e.message}</p>
                      <p className="meta">
                        {e.status} · Follow up {formatDate(e.followUpAt)}
                      </p>
                      <button
                        className="btn"
                        onClick={() => {
                          openEditor()
                          setEnquiry(e)
                        }}
                      >
                        Manage enquiry
                      </button>
                    </article>
                  ))}
                </div>
              </section>
              {editorOpen && enquiry && (
                <SidePanel title={enquiry.organisation} onClose={closeEditor}>
                  <Feedback error={failure} message="" />
                  <form
                    className="platformForm"
                    key={enquiry.id}
                    onSubmit={submit((input) =>
                      patch(`/enquiries/${enquiry.id}`, {
                        ...input,
                        version: enquiry.version,
                      }),
                    )}
                  >
                    <Select
                      label="Status"
                      name="status"
                      defaultValue={enquiry.status}
                    >
                      {['new', 'in_progress', 'closed', 'approved'].map((s) => (
                        <option key={s} value={s}>
                          {s.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </Select>
                    <Select
                      label="Owner"
                      name="ownerId"
                      defaultValue={enquiry.ownerId || ''}
                    >
                      <option value="">Unassigned</option>
                      {data.people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                    <Field
                      label="Follow up"
                      name="followUpAt"
                      type="datetime-local"
                      defaultValue={localDate(enquiry.followUpAt)}
                    />
                    <Select
                      label="Published approving decision"
                      name="decisionId"
                      defaultValue={enquiry.decisionId || ''}
                    >
                      <option value="">Not approved yet</option>
                      {data.decisions
                        .filter((d) => d.stage === 'adopted' && d.isPublic)
                        .map((d) => (
                          <option value={d.id} key={d.id}>
                            {d.title}
                          </option>
                        ))}
                    </Select>
                    <Text
                      label="Public partnership summary"
                      name="publicSummary"
                      defaultValue={enquiry.publicSummary}
                      maxLength={3000}
                    />
                    <Field
                      label="Public organisation website"
                      name="website"
                      type="url"
                      defaultValue={enquiry.website}
                      maxLength={1000}
                    />
                    <button className="btn btn-primary" disabled={busy}>
                      Save enquiry
                    </button>
                    <button type="button" className="btn" onClick={closeEditor}>
                      Cancel
                    </button>
                  </form>
                </SidePanel>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
export function Decisions() {
  return <Platform initialTab="decisions" />
}
export function Work() {
  return <Platform initialTab="work" />
}
