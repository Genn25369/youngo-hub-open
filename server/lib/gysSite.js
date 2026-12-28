import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isGysPublicHost, statementForDisplay } from '../../shared/gysPage.js'
import { getPublicGys } from './gysPublic.js'
import { renderGysSiteHome } from './gysSitePage.js'

const root = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../public/gys-site',
)
const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

const FILES = new Map([
  ['/cop31.html', 'cop31.html'],
  ['/cop31.css', 'cop31.css'],
  ['/cop31-layout.css', 'cop31-layout.css'],
  ['/gys-home.css', 'gys-home.css'],
  ['/favicon.ico', 'favicon.ico'],
  ['/assets/mark.webp', 'assets/mark.webp'],
])

function sendFile(res, urlPath) {
  const pathname = urlPath.split('?')[0]
  const rel = FILES.get(pathname)
  if (!rel) return false
  const full = path.join(root, rel)
  if (!full.startsWith(root)) return false
  if (!fs.existsSync(full)) return false
  const ext = path.extname(full).toLowerCase()
  const hashed = pathname.includes('?v=')
  res.set({
    'content-type': types[ext] || 'application/octet-stream',
    'cache-control': hashed
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
  })
  res.sendFile(full)
  return true
}

export function gysSiteHandler() {
  return async (req, res, next) => {
    if (!isGysPublicHost(req.headers.host)) return next()
    if (req.path.startsWith('/api') || req.path === '/healthz') return next()
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res
        .status(405)
        .type('text/plain; charset=utf-8')
        .send('method not allowed\n')
      return
    }
    const pathname = (req.path || '/').split('?')[0]
    if (pathname === '/' || pathname === '/index.html') {
      try {
        const html = renderGysSiteHome(
          statementForDisplay(await getPublicGys()),
        )
        res.set({
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=60, stale-while-revalidate=300',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'strict-origin-when-cross-origin',
        })
        res.send(html)
      } catch (error) {
        next(error)
      }
      return
    }
    if (sendFile(res, pathname)) return
    res.status(404).type('text/plain; charset=utf-8').send('not found\n')
  }
}
