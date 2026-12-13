import type { AIProvider, ChatMessage, CompleteOptions, OcrOptions, OcrResult } from '../ai/provider'
import { ProviderError } from '../lib/errors'
import { readJson } from '../lib/http'
import { fetchWithRetry } from '../lib/retry'
import { formatPages } from '../services/pdf-text'
import { LIMITS } from '../services/chunking'

type ChatResponse = { choices?: Array<{ finish_reason?: string; message?: { content?: string | Array<{ type?: string; text?: string }> } }> }
type OcrResponse = { pages?: Array<{ index?: number; markdown?: string; blocks?: Array<{ type?: string; content?: string }> }> }

const DEFAULT_API = 'https://api.mistral.ai/v1'

/** Instruction for reading an image with a vision chat model (shared with the Gemini provider). */
export const VISION_PROMPT = 'Transcribe all readable text in this image as Markdown, in its original language. Keep headings, lists and tables. Briefly describe any diagram or chart in square brackets. Output only the transcription.'

/* Mistral reports per-model quotas in x-ratelimit-limit-req-minute. A value of 0 means the
   account's plan has no quota for that model at all (seen on the free plan for mistral-ocr-latest
   and mistral-small-latest): retrying cannot help, so we fail fast with a clear message. */
export const noQuota = (response: Response) => response.status === 429 && response.headers.get('x-ratelimit-limit-req-minute') === '0'

const logFailure = (what: string, response: Response) =>
  console.warn(`${what} failed`, response.status, {
    limit: response.headers.get('x-ratelimit-limit-req-minute'),
    remaining: response.headers.get('x-ratelimit-remaining-req-minute'),
    tokensRemaining: response.headers.get('x-ratelimit-remaining-tokens-minute'),
    retryAfter: response.headers.get('retry-after')
  })

function base64(bytes: Uint8Array) {
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(binary)
}

const textOf = (raw: ChatResponse) => {
  const content = raw.choices?.[0]?.message?.content
  return typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => p.text ?? '').join('') : ''
}

export class MistralProvider implements AIProvider {
  readonly name = 'mistral'
  readonly contextTokens = 128_000
  /** one call up to this many estimated tokens (services/chunking.ts), else a chunked brief job */
  readonly directTokens = LIMITS.directTokens
  readonly model: string
  private key: string
  private ocrModel: string
  private visionModel: string
  private api: string

  constructor(config: { key: string; model?: string; ocrModel?: string; visionModel?: string; baseUrl?: string }) {
    if (!config.key) throw new ProviderError('PROVIDER_AUTH', 'err.ai_config', 503)
    this.key = config.key
    this.model = config.model || 'open-mistral-nemo'
    this.ocrModel = config.ocrModel || 'mistral-ocr-latest'
    this.visionModel = config.visionModel || 'pixtral-12b-latest'
    this.api = (config.baseUrl || DEFAULT_API).replace(/\/$/, '')
  }

  private post(path: string, body: unknown, timeoutMs: number, deadlineMs?: number) {
    return fetchWithRetry(`${this.api}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }, {
      attempts: 3, timeoutMs, baseDelayMs: 1500, maxDelayMs: 15_000,
      deadlineMs: deadlineMs ?? timeoutMs * 2 + 20_000,
      shouldRetry: (response) => !noQuota(response),
      onRetry: (info) => console.warn('mistral retry', path, info)
    })
  }

  private chatError(response: Response): never {
    logFailure('mistral chat', response)
    if (response.status === 401 || response.status === 403) throw new ProviderError('PROVIDER_AUTH', 'err.ai_auth', 503)
    if (noQuota(response)) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ai_plan', 503, false)
    if (response.status === 429) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ai_busy', 429, true)
    throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_failed', 502, response.status >= 500 || response.status === 408)
  }

  async complete(messages: ChatMessage[], options: CompleteOptions = {}): Promise<string> {
    return this.chat(this.model, messages, options)
  }

  private async chat(model: string, messages: unknown[], options: CompleteOptions): Promise<string> {
    const body: Record<string, unknown> = { model, messages, temperature: options.temperature ?? 0.3 }
    if (options.maxTokens) body.max_tokens = options.maxTokens
    if (options.seed !== undefined) body.random_seed = options.seed
    if (options.json) body.response_format = { type: 'json_object' }
    const response = await this.post('/chat/completions', body, options.timeoutMs ?? 60_000, options.deadlineMs)
    if (!response.ok) this.chatError(response)
    const text = textOf(await readJson(response) as ChatResponse)
    if (!text) throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_empty', 502, true)
    return text
  }

  async ocr(bytes: Uint8Array, mime: string, options: OcrOptions = {}): Promise<OcrResult> {
    const image = mime.startsWith('image/')
    const dataUrl = `data:${mime};base64,${base64(bytes)}`
    if (options.useOcrModel === false) {
      if (image) return this.vision(dataUrl)
      throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_plan', 503, false)
    }
    const kind = image ? 'image_url' : 'document_url'
    const body: Record<string, unknown> = {
      model: this.ocrModel, document: { type: kind, [kind]: dataUrl }, include_image_base64: false,
      table_format: 'markdown', extract_header: true, extract_footer: true
    }
    // Mistral numbers pages from 0
    if (!image && options.pages?.length) body.pages = options.pages.map((p) => p - 1)
    const response = await this.post('/ocr', body, 110_000, 150_000)
    if (!response.ok) {
      logFailure('mistral ocr', response)
      if (response.status === 401 || response.status === 403) throw new ProviderError('PROVIDER_AUTH', 'err.ocr_auth', 503)
      // No OCR quota on this plan: read images with the vision model instead; the caller remembers it.
      if (noQuota(response)) {
        if (image) { const result = await this.vision(dataUrl); return { ...result, metadata: { ...result.metadata, ocrNoQuota: true } } }
        throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_plan', 503, false)
      }
      if (response.status === 429) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_busy', 429, true)
      if (response.status === 400 || response.status === 422) throw new ProviderError('EXTRACTION_FAILED', 'err.ocr_unreadable', 422)
      throw new ProviderError('PROVIDER_RESPONSE', 'err.ocr_failed', 502, response.status >= 500)
    }
    const data = await readJson(response) as OcrResponse
    const pages = (data.pages ?? []).map((p, i) => ({
      page: typeof p.index === 'number' ? p.index + 1 : options.pages?.[i] ?? i + 1,
      text: (p.markdown ?? p.blocks?.map((b) => b.content ?? '').join('\n') ?? '').trim()
    }))
    const content = image ? pages.map((p) => p.text).join('\n\n').trim() : formatPages(pages)
    if (!content) throw new ProviderError('EXTRACTION_FAILED', 'err.no_text', 422)
    return { content, pages, metadata: { pages: pages.length, extraction: 'mistral-ocr' } }
  }

  /** Image text via the vision chat model (fallback when the OCR model has no quota). */
  private async vision(dataUrl: string): Promise<OcrResult> {
    const messages = [{ role: 'user', content: [
      { type: 'text', text: VISION_PROMPT },
      { type: 'image_url', image_url: dataUrl }
    ] }]
    let content: string
    try {
      content = (await this.chat(this.visionModel, messages, { temperature: 0, maxTokens: 4000, timeoutMs: 90_000 })).trim()
    } catch (error) {
      // report OCR-flavoured messages for an upload
      if (error instanceof ProviderError && error.code === 'PROVIDER_RATE_LIMIT') throw new ProviderError('PROVIDER_RATE_LIMIT', error.key === 'err.ai_plan' ? 'err.ocr_plan' : 'err.ocr_busy', error.status, error.retryable)
      throw error
    }
    if (!content) throw new ProviderError('EXTRACTION_FAILED', 'err.no_text', 422)
    return { content, metadata: { pages: 1, extraction: 'mistral-vision' } }
  }
}
