import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { logger } from 'hono/logger'
import { renderer } from './renderer'
import { api } from './routes/api'
import { safeError, ValidationError } from './lib/errors'
import type { Bindings } from './types/models'
import { Landing } from './landing'
import { Workspace } from './workspace'
import { Mark, IcArrow } from './brand'
import { Rings } from './components'

const app = new Hono<{ Bindings: Bindings }>()

app.use('*', secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'https:'],
    connectSrc: ["'self'"]
  },
  referrerPolicy: 'strict-origin-when-cross-origin'
}))
app.use('/api/*', logger())
app.use('/api/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)) {
    const origin = c.req.header('origin')
    if (origin && origin !== new URL(c.req.url).origin) throw new ValidationError('Cross-origin requests are not allowed.')
  }
  const address = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address))
  const bucket = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
  const windowStart = Math.floor(Date.now() / 60_000) * 60_000
  await c.env.DB.prepare(`INSERT INTO rate_limits (bucket,window_start,request_count) VALUES (?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET window_start=CASE WHEN window_start<? THEN ? ELSE window_start END,
    request_count=CASE WHEN window_start<? THEN 1 ELSE request_count+1 END`).bind(bucket, windowStart, windowStart, windowStart, windowStart).run()
  const rate = await c.env.DB.prepare('SELECT request_count FROM rate_limits WHERE bucket=?').bind(bucket).first<{ request_count: number }>()
  if ((rate?.request_count || 0) > 90) return c.json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute.', retryable: true } }, 429)
  await next()
})
app.use(renderer)
app.route('/api', api)
app.get('/api/health', (c) => c.json({ ok: true, service: 'edusion' }))

app.get('/', (c) =>
  (c as any).render(<Landing />, {
    css: ['/static/site.css?v=20260908'],
    js: ['/static/site.js?v=20260908']
  } as any)
)

app.get('/app', (c) =>
  (c as any).render(<Workspace />, {
    title: 'Workspace — Edusion',
    description: 'Add sources, create a knowledge brief, then flashcards, quiz, report, mind map and grounded chat.',
    css: ['/static/site.css?v=20260908', '/static/app.css?v=20260908'],
    js: ['/static/app.js?v=20260908']
  } as any)
)

app.onError((error, c) => {
  const safe = safeError(error)
  return c.json(safe.body, safe.status as any)
})

app.notFound((c) =>
  (c as any).render(
    <main class="nf" id="main">
      <div class="atmos" aria-hidden="true">
        <div class="atmos__wash"></div>
        <div class="atmos__grain"></div>
      </div>
      <Rings count={4} base={140} step={110} size={1000} />
      <div class="nf__inner">
        <Mark size={52} draw title="Edusion" />
        <h1>Nothing here to compress.</h1>
        <p>That page doesn't exist. The workspace does.</p>
        <a class="btn" href="/">
          Back to Edusion
          <IcArrow class="arrow" width="15" height="15" />
        </a>
        <code>404 · {c.req.path}</code>
      </div>
    </main>,
    { title: '404 — Edusion', css: ['/static/site.css', '/static/app.css'] } as any
  )
)

export default app
