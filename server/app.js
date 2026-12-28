import express from 'express'
import { platformRouter } from './modules/platform/routes.ts'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicRouter } from './routes/public.js'
import { icsRouter } from './routes/ics.js'
import { authRouter } from './routes/auth.js'
import { memberRouter } from './routes/member/index.js'
import { intelligenceRouter } from './routes/intelligence.js'
import { pushRouter } from './routes/push.js'
import { notificationRouter } from './routes/notifications.js'
import { negotiationRouter } from './routes/negotiations.js'
import { consultationRouter } from './routes/consultation.js'
import { agentGatewayRouter } from './routes/agentGateway.js'
import { agentBriefingsRouter } from './routes/agentBriefings.js'
import { appOrigin } from './lib/config.js'
import { requestSecurity } from './lib/security.js'
import { refreshWgSettings } from './lib/store.js'
import { createErrorMonitor } from './lib/errorMonitoring.js'
import { gysSiteHandler } from './lib/gysSite.js'
import { posterHandler } from './lib/media.js'
import { countActions } from './lib/usage.js'

const CONSULTATION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const here = path.dirname(fileURLToPath(import.meta.url))
const defaultDist = path.join(here, '../dist')
const CANONICAL_ORIGIN = 'https://youngohub.org'

function canonicalPathFor(pathname) {
  const raw = String(pathname || '/').split('?')[0]
  const pathOnly = raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw
  if (pathOnly === '/') return '/'
  if (
    pathOnly === '/privacy' ||
    pathOnly === '/join' ||
    pathOnly === '/signin' ||
    pathOnly === '/reset-password' ||
    pathOnly === '/negotiations' ||
    pathOnly === '/about' ||
    pathOnly.startsWith('/about/')
  ) {
    return pathOnly
  }
  return null
}

function applyCanonical(html, pathname) {
  const canonicalPath = canonicalPathFor(pathname)
  if (canonicalPath === '/') return html
  if (!canonicalPath) {
    return html
      .replace(/\r?\n\s*<link rel="canonical" href="[^"]*"\s*\/>/, '')
      .replace(/\r?\n\s*<meta property="og:url" content="[^"]*"\s*\/>/, '')
  }
  const url = `${CANONICAL_ORIGIN}${canonicalPath}`
  return html
    .replace(
      /<link rel="canonical" href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${url}" />`,
    )
    .replace(
      /<meta property="og:url" content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${url}" />`,
    )
}

// Express recognises an error handler by its four-argument signature.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'invalid_json',
        message: 'Request body must contain valid JSON.',
      },
    })
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'payload_too_large',
        message: 'Request body is too large.',
      },
    })
  }

  return res.status(500).json({
    error: {
      code: 'server_error',
      message: 'Something went wrong. Please try again.',
    },
  })
}

export function createApp({
  env = process.env,
  dist = defaultDist,
  errorSink,
} = {}) {
  refreshWgSettings().catch(() => {})
  const app = express()

  app.disable('x-powered-by')
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1)
  app.use(requestSecurity)
  // Credentialed CORS is granted to named origins only. Reflecting whatever
  // Origin arrives would let any site call this API with the caller's cookie.
  app.use(
    cors({
      origin: env.APP_ORIGIN
        ? [appOrigin(env)]
        : ['http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '256kb' }))

  if (env.READ_ONLY_PREVIEW === '1') {
    app.use((req, res, next) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
      if (
        req.method === 'POST' &&
        req.path === '/api/consultation/contributions'
      ) {
        if (env.DATABASE_URL) return next()
        return res.status(503).json({
          error: {
            code: 'consultation_storage_unavailable',
            message:
              'Contributions are unavailable until this preview has durable database storage.',
          },
        })
      }
      return res.status(503).json({
        error: {
          code: 'consultation_preview_read_only',
          message:
            'This consultation preview is read-only. Member accounts and publishing will open after the preview database is connected.',
        },
      })
    })
  }

  app.get('/healthz', (req, res) => {
    res.json({
      ok: true,
      db: env.DATABASE_URL ? 'postgres' : 'fixtures',
      version: '0.1.0',
    })
  })

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET') {
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
    }
    next()
  })
  app.use('/api', countActions())
  app.use('/api/agent/v1', agentGatewayRouter)
  app.use('/api/agent/v1/briefings', agentBriefingsRouter)
  app.use('/api/platform', platformRouter)
  app.use('/api/auth', authRouter)
  app.use('/api/member', memberRouter)
  app.use('/api/intelligence', intelligenceRouter)
  app.use('/api/push', pushRouter)
  app.use('/api/notifications', notificationRouter)
  app.use('/api/negotiations', negotiationRouter)
  app.use('/api/consultation', consultationRouter)
  app.use('/api', publicRouter)
  app.use('/ics', icsRouter)
  app.get('/media/posters/:file', posterHandler())
  app.use(gysSiteHandler())

  const sendConsultationFile = (file) => (req, res, next) => {
    res.set('Content-Security-Policy', CONSULTATION_CSP)
    res.set('Cache-Control', 'no-store')
    res.sendFile(file, { root: path.join(dist, 'consultation') }, (err) =>
      err ? next() : undefined,
    )
  }
  app.get(
    ['/consultation', '/consultation/'],
    sendConsultationFile('index.html'),
  )
  app.get(
    ['/consultation/recap', '/consultation/recap/'],
    sendConsultationFile('recap.html'),
  )

  // Crawlers must receive the real files. The SPA fallback below would
  // otherwise answer these paths with index.html and status 200.
  const crawlFiles = {
    '/robots.txt': 'text/plain; charset=utf-8',
    '/sitemap.xml': 'text/xml; charset=utf-8',
  }
  app.get(Object.keys(crawlFiles), (req, res) => {
    const file = req.path.slice(1)
    res.sendFile(
      file,
      { root: dist, headers: { 'Content-Type': crawlFiles[req.path] } },
      (err) => {
        if (!err || res.headersSent) return
        res.status(404).type('text/plain; charset=utf-8').send('Not found')
      },
    )
  })

  // Asset directories must not redirect application routes such as /mail.
  app.use(express.static(dist, { redirect: false }))
  // A release replaces the built files. A tab opened before it may ask for one
  // that is gone; answering with the app page would hide the failure and let
  // browsers cache HTML under a script's address.
  // Same for brand images and icons: a missing file must be a 404, not the
  // app page with status 200, which the service worker would cache as the image.
  app.use(['/brand', '/icons'], (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.status(404).type('text/plain; charset=utf-8').send('Not found')
  })
  app.use('/assets', (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.status(404).type('text/plain; charset=utf-8').send('Not found')
  })
  let spaHtml
  app.get(
    /^\/(?!api|ics|og|media\/|healthz|consultation|robots\.txt|sitemap\.xml).*/,
    (req, res, next) => {
      try {
        if (spaHtml === undefined) {
          spaHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
        }
      } catch (err) {
        return next(err)
      }
      res.type('html').send(applyCanonical(spaHtml, req.path))
    },
  )

  const monitorError = createErrorMonitor({
    // On in production unless switched off with ERROR_MONITORING=0.
    enabled: env.ERROR_MONITORING
      ? env.ERROR_MONITORING === '1'
      : env.NODE_ENV === 'production',
    sink: errorSink,
  })
  app.use((error, req, res, next) => {
    monitorError(error, req)
    errorHandler(error, req, res, next)
  })
  return app
}
