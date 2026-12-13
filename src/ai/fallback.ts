import type { AIProvider, ChatMessage, CompleteOptions, OcrOptions, OcrResult, Tier } from './provider'
import { AppError, ProviderError } from '../lib/errors'
import { GeminiRequestError, QuotaCooldownError } from '../providers/gemini'
import { TOOL_TIER } from './routing'
import { estimateTokens } from '../services/chunking'

/* An ordered chain of providers, e.g. Gemini default model -> Gemini fallback model -> Mistral.
   - Moves on after rate limits, timeouts, 5xx, safety blocks, empty answers, an unavailable model
     or an auth problem. A 400 caused by our own request (GeminiRequestError) and non-provider
     errors (bugs) are thrown at once, so they show up instead of being hidden.
   - Each link is tried at most once (no loops); all links share one time budget.
   - A link whose context the prompt would not fit is skipped (a 200k-token Gemini prompt is never sent to Mistral).
   - Logs (server only) say who answered after a fallback and why the earlier links failed: no prompt text, no keys. */

const label = (p: AIProvider) => (p.model ? `${p.name}:${p.model}` : p.name)

/** true when another provider might succeed where this one failed */
export function shouldFallback(error: unknown): boolean {
  if (error instanceof GeminiRequestError) return false
  if (!(error instanceof ProviderError)) return false
  return error.code === 'PROVIDER_RATE_LIMIT' || error.code === 'PROVIDER_TIMEOUT' || error.code === 'PROVIDER_RESPONSE' || error.code === 'PROVIDER_AUTH'
}

const serves = (p: AIProvider, tier: Tier) => !p.tiers || p.tiers.includes(tier)

const reason = (error: unknown) => (error instanceof AppError ? `${error.code}/${error.key}` : 'error')

export class FallbackProvider implements AIProvider {
  readonly name: string
  readonly contextTokens: number
  readonly directTokens?: number
  readonly model?: string

  constructor(private readonly links: AIProvider[]) {
    if (!links.length) throw new ProviderError('PROVIDER_AUTH', 'err.ai_config', 503)
    this.name = links[0].name
    this.model = links[0].model
    this.contextTokens = links[0].contextTokens
    this.directTokens = links[0].directTokens
  }

  /** the labels of the chain, in order (tests, logs) */
  get chain() { return this.links.map(label) }

  async complete(messages: ChatMessage[], options: CompleteOptions = {}): Promise<string> {
    const started = Date.now()
    const promptTokens = messages.reduce((n, m) => n + estimateTokens(m.content), 0) + (options.maxTokens ?? 0)
    const timeoutMs = options.timeoutMs ?? 60_000
    const budget = options.deadlineMs ?? timeoutMs * 2 + 30_000
    const failures: string[] = []
    // only the links that serve this call's tier (routing.ts), e.g. a quiz never uses the heavy model
    const links = this.links.filter((l) => serves(l, options.tier ?? 'light'))
    let quiet = true // every failure so far was a known quota skip: no need to log the fallback again
    let lastError: unknown
    for (let i = 0; i < links.length; i++) {
      const link = links[i]
      if (i > 0 && promptTokens > link.contextTokens) { failures.push(`${label(link)}: skipped, prompt too long`); continue }
      const remaining = budget - (Date.now() - started)
      if (i > 0 && remaining < 10_000) { failures.push('out of time'); break }
      try {
        const text = await link.complete(messages, { ...options, timeoutMs: Math.min(timeoutMs, Math.max(10_000, remaining)), deadlineMs: Math.max(10_000, remaining) })
        if (i > 0 && !quiet) console.warn('ai answered by fallback', JSON.stringify({ by: label(link), ms: Date.now() - started, failed: failures }))
        return text
      } catch (error) {
        if (!shouldFallback(error)) throw error
        lastError = error
        if (!(error instanceof QuotaCooldownError)) quiet = false
        failures.push(`${label(link)}: ${reason(error)}`)
      }
    }
    console.error('ai failed on every provider', JSON.stringify({ failed: failures, ms: Date.now() - started }))
    throw lastError ?? new ProviderError('PROVIDER_RESPONSE', 'err.ai_failed', 502, true)
  }

  /** Invalid JSON even after the repair turn: try the next vendor (e.g. Mistral after Gemini), once. */
  formatFallback(): AIProvider | null {
    const others = this.links.filter((l) => l.name !== this.links[0].name)
    return others.length ? new FallbackProvider(others) : null
  }

  /** Images: Gemini vision first (reads Devanagari too), then Mistral (OCR model / Pixtral).
      PDFs skip Gemini links: the scanned-page flow needs per-page results that Mistral OCR returns. */
  async ocr(bytes: Uint8Array, mime: string, options: OcrOptions = {}): Promise<OcrResult> {
    const others = this.links.filter((l) => l.name !== 'gemini')
    const gemini = this.links.find((l) => l.name === 'gemini' && serves(l, TOOL_TIER.ocr))
    // one Gemini vision try (images only), then the other vendor
    const links = mime.startsWith('image/') && gemini ? [gemini, ...others] : others
    if (!links.length) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_plan', 503, false)
    let lastError: unknown
    for (let i = 0; i < links.length; i++) {
      try {
        const result = await links[i].ocr(bytes, mime, options)
        if (i > 0) console.warn('ocr answered by fallback', { by: label(links[i]) })
        return result
      } catch (error) {
        if (!(error instanceof AppError)) throw error
        lastError = error
        if (!(error instanceof QuotaCooldownError)) console.warn('ocr provider failed', JSON.stringify({ provider: label(links[i]), reason: reason(error) }))
      }
    }
    throw lastError
  }
}
