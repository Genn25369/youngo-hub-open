import { useEffect } from 'react'

const SITE = 'YOUNGO Hub'

/** The browser tab name for a page heading. */
export function tabTitle(heading) {
  const text = String(heading || '')
    .replace(/\s+/g, ' ')
    .trim()
  return text ? `${text} · ${SITE}` : SITE
}

/**
 * Names the tab after the page's own heading, so tabs, history and bookmarks
 * can be told apart and screen readers hear the new page. It watches the page
 * because many headings only arrive with their data. Home keeps the plain name.
 */
export function usePageTitle(path, enabled) {
  useEffect(() => {
    if (!enabled) return undefined
    const main = document.getElementById('main-content')
    const update = () => {
      const heading = path === '/' ? '' : main.querySelector('h1')?.textContent
      const title = tabTitle(heading)
      if (document.title !== title) document.title = title
    }
    update()
    const changes = new MutationObserver(update)
    changes.observe(main, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return () => {
      changes.disconnect()
      document.title = SITE
    }
  }, [path, enabled])
}
