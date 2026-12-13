import { Hono } from 'hono'
import type { AppEnv } from '../types/models'
import { setCookie } from 'hono/cookie'
import { AppError, ValidationError, errKey } from '../lib/errors'
import { LANG_COOKIE } from '../i18n'
import { currentUser, endLogin, hashPassword, requireUser, startLogin, verifyPassword } from '../lib/auth'
import { clientIp, hitRateLimit } from '../lib/security'
import { languageInput, loginInput, preferencesInput, PREFERENCES_MAX_BYTES, signupInput } from '../validation/schemas'

export const auth = new Hono<AppEnv>()

const parse = <T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } }, value: unknown): T => {
  const result = schema.safeParse(value)
  if (!result.success) throw new ValidationError(errKey(result.error.issues[0]?.message))
  return result.data
}

auth.post('/signup', async (c) => {
  await hitRateLimit(c.env.DB, 'signup', clientIp(c), 5, 'err.rate_limited')
  const input = parse(signupInput, await c.req.json().catch(() => ({})))
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email=?').bind(input.email).first()
  if (existing) throw new AppError('CONFLICT', 'err.email_taken', 409)
  const { hash, salt } = await hashPassword(input.password)
  const user = { id: crypto.randomUUID(), email: input.email, name: input.name }
  // the new account keeps the language the person signed up in
  await c.env.DB.prepare('INSERT INTO users (id,email,name,password_hash,password_salt,created_at,language) VALUES (?,?,?,?,?,?,?)')
    .bind(user.id, user.email, user.name, hash, salt, new Date().toISOString(), c.get('lang')).run()
  await startLogin(c, user.id)
  return c.json({ user }, 201)
})

auth.post('/login', async (c) => {
  const input = parse(loginInput, await c.req.json().catch(() => ({})))
  await hitRateLimit(c.env.DB, 'login_ip', clientIp(c), 20, 'err.login_rate')
  await hitRateLimit(c.env.DB, 'login', input.email, 10, 'err.login_rate')
  const row = await c.env.DB.prepare('SELECT id,email,name,password_hash,password_salt FROM users WHERE email=?').bind(input.email)
    .first<{ id: string; email: string; name: string; password_hash: string; password_salt: string }>()
  // Hash even when the email is unknown so both cases take the same time.
  const ok = row ? await verifyPassword(input.password, row.password_hash, row.password_salt) : (await hashPassword(input.password), false)
  if (!row || !ok) throw new AppError('UNAUTHORIZED', 'err.bad_login', 401)
  await startLogin(c, row.id)
  return c.json({ user: { id: row.id, email: row.email, name: row.name } })
})

auth.post('/logout', async (c) => {
  await endLogin(c)
  return c.body(null, 204)
})

auth.get('/me', async (c) => {
  const user = await currentUser(c)
  if (!user) throw new AppError('UNAUTHORIZED', 'err.login_required', 401)
  return c.json({ user })
})

// Reading & accessibility preferences. Logged out: 204 (the widget then keeps using this browser's copy).
auth.get('/preferences', async (c) => {
  const user = await currentUser(c)
  if (!user) return c.body(null, 204)
  const row = await c.env.DB.prepare('SELECT preferences, language FROM users WHERE id=?').bind(user.id).first<{ preferences: string | null; language: string | null }>()
  let preferences: Record<string, unknown> | null = null
  try { preferences = row?.preferences ? JSON.parse(row.preferences) : null } catch { preferences = null }
  // the brief setup's defaults (preferences.learner) have their own API (/api/learner); the reading widget never sees them
  if (preferences && typeof preferences === 'object') { const { learner: _learner, ...rest } = preferences; preferences = rest }
  if (row?.language) preferences = { ...(preferences ?? {}), lang: row.language }
  return c.json({ preferences })
})

auth.put('/preferences', requireUser, async (c) => {
  const raw = await c.req.text()
  if (raw.length > PREFERENCES_MAX_BYTES) throw new ValidationError('err.prefs_too_large')
  let body: unknown
  try { body = JSON.parse(raw) } catch { throw new ValidationError('err.invalid_request') }
  const { lang, ...preferences } = parse(preferencesInput, body)
  // the language lives in its own column so the reading-tools widget (which PUTs its whole object) never wipes it;
  // the brief setup's defaults (preferences.learner) are kept the same way
  const kept = await c.env.DB.prepare('SELECT preferences FROM users WHERE id=?').bind(c.get('user').id).first<{ preferences: string | null }>()
  let learner: unknown
  try { learner = kept?.preferences ? JSON.parse(kept.preferences)?.learner : undefined } catch { learner = undefined }
  await c.env.DB.prepare('UPDATE users SET preferences=? WHERE id=?').bind(JSON.stringify(learner ? { ...preferences, learner } : preferences), c.get('user').id).run()
  if (lang) await c.env.DB.prepare('UPDATE users SET language=? WHERE id=?').bind(lang, c.get('user').id).run()
  return c.json({ preferences: lang ? { ...preferences, lang } : preferences })
})

const safeNext = (value?: string) => (value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/')
const LANG_COOKIE_DAYS = 365

/* Switch the interface language: an HTML form post (switchers work without JS) or JSON.
   Remembered in a cookie on this browser, and on the account when logged in. */
auth.post('/language', async (c) => {
  const type = c.req.header('content-type') || ''
  const isForm = type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')
  const raw = isForm ? Object.fromEntries((await c.req.formData()).entries()) : await c.req.json().catch(() => ({}))
  const input = parse(languageInput, raw)
  setCookie(c, LANG_COOKIE, input.lang, { path: '/', sameSite: 'Lax', httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', maxAge: LANG_COOKIE_DAYS * 86_400 })
  const user = await currentUser(c)
  if (user) await c.env.DB.prepare('UPDATE users SET language=? WHERE id=?').bind(input.lang, user.id).run()
  if (isForm) return c.redirect(safeNext(input.next), 303)
  return c.json({ lang: input.lang, saved: !!user })
})
