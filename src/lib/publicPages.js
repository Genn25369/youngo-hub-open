import { useApi } from './api.js'
import { validatePublicPage } from '../../shared/publicPages.js'

export function usePublicPage(slug) {
  const query = useApi(`/pages/${slug}`, [], { publicRead: true })
  const valid =
    query.data &&
    ['baseline', 'published', 'unpublished'].includes(query.data.state) &&
    (query.data.state === 'unpublished'
      ? query.data.document === null
      : query.data.document?.slug === slug &&
        validatePublicPage(query.data.document).ok)
  return {
    ...query,
    error:
      query.error ||
      (!query.loading && !valid
        ? 'Could not load complete page content. Please retry.'
        : null),
  }
}
