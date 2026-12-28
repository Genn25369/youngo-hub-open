import {
  TEAM_LABELS,
  ASSIGNMENT_LABELS,
  WEBSITE_PERMISSIONS,
} from '../../shared/responsibilities.js'
import { useAccount } from '../lib/accountContext.jsx'
import { useApi } from '../lib/api.js'
import { A, PageHeader, Section } from '../components/ui.jsx'
import { OrgAffiliation } from '../components/OrgAffiliation.jsx'
import { MyFeedback } from '../components/MyFeedback.jsx'
import { MyTaskforces } from '../components/MyTaskforces.jsx'
import { MemberProfileEditor } from '../components/MemberProfileEditor.jsx'
import { ProfileChecklist } from '../components/ProfileChecklist.jsx'
import { ChangePasswordForm } from '../components/ChangePasswordForm.jsx'
import { NotificationSettings } from '../components/NotificationSettings.jsx'
import { EmailNotificationSettings } from '../components/EmailNotificationSettings.jsx'
import { workingGroupLabel } from '../../shared/workingGroups.js'
import {
  TbUserCircle as ProfileIcon,
  TbKey as Key,
  TbArrowUpRight as ArrowUpRight,
  TbBook2 as BookOpenCheck,
  TbSchool as GraduationCap,
  TbLibrary as Library,
  TbLock as LockKeyhole,
  TbUsers as Users,
} from 'react-icons/tb'

const ROLE_LABELS = {
  admin: 'Administrator',
  focal_point: 'Global Focal Point',
  ngo_admin: 'Organisation administrator',
  member: 'Member',
}

export function Profile() {
  const { account } = useAccount()
  const profileQuery = useApi('/member/profile', [account?.id])
  const access = account?.access || {}
  const permissions = access.teamRoles || account?.teamRoles || []
  const teamRoles = permissions.filter(
    (role) => !WEBSITE_PERMISSIONS.includes(role),
  )
  const websitePermissions = permissions.filter((role) =>
    WEBSITE_PERMISSIONS.includes(role),
  )
  const wgAssignments = access.wgAssignments || []

  return (
    <div className="stack profilePage">
      <PageHeader
        icon={ProfileIcon}
        title="Profile"
        action={
          <A href="/account/agent" className="btn btn-secondary btn-sm">
            <Key size={18} aria-hidden />
            Connect an agent
            <ArrowUpRight size={16} aria-hidden />
          </A>
        }
      />
      <MemberProfileEditor
        query={profileQuery}
        account={account}
        roleLabel={ROLE_LABELS[account?.role] || account?.role}
      />
      <ProfileChecklist />
      <EmailNotificationSettings key={account?.id} />
      <div className="profileGrid">
        <NotificationSettings />
        <OrgAffiliation />
      </div>

      <details className="card profilePassword">
        <summary>Change your password</summary>
        <ChangePasswordForm
          intro={
            <p className="meta">
              Other devices are signed out, and any agent keys you made stop
              working.
            </p>
          }
        />
      </details>

      <MyFeedback compact />

      <MyTaskforces />

      {(teamRoles.length > 0 ||
        websitePermissions.length > 0 ||
        wgAssignments.length > 0) && (
        <Section label="Your participation">
          <div className="grid2">
            {teamRoles.length > 0 && (
              <div className="card cardTight">
                <h3>Teams</h3>
                <ul className="profileList">
                  {teamRoles.map((role) => (
                    <li key={role}>{TEAM_LABELS[role] || role}</li>
                  ))}
                </ul>
              </div>
            )}
            {websitePermissions.length > 0 && (
              <div className="card cardTight">
                <h3>Website permissions</h3>
                <ul className="profileList">
                  {websitePermissions.map((role) => (
                    <li key={role}>{TEAM_LABELS[role]}</li>
                  ))}
                </ul>
                <p className="meta">
                  These permissions do not appoint a YOUNGO mandate holder.
                </p>
              </div>
            )}
            {wgAssignments.length > 0 && (
              <div className="card cardTight">
                <h3>Working-group roles</h3>
                <ul className="profileList">
                  {wgAssignments.map((assignment) => (
                    <li
                      key={`${assignment.wgSlug}-${ASSIGNMENT_LABELS[assignment.role] || 'Member'}`}
                    >
                      <A
                        href={`/groups/${assignment.wgSlug}`}
                        className="inlineLink"
                      >
                        {assignment.wgName ||
                          workingGroupLabel(assignment.wgSlug)}
                      </A>{' '}
                      · {ASSIGNMENT_LABELS[assignment.role] || 'Member'}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Section>
      )}

      <Section label="Start here">
        <div className="profileLinks">
          <A href="/onboarding" className="card profileLink">
            <BookOpenCheck size={21} aria-hidden />
            <span>
              <strong>Onboarding guide</strong>
              <small>How the Hub and YOUNGO membership work</small>
            </span>
          </A>
          <A href="/onboarding/course" className="card profileLink">
            <GraduationCap size={21} aria-hidden />
            <span>
              <strong>Membership course</strong>
              <small>Review the course whenever you need it</small>
            </span>
          </A>
          <A href="/library" className="card profileLink">
            <Library size={21} aria-hidden />
            <span>
              <strong>Resource library</strong>
              <small>Guides, policies, and practical materials</small>
            </span>
          </A>
          <A href="/policies" className="card profileLink">
            <Library size={21} aria-hidden />
            <span>
              <strong>YOUNGO Policies &amp; Guidelines</strong>
              <small>Official policies, mandates and translations</small>
            </span>
          </A>
          <A href="/groups" className="card profileLink">
            <Users size={21} aria-hidden />
            <span>
              <strong>Working groups</strong>
              <small>Find a group and complete its onboarding</small>
            </span>
          </A>
          <A href="/privacy" className="card profileLink">
            <LockKeyhole size={21} aria-hidden />
            <span>
              <strong>Privacy notice</strong>
              <small>What the Hub stores and who can see it</small>
            </span>
          </A>
        </div>
      </Section>
    </div>
  )
}
