import { Children } from 'react'
import { DestinationIcon } from '../../components/DestinationLink.jsx'
import {
  AGE_LABELS,
  ENTITY_LABELS,
  TRACK_LABELS,
  YOUTH_AFFILIATION_LABELS,
  formatDateOnly,
  yesNo,
} from './labels.js'

function ResponseField({ label, children }) {
  if (children == null || children === '') return null
  if (Array.isArray(children) && !children.length) return null
  return (
    <div className="membershipResponse">
      <dt>{label}</dt>
      <dd>{Array.isArray(children) ? children.join(', ') : children}</dd>
    </div>
  )
}

function ResponseGroup({ title, children }) {
  const items = Children.toArray(children)
  if (!items.length) return null
  return (
    <section className="membershipResponseGroup">
      <h3 className="membershipResponseGroupTitle">{title}</h3>
      <dl className="membershipResponseFields">{items}</dl>
    </section>
  )
}

export function SocialLinks({ links }) {
  if (!links?.length) return null
  return (
    <div className="membershipSocialLinks">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          className="membershipSocialLink"
          target="_blank"
          rel="noopener noreferrer"
        >
          <DestinationIcon url={link.href} size={15} />
          {link.host}
          <span className="srOnly"> (opens in a new tab)</span>
        </a>
      ))}
    </div>
  )
}

export function ApplicationResponses({ item, defaultOpen = true }) {
  const app = item.application || {}
  const isOrg = (app.entityType || item.entityType) === 'organization'
  const gender =
    app.gender === 'Other' && app.genderOther
      ? `Other — ${app.genderOther}`
      : app.gender
  const minorityGroups = [
    ...(app.minorityGroups || []),
    app.minorityOther ? `Other — ${app.minorityOther}` : null,
  ].filter(Boolean)
  return (
    <details className="membershipResponses" open={defaultOpen}>
      <summary>
        <span className="srOnly">{item.name}: </span>Registration answers
      </summary>
      <div className="membershipResponseList">
        <ResponseGroup title="Account">
          <ResponseField label="Account type">
            {ENTITY_LABELS[app.entityType || item.entityType] ||
              app.entityType ||
              item.entityType}
          </ResponseField>
          <ResponseField label="Membership track">
            {TRACK_LABELS[app.membershipTrack || item.membershipTrack] ||
              app.membershipTrack ||
              item.membershipTrack}
          </ResponseField>
          <ResponseField label="First name">
            {app.firstName || item.firstName}
          </ResponseField>
          <ResponseField label="Last name">
            {app.lastName || item.lastName}
          </ResponseField>
          <ResponseField label="Email">{app.email || item.email}</ResponseField>
        </ResponseGroup>
        {!isOrg && (
          <ResponseGroup title="Applicant details">
            <ResponseField label="Phone">{app.phone}</ResponseField>
            <ResponseField label="Gender">{gender}</ResponseField>
            <ResponseField label="Date of birth">
              {formatDateOnly(app.dateOfBirth)}
            </ResponseField>
            <ResponseField label="Age band">
              {AGE_LABELS[app.ageBand] || app.ageBand}
            </ResponseField>
          </ResponseGroup>
        )}
        {!isOrg && (
          <ResponseGroup title="Background">
            <ResponseField label="Identifies as part of a minority group">
              {yesNo(app.minorityIdentity)}
            </ResponseField>
            <ResponseField label="Minority groups">
              {minorityGroups}
            </ResponseField>
            <ResponseField label="Region (UN classifications)">
              {app.region}
            </ResponseField>
            <ResponseField label="Nationality">{app.nationality}</ResponseField>
            <ResponseField label="Country of residence">
              {app.countryOfResidence || item.country}
            </ResponseField>
            <ResponseField label="Why they want to join YOUNGO">
              {app.motivation}
            </ResponseField>
          </ResponseGroup>
        )}
        {app.under18 && (
          <ResponseGroup title="Guardian permission (under 18)">
            <ResponseField label="Guardian name">
              {app.guardianName}
            </ResponseField>
            <ResponseField label="Guardian email">
              {app.guardianEmail}
            </ResponseField>
            <ResponseField label="Guardian permission confirmed">
              {yesNo(app.guardianConsent)}
            </ResponseField>
          </ResponseGroup>
        )}
        {isOrg && (
          <ResponseGroup title="Organisation">
            <ResponseField label="Legal name">
              {app.organizationName || item.organizationName}
            </ResponseField>
            <ResponseField label="Organisation type">
              {app.organizationType}
            </ResponseField>
            <ResponseField label="UNFCCC admitted observer NGO">
              {yesNo(app.isUnfcccAdmitted)}
            </ResponseField>
            <ResponseField label="Youth affiliation within the UNFCCC">
              {YOUTH_AFFILIATION_LABELS[app.youthAffiliation] ||
                app.youthAffiliation}
            </ResponseField>
            <ResponseField label="Region where legally established">
              {app.region}
            </ResponseField>
            <ResponseField label="Country where legally established">
              {app.countryOfResidence || item.country}
            </ResponseField>
            <ResponseField label="Regions and/or countries of operation">
              {app.orgOperateIn}
            </ResponseField>
            <ResponseField label="Website">{app.orgWebsite}</ResponseField>
            <ResponseField label="Social media">{app.orgSocial}</ResponseField>
            <ResponseField label="Mission and activities">
              {app.orgMission}
            </ResponseField>
          </ResponseGroup>
        )}
        {(app.dcpName || app.dcpEmail || app.dcpPhone) && (
          <ResponseGroup title="UNFCCC Designated Contact Point">
            <ResponseField label="DCP full name">{app.dcpName}</ResponseField>
            <ResponseField label="DCP email">{app.dcpEmail}</ResponseField>
            <ResponseField label="DCP phone">{app.dcpPhone}</ResponseField>
          </ResponseGroup>
        )}
        {(app.ycpName || app.ycpEmail || app.ycpPhone) && (
          <ResponseGroup title="YOUNGO Contact Point">
            <ResponseField label="Contact Point full name">
              {app.ycpName}
            </ResponseField>
            <ResponseField label="Contact Point email">
              {app.ycpEmail}
            </ResponseField>
            <ResponseField label="Contact Point phone">
              {app.ycpPhone}
            </ResponseField>
          </ResponseGroup>
        )}
        {item.bio && (
          <ResponseGroup title="Short bio">
            <ResponseField label="Short bio">{item.bio}</ResponseField>
          </ResponseGroup>
        )}
        {!isOrg && (
          <ResponseGroup title="Accredited NGO membership">
            <ResponseField label="Member of an accredited NGO that is a member of YOUNGO">
              {yesNo(app.memberOfAccreditedNgo)}
            </ResponseField>
          </ResponseGroup>
        )}
        <ResponseGroup title="Agreements">
          <ResponseField label="Code of Conduct">
            {yesNo(app.acceptCodeOfConduct)}
          </ResponseField>
          <ResponseField label="Data Protection Policy">
            {yesNo(app.acceptDataProtection)}
          </ResponseField>
          <ResponseField label="YOUNGO Principles">
            {yesNo(app.acceptPrinciples)}
          </ResponseField>
          <ResponseField label="Conflict of Interest Policy">
            {yesNo(app.acceptCoiPolicy)}
          </ResponseField>
          <ResponseField label="Membership Policy version">
            {app.membershipPolicyVersion}
          </ResponseField>
          <ResponseField label="Privacy notice accepted">
            {yesNo(app.privacyConsent)}
          </ResponseField>
          <ResponseField label="Privacy notice version">
            {app.privacyNoticeVersion}
          </ResponseField>
          <ResponseField label="Conflict of interest declared">
            {yesNo(app.coiDeclared)}
          </ResponseField>
          <ResponseField label="Conflict of interest details">
            {app.coiDetails}
          </ResponseField>
        </ResponseGroup>
      </div>
    </details>
  )
}
