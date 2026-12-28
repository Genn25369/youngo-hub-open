#!/usr/bin/env node
/**
 * Fetch public climatecoy.com pages into a reviewable markdown draft.
 * Does not write Hub fixtures. Does not store personal phones/emails.
 *
 * Usage:
 *   node scripts/content/fetch-climatecoy.mjs
 *   node scripts/content/fetch-climatecoy.mjs --out /tmp/climatecoy-draft.md
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PAGES = [
  { id: 'home', url: 'https://climatecoy.com/' },
  { id: 'about', url: 'https://climatecoy.com/about' },
  { id: 'lcoy', url: 'https://climatecoy.com/lcoy' },
  { id: 'rcoy', url: 'https://climatecoy.com/rcoy' },
  { id: 'gys', url: 'https://climatecoy.com/gys' },
  { id: 'coy21', url: 'https://climatecoy.com/history/coy21' },
]

const PERSONAL_CONTACT =
  /(?:\+?\d[\d\s().-]{7,}\d)|(?:[a-z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail|icloud|proton)\.[a-z.]+)/gi

function stripPersonalContacts(text) {
  return String(text || '')
    .replace(PERSONAL_CONTACT, '[redacted-personal-contact]')
    .replace(/\r\n/g, '\n')
}

function htmlToText(html) {
  return stripPersonalContacts(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchPage(page) {
  const response = await fetch(page.url, {
    headers: { 'user-agent': 'YOUNGO-Hub-content-refresh/1.0' },
  })
  if (!response.ok) {
    return {
      ...page,
      ok: false,
      status: response.status,
      text: '',
    }
  }
  const html = await response.text()
  return {
    ...page,
    ok: true,
    status: response.status,
    text: htmlToText(html).slice(0, 12000),
  }
}

function renderDraft(results) {
  const fetchedAt = new Date().toISOString()
  const blocks = results
    .map((page) => {
      if (!page.ok) {
        return `## ${page.id}\n\nFetch failed: HTTP ${page.status} for ${page.url}\n`
      }
      return `## ${page.id}\n\nSource: ${page.url}\n\n${page.text}\n`
    })
    .join('\n')

  return `# climatecoy.com fetch draft

Fetched at ${fetchedAt}. Untrusted external HTML reduced to text. Personal-looking phones and consumer emails were redacted.

Review before any Hub fixture or announcement update. Do not copy COY20 headline statistics as COY21 facts. Venue, accreditation, and programme may still be finalising.

${blocks}
`
}

async function main() {
  const outFlag = process.argv.indexOf('--out')
  const outPath =
    outFlag >= 0 && process.argv[outFlag + 1]
      ? path.resolve(process.argv[outFlag + 1])
      : path.join(
          path.dirname(fileURLToPath(import.meta.url)),
          '../../var/climatecoy-fetch-draft.md',
        )

  const results = []
  for (const page of PAGES) {
    results.push(await fetchPage(page))
  }
  const draft = renderDraft(results)
  await writeFile(outPath, draft, 'utf8')
  const ok = results.filter((page) => page.ok).length
  console.log(
    JSON.stringify({
      event: 'climatecoy_fetch_draft',
      out: outPath,
      ok,
      failed: results.length - ok,
      pages: results.map((page) => ({
        id: page.id,
        status: page.status,
        ok: page.ok,
      })),
    }),
  )
}

main().catch((error) => {
  console.error(error.message || error)
  process.exitCode = 1
})
