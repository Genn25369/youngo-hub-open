import type { PoolClient } from 'pg'
import type { SourceAssignment } from './shadow.ts'

export async function inventoryNegotiationReferences(
  client: Pick<PoolClient, 'query'>,
  assignments: SourceAssignment[],
) {
  const { rows: schema } = await client.query<{
    tracks: boolean
    projects: boolean
  }>(
    `SELECT to_regclass('negotiation_tracks') IS NOT NULL AS tracks,
      to_regclass('negotiation_submission_projects') IS NOT NULL AS projects`,
  )
  for (const [scopeType, table, available] of [
    ['negotiation_track', 'negotiation_tracks', schema[0].tracks],
    [
      'negotiation_project',
      'negotiation_submission_projects',
      schema[0].projects,
    ],
  ] as const) {
    const scoped = assignments.filter((row) => row.scope_type === scopeType)
    if (!available) {
      scoped.forEach((row) => {
        row.scope_reference = 'source_unavailable'
      })
    } else if (scoped.length) {
      // Table identifiers come exclusively from the fixed list above. Only
      // assigned IDs are tested; no restricted content or unassigned IDs load.
      const { rows } = await client.query<{
        scope_id: string
        present: boolean
      }>(
        `SELECT scope_id, EXISTS(SELECT 1 FROM ${table} WHERE id::text=scope_id) AS present FROM unnest($1::text[]) AS scope_id`,
        [scoped.map((row) => row.scope_id)],
      )
      const found = new Set(
        rows.filter((row) => row.present).map((row) => row.scope_id),
      )
      scoped.forEach((row) => {
        row.scope_reference = found.has(row.scope_id) ? 'exists' : 'missing'
      })
    }
  }
}
