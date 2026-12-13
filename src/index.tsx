import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { logger } from 'hono/logger'
import { renderer } from './renderer'
import { api } from './routes/api'
import { safeError } from './lib/errors'
import { assertSameOrigin, clientIp, hitRateLimit } from './lib/security'
import { auth } from './routes/auth'
import { study } from './routes/study'
import { notes } from './routes/notes'
import { learner } from './routes/learner'
import { currentUser } from './lib/auth'
import type { AppEnv } from './types/models'
import { Landing } from './landing'
import { Workspace } from './workspace'
import { AuthPage } from './auth-page'
import { Mark, IcArrow } from './brand'
import { Rings } from './components'
import { requestLang } from './i18n/server'
import { t, type Lang } from './i18n'
import type { Context } from 'hono'

const app = new Hono<AppEnv>()

app.use('*', secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'https:'],
    connectSrc: ["'self'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"]
  },
  referrerPolicy: 'strict-origin-when-cross-origin'
}))
// request language (cookie → Accept-Language → en); currentUser() refines it with the account's saved language
app.use('*', async (c, next) => {
  const { lang, fromCookie } = requestLang(c)
  c.set('lang', lang)
  c.set('langFromCookie', fromCookie)
  await next()
})
app.use('/api/*', logger())
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  assertSameOrigin(c)
  await hitRateLimit(c.env.DB, 'api', clientIp(c), 90, 'err.rate_limited')
  await next()
})
app.use(renderer)
app.get('/api/health', (c) => c.json({ ok: true, service: 'edusion' }))
app.route('/api/auth', auth)
app.route('/api/study', study)
app.route('/api', notes) // My notes: /api/sessions/:id/notes, before the general API
app.route('/api', learner) // brief setup: /api/learner, /api/sessions/:id/learner
app.route('/api', api)

// Only allow redirects back into this site after login.
const safeNext = (value?: string) => (value && value.startsWith('/') && !value.startsWith('//') ? value : '/app')
const authAssets = { css: ['/static/site.css?v=20261005f', '/static/app.css?v=20261005f', '/static/auth.css?v=20261005f', '/static/ios.css?v=20261005f'], js: ['/static/auth.js?v=20261005f'], i18n: ['auth'] }
const L = (c: Context<AppEnv>): Lang => c.get('lang')
// pages that don't otherwise look up the user still honour the account's saved language
const withAccountLang = async (c: Context<AppEnv>) => { if (!c.get('langFromCookie')) await currentUser(c) }

app.get('/login', async (c) => {
  const next = safeNext(c.req.query('next'))
  if (await currentUser(c)) return c.redirect(next)
  return (c as any).render(<AuthPage mode="login" next={next} />, { title: t(L(c), 'meta.title_login'), ...authAssets } as any)
})

app.get('/signup', async (c) => {
  const next = safeNext(c.req.query('next'))
  if (await currentUser(c)) return c.redirect(next)
  return (c as any).render(<AuthPage mode="signup" next={next} />, { title: t(L(c), 'meta.title_signup'), ...authAssets } as any)
})

app.get('/', async (c) => {
  await withAccountLang(c)
  return (c as any).render(<Landing />, {
    css: ['/static/site.css?v=20261005f'],
    js: ['/static/site.js?v=20261005f'],
    i18n: ['site']
  } as any)
})

app.get('/app', async (c) => {
  const user = await currentUser(c)
  if (!user) return c.redirect('/login?next=/app')
  return (c as any).render(<Workspace user={user} />, {
    title: t(L(c), 'meta.title_app'),
    description: t(L(c), 'meta.desc_app'),
    css: ['/static/site.css?v=20261005f', '/static/app.css?v=20261005f', '/static/auth.css?v=20261005f', '/static/ios.css?v=20261005f', '/static/study.css?v=20261005f', '/static/notes.css?v=20261005f', '/static/setup.css?v=20261005f'],
    js: ['/static/md.js?v=20261005f', '/static/study.js?v=20261005f', '/static/setup.js?v=20261005f', '/static/app.js?v=20261005f', '/static/notes.js?v=20261005f'],
    i18n: ['app', 'mynotes', 'setup'],
    devaFont: true
  } as any)
})

app.onError((error, c) => {
  const safe = safeError(error, c.get('lang'))
  return c.json(safe.body, safe.status as any)
})

app.notFound(async (c) => {
  await withAccountLang(c)
  const tr = (k: Parameters<typeof t>[1]) => t(L(c), k)
  return (c as any).render(
    <main class="nf" id="main">
      <div class="atmos" aria-hidden="true">
        <div class="atmos__wash"></div>
        <div class="atmos__grain"></div>
      </div>
      <Rings count={4} base={140} step={110} size={1000} />
      <div class="nf__inner">
        <Mark size={52} draw title="Edusion" />
        <h1>{tr('nf.h')}</h1>
        <p>{tr('nf.p')}</p>
        <a class="btn" href="/">
          {tr('nf.back')}
          <IcArrow class="arrow" width="15" height="15" />
        </a>
        <code>404 · {c.req.path}</code>
      </div>
    </main>,
    { title: tr('meta.title_404'), css: ['/static/site.css?v=20261005f', '/static/app.css?v=20261005f'] } as any
  )
})

export default app
