import { ProviderError } from './errors'

/* Provider-independent retry, backoff and concurrency helpers.
   - Retries only transient failures: network errors, timeouts, 408/425/429/500/502/503/504.
   - Waits honour Retry-After (seconds or HTTP date) but never longer than maxDelayMs,
     and never past the overall deadline: a request that would have to wait too long
     returns the last response so the caller can report "busy" instead of hanging. */

export const RETRY_STATUSES = [408, 425, 429, 500, 502, 503, 504]

export type RetryOptions = {
  /** total tries, including the first (default 3) */
  attempts?: number
  /** per-try timeout (default 45 s) */
  timeoutMs?: number
  /** first backoff step (default 1 s); grows 2x per attempt */
  baseDelayMs?: number
  /** cap for any single wait, including Retry-After (default 20 s) */
  maxDelayMs?: number
  /** overall time budget for all tries and waits (default: unlimited) */
  deadlineMs?: number
  /** extra veto: return false to stop retrying a response that would otherwise be retried */
  shouldRetry?: (response: Response) => boolean
  sleep?: (ms: number) => Promise<void>
  random?: () => number
  now?: () => number
  /** called before each wait (for logs/metrics) */
  onRetry?: (info: { attempt: number; delayMs: number; status?: number; reason: string }) => void
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Retry-After as milliseconds: "120" or an HTTP date. null when absent or unparseable. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | null {
  if (!value) return null
  const trimmed = value.trim()
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000)
  const date = Date.parse(trimmed)
  return Number.isNaN(date) ? null : Math.max(0, date - now)
}

/** Exponential backoff with "equal jitter": half fixed, half random, so retries never bunch up. */
export function backoffDelay(attempt: number, baseDelayMs = 1000, maxDelayMs = 20_000, random: () => number = Math.random) {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt)
  return Math.round(exp / 2 + random() * (exp / 2))
}

/** The delay before the next try: Retry-After when given (capped), else jittered backoff. */
export function nextDelay(attempt: number, response: Response | undefined, opts: Pick<RetryOptions, 'baseDelayMs' | 'maxDelayMs' | 'random' | 'now'>) {
  const max = opts.maxDelayMs ?? 20_000
  const header = parseRetryAfter(response?.headers.get('retry-after'), (opts.now ?? Date.now)())
  if (header !== null) return { delayMs: Math.min(header, max), capped: header > max }
  return { delayMs: backoffDelay(attempt, opts.baseDelayMs ?? 1000, max, opts.random), capped: false }
}

export async function fetchWithRetry(url: string, init: RequestInit, opts: RetryOptions = {}): Promise<Response> {
  const attempts = Math.max(1, opts.attempts ?? 3)
  const timeoutMs = opts.timeoutMs ?? 45_000
  const sleep = opts.sleep ?? defaultSleep
  const now = opts.now ?? Date.now
  const started = now()
  const remaining = () => (opts.deadlineMs === undefined ? Infinity : opts.deadlineMs - (now() - started))
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController()
    const tryTimeout = Math.max(1000, Math.min(timeoutMs, remaining()))
    const timer = setTimeout(() => controller.abort(), tryTimeout)
    let response: Response | undefined
    try {
      response = await fetch(url, { ...init, signal: controller.signal })
    } catch (error) {
      lastError = error
    } finally {
      clearTimeout(timer)
    }
    const last = attempt === attempts - 1
    if (response) {
      const transient = RETRY_STATUSES.includes(response.status) && (opts.shouldRetry?.(response) ?? true)
      if (!transient || last) return response
      const { delayMs, capped } = nextDelay(attempt, response, opts)
      // the service asked for a longer pause than we are willing to hold the request open
      if (capped || delayMs >= remaining()) return response
      opts.onRetry?.({ attempt: attempt + 1, delayMs, status: response.status, reason: `status ${response.status}` })
      await response.body?.cancel().catch(() => {})
      await sleep(delayMs)
      continue
    }
    if (last) break
    const { delayMs } = nextDelay(attempt, undefined, opts)
    if (delayMs >= remaining()) break
    opts.onRetry?.({ attempt: attempt + 1, delayMs, reason: lastError instanceof Error ? lastError.name : 'network' })
    await sleep(delayMs)
  }
  if (lastError instanceof Error && (lastError.name === 'AbortError' || lastError.name === 'TimeoutError')) {
    throw new ProviderError('PROVIDER_TIMEOUT', 'err.timeout', 504, true)
  }
  throw new ProviderError('PROVIDER_RESPONSE', 'err.unreachable', 502, true)
}

/** Runs fn over items with at most `limit` in flight; results keep input order. Rejects on the first failure. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker))
  return results
}
