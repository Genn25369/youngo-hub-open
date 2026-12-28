import { useState } from 'react'
import {
  GCT_DESKS,
  OPERATIONAL_ROLE_TEAMS,
  ROLE_KINDS,
} from '../../shared/representation.js'
import { WORKING_GROUPS } from '../../shared/workingGroups.js'

const OTHER_TEAM = '__other__'

export function RoleKindField({ kind, onChange }) {
  return (
    <label className="field">
      <span>Type of role</span>
      <select
        className="input"
        value={kind}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Choose a role type</option>
        {ROLE_KINDS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

function LiaisonTeamField({ bodySlug, bodyLabel, onSlug, onLabel }) {
  const known = OPERATIONAL_ROLE_TEAMS.find((team) => team.slug === bodySlug)
  const [other, setOther] = useState(
    () => !known && Boolean(bodySlug || bodyLabel),
  )
  const choice = other ? OTHER_TEAM : known ? known.slug : ''
  return (
    <>
      <label className="field">
        <span>Operational team</span>
        <select
          className="input"
          value={choice}
          onChange={(event) => {
            const value = event.target.value
            if (value === OTHER_TEAM) {
              setOther(true)
              onSlug('')
              onLabel('')
              return
            }
            setOther(false)
            const team = OPERATIONAL_ROLE_TEAMS.find(
              (item) => item.slug === value,
            )
            onSlug(team ? team.slug : '')
            onLabel(team ? team.label : '')
          }}
        >
          <option value="">Choose your team</option>
          {OPERATIONAL_ROLE_TEAMS.map((team) => (
            <option key={team.slug} value={team.slug}>
              {team.label}
            </option>
          ))}
          <option value={OTHER_TEAM}>Other</option>
        </select>
      </label>
      {other && (
        <label className="field">
          <span>Team name</span>
          <input
            className="input"
            value={bodyLabel}
            onChange={(event) => onLabel(event.target.value)}
          />
        </label>
      )}
    </>
  )
}

export function RoleBodyField({ kind, bodySlug, bodyLabel, onSlug, onLabel }) {
  if (kind === 'contact_point') {
    return (
      <label className="field">
        <span>Working group</span>
        <select
          className="input"
          value={bodySlug}
          onChange={(event) => onSlug(event.target.value)}
        >
          <option value="">Choose a working group</option>
          {WORKING_GROUPS.map((group) => (
            <option key={group.slug} value={group.slug}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
    )
  }
  if (kind === 'gct_member') {
    return (
      <label className="field">
        <span>Your GCT team</span>
        <select
          className="input"
          value={bodySlug}
          onChange={(event) => onSlug(event.target.value)}
        >
          <option value="">Choose your team</option>
          {GCT_DESKS.map((desk) => (
            <option key={desk.slug} value={desk.slug}>
              {desk.label}
            </option>
          ))}
        </select>
      </label>
    )
  }
  if (kind === 'council_representative' || kind === 'coordinator') {
    return (
      <p className="meta">
        {kind === 'council_representative' ? 'Council' : 'Coordination'}
      </p>
    )
  }
  if (kind === 'liaison') {
    return (
      <LiaisonTeamField
        bodySlug={bodySlug}
        bodyLabel={bodyLabel}
        onSlug={onSlug}
        onLabel={onLabel}
      />
    )
  }
  return null
}

export function bodyPayload(kind, bodySlug, bodyLabel) {
  if (kind === 'council_representative')
    return { bodySlug: 'council', bodyLabel: 'Council' }
  if (kind === 'coordinator')
    return { bodySlug: 'coordination', bodyLabel: 'Coordination' }
  return { bodySlug, bodyLabel }
}
