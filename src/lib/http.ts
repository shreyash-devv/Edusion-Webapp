import { ProviderError } from './errors'
import { fetchWithRetry, type RetryOptions } from './retry'

/** fetch with a per-try timeout and bounded, jittered retries (see lib/retry.ts). `retries` = extra tries. */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: { timeoutMs?: number; retries?: number } & Omit<RetryOptions, 'attempts' | 'timeoutMs'> = {}
): Promise<Response> {
  const { retries = 1, timeoutMs = 45_000, ...rest } = options
  return fetchWithRetry(url, init, { ...rest, timeoutMs, attempts: retries + 1 })
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new ProviderError('PROVIDER_RESPONSE', 'err.bad_response', 502, true)
  }
}
