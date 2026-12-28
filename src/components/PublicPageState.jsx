import { Empty, ErrorCard, Skeletons } from './ui.jsx'

export function PublicPageState({ query, children }) {
  if (query.loading)
    return (
      <>
        <p role="status">Loading public page…</p>
        <Skeletons n={3} />
      </>
    )
  if (query.error)
    return <ErrorCard message={query.error} onRetry={query.retry} />
  if (query.data.state === 'unpublished')
    return (
      <Empty
        title="Page temporarily unpublished"
        body="This page is awaiting a reviewed update."
      />
    )
  return children(query.data.document)
}

export function PublicPageCredits({ document }) {
  return (
    <p className="meta">Source credits: {document.sourceCredits.join('; ')}</p>
  )
}
