import { getPool } from './db.js'
import { listContentPublications } from './contentWorkflow.js'
import {
  PUBLIC_PAGE_DEFAULTS,
  PUBLIC_PAGE_KEYS,
  publicPageDocument,
} from '../../shared/publicPages.js'

export async function getPublicPage(slug) {
  if (!PUBLIC_PAGE_KEYS.includes(slug)) return null
  const pool = getPool()
  const publication = pool
    ? (
        await pool.query(
          "SELECT payload,revision_id,status,published_at FROM hub_content_publications WHERE content_type='page' AND content_key=$1",
          [slug],
        )
      ).rows[0]
    : (await listContentPublications()).find(
        (item) => item.contentType === 'page' && item.contentKey === slug,
      )
  if (!publication)
    return {
      state: 'baseline',
      revisionId: null,
      publishedAt: null,
      document: publicPageDocument(PUBLIC_PAGE_DEFAULTS[slug]),
    }
  if (publication.status === 'unpublished')
    return {
      state: 'unpublished',
      revisionId: null,
      publishedAt: null,
      document: null,
    }
  return {
    state: 'published',
    revisionId: publication.revision_id ?? publication.revisionId,
    publishedAt: publication.published_at ?? publication.publishedAt,
    document: publicPageDocument(publication.payload),
  }
}
