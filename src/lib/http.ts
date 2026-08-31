import { ProviderError } from './errors'

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: { timeoutMs?: number; retries?: number } = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 45_000
  const retries = options.retries ?? 1
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, { ...init, signal: controller.signal })
      clearTimeout(timer)
      if ([408, 429, 503].includes(response.status) && attempt < retries) {
        const retryAfter = Math.min(Number(response.headers.get('Retry-After') || 2 ** attempt), 3)
        await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000))
        continue
      }
      return response
    } catch (error) {
      clearTimeout(timer)
      lastError = error
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
        continue
      }
    }
  }
  if (lastError instanceof Error && lastError.name === 'AbortError') {
    throw new ProviderError('PROVIDER_TIMEOUT', 'The external service timed out. Please try again.', 504, true)
  }
  throw new ProviderError('PROVIDER_RESPONSE', 'The external service could not be reached.', 502, true)
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new ProviderError('PROVIDER_RESPONSE', 'The external service returned an invalid response.', 502, true)
  }
}
