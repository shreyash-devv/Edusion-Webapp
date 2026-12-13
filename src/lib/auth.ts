import type { Context, MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { AppError } from './errors'
import { isLang } from '../i18n'
import type { AppEnv, AuthUser } from '../types/models'

export const AUTH_COOKIE = 'edusion_auth'
const LOGIN_DAYS = 30
// Cloudflare Workers caps PBKDF2 at 100,000 iterations.
const PBKDF2_ITERATIONS = 100_000

const encoder = new TextEncoder()
const toHex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const fromHex = (hex: string) => new Uint8Array(hex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) ?? [])

export async function sha256Hex(value: string) {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

export async function hashPassword(password: string, saltHex = toHex(crypto.getRandomValues(new Uint8Array(16)))) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: PBKDF2_ITERATIONS }, key, 256)
  return { hash: toHex(bits), salt: saltHex }
}

export async function verifyPassword(password: string, hashHex: string, saltHex: string) {
  const { hash } = await hashPassword(password, saltHex)
  if (hash.length !== hashHex.length) return false
  let diff = 0
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ hashHex.charCodeAt(i)
  return diff === 0
}

export async function startLogin(c: Context<AppEnv>, userId: string) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const now = new Date()
  const expires = new Date(now.getTime() + LOGIN_DAYS * 86_400_000)
  await c.env.DB.prepare('DELETE FROM auth_sessions WHERE user_id=? AND expires_at<?').bind(userId, now.toISOString()).run()
  await c.env.DB.prepare('INSERT INTO auth_sessions (id,user_id,expires_at,created_at) VALUES (?,?,?,?)').bind(await sha256Hex(token), userId, expires.toISOString(), now.toISOString()).run()
  setCookie(c, AUTH_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: LOGIN_DAYS * 86_400
  })
}

export async function endLogin(c: Context<AppEnv>) {
  const token = getCookie(c, AUTH_COOKIE)
  if (token) await c.env.DB.prepare('DELETE FROM auth_sessions WHERE id=?').bind(await sha256Hex(token)).run()
  deleteCookie(c, AUTH_COOKIE, { path: '/' })
}

export async function currentUser(c: Context<AppEnv>): Promise<AuthUser | null> {
  const token = getCookie(c, AUTH_COOKIE)
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  const user = (await c.env.DB.prepare(`SELECT u.id, u.email, u.name, u.language FROM auth_sessions a JOIN users u ON u.id=a.user_id
    WHERE a.id=? AND a.expires_at>?`).bind(await sha256Hex(token), new Date().toISOString()).first<AuthUser>()) ?? null
  // language order: explicit cookie → the account's saved language → Accept-Language → en
  if (user && isLang(user.language) && !c.get('langFromCookie')) c.set('lang', user.language)
  return user
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await currentUser(c)
  if (!user) throw new AppError('UNAUTHORIZED', 'err.login_required', 401)
  c.set('user', user)
  await next()
}
