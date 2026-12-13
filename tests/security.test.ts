import { beforeEach, describe, expect, it } from 'vitest'
import app from '../src/index'
import { hitRateLimit } from '../src/lib/security'
import type { Bindings } from '../src/types/models'

const migrations = import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sqliteModule = 'node:sqlite'
const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as any

function fakeD1(): D1Database {
  const sql = new DatabaseSync(':memory:')
  Object.keys(migrations).sort().forEach((k) => sql.exec(migrations[k]))
  sql.exec('PRAGMA foreign_keys = OFF')
  const prepare = (query: string) => {
    let args: unknown[] = []
    const stmt = {
      bind: (...a: unknown[]) => ((args = a), stmt),
      first: async () => sql.prepare(query).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(query).all(...args) }),
      run: async () => (sql.prepare(query).run(...args), { meta: {} })
    }
    return stmt
  }
  return { prepare } as unknown as D1Database
}

let env: Bindings

beforeEach(() => {
  env = {
    DB: fakeD1(),
    UPLOADS: {} as R2Bucket,
    MISTRAL_API_KEY: '',
    YOUTUBE_TRANSCRIPT_API_KEY: ''
  }
})

describe('hitRateLimit', () => {
  it('allows up to the limit and blocks the next request in the same minute', async () => {
    const t0 = 1_700_000_000_000
    await hitRateLimit(env.DB, 'test', 'user-1', 2, 'err.rate_limited', t0)
    await hitRateLimit(env.DB, 'test', 'user-1', 2, 'err.rate_limited', t0 + 1000)
    await expect(hitRateLimit(env.DB, 'test', 'user-1', 2, 'err.rate_limited', t0 + 2000)).rejects.toThrow()
    // Resets in the next 1-minute window
    await expect(hitRateLimit(env.DB, 'test', 'user-1', 2, 'err.rate_limited', t0 + 60_000)).resolves.toBeUndefined()
  })
})

describe('API security middleware and auth throttling', () => {
  it('sets no-store cache headers and hardened CSP on /api/health', async () => {
    const res = await app.request('https://edusion.test/api/health', { method: 'GET' }, env)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  })

  it('requires authentication for protected endpoints', async () => {
    const res = await app.request('https://edusion.test/api/sessions', { method: 'GET' }, env)
    expect(res.status).toBe(401)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('UNAUTHORIZED')
  })

  it('blocks cross-origin, cross-referer, and cross-site mutating requests', async () => {
    const badOrigin = await app.request('https://edusion.test/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'password123' })
    }, env)
    expect(badOrigin.status).toBe(400)

    const badReferer = await app.request('https://edusion.test/api/auth/login', {
      method: 'POST',
      headers: { referer: 'https://evil.example/phish', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'password123' })
    }, env)
    expect(badReferer.status).toBe(400)

    const crossSite = await app.request('https://edusion.test/api/auth/login', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'password123' })
    }, env)
    expect(crossSite.status).toBe(400)
  })

  it('throttles repeated signup attempts from the same IP', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await app.request('https://edusion.test/api/auth/signup', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.10', 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'User', email: `user${i}@example.com`, password: 'password123' })
      }, env)
      expect(res.status).toBe(201)
    }
    const blocked = await app.request('https://edusion.test/api/auth/signup', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.10', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'User', email: 'user6@example.com', password: 'password123' })
    }, env)
    expect(blocked.status).toBe(429)
  })
})
