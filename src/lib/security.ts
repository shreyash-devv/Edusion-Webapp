import type { Context } from 'hono'
import type { ErrKey } from '../i18n'
import { sha256Hex } from './auth'
import { AppError, ValidationError } from './errors'
import type { AppEnv } from '../types/models'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Extract the best-effort client IP address from Cloudflare or proxy headers. */
export function clientIp(c: Context<AppEnv>): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || 'local'
}

/** Reject cross-site mutating requests using Fetch Metadata, Origin, and Referer headers. */
export function assertSameOrigin(c: Context<AppEnv>) {
  if (!MUTATING_METHODS.has(c.req.method)) return
  if (c.req.header('sec-fetch-site') === 'cross-site') {
    throw new ValidationError('err.cross_origin')
  }
  const expectedOrigin = new URL(c.req.url).origin
  const origin = c.req.header('origin')
  if (origin) {
    if (origin !== expectedOrigin) throw new ValidationError('err.cross_origin')
    return
  }
  const referer = c.req.header('referer')
  if (referer) {
    try {
      if (new URL(referer).origin !== expectedOrigin) throw new ValidationError('err.cross_origin')
    } catch (err) {
      if (err instanceof ValidationError) throw err
      throw new ValidationError('err.cross_origin')
    }
  }
}

/** Enforce a fixed-window (1-minute) D1 rate limit for a scoped bucket and key. */
export async function hitRateLimit(
  db: D1Database,
  prefix: string,
  key: string,
  limit: number,
  errorKey: ErrKey = 'err.rate_limited',
  nowMs = Date.now()
) {
  const digest = (await sha256Hex(key)).slice(0, 24)
  const bucket = prefix ? `${prefix}:${digest}` : digest
  const windowStart = Math.floor(nowMs / 60_000) * 60_000
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket,window_start,request_count) VALUES (?,?,1)
       ON CONFLICT(bucket) DO UPDATE SET window_start=CASE WHEN window_start<? THEN ? ELSE window_start END,
       request_count=CASE WHEN window_start<? THEN 1 ELSE request_count+1 END`
    )
    .bind(bucket, windowStart, windowStart, windowStart, windowStart)
    .run()
  const rate = await db
    .prepare('SELECT request_count FROM rate_limits WHERE bucket=?')
    .bind(bucket)
    .first<{ request_count: number }>()
  if ((rate?.request_count || 0) > limit) {
    throw new AppError('RATE_LIMITED', errorKey, 429, true)
  }
}
