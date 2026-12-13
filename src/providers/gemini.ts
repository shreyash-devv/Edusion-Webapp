import type { AIProvider, ChatMessage, CompleteOptions, OcrOptions, OcrResult, Tier } from '../ai/provider'
import { ProviderError } from '../lib/errors'
import type { ErrKey } from '../i18n'
import { readJson } from '../lib/http'
import { fetchWithRetry } from '../lib/retry'
import { VISION_PROMPT } from './mistral'

/* Google Gemini (generativelanguage.googleapis.com, generateContent).
   - The key travels only in the x-goog-api-key header; it is never logged or put in a URL.
   - Logs carry model, status, finish reason and token counts only, never prompt or answer text.
   - Errors become ProviderErrors; GeminiRequestError marks a 400 caused by our own request,
     which the fallback chain (ai/fallback.ts) must NOT hide behind another provider. */

type Part = { text?: string; thought?: boolean; inlineData?: { mimeType: string; data: string } }
type Content = { role: 'user' | 'model'; parts: Part[] }
export type GenerateResponse = {
  candidates?: Array<{ finishReason?: string; content?: { parts?: Part[] } }>
  promptFeedback?: { blockReason?: string }
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number }
  modelVersion?: string
}
type ErrorBody = { error?: { code?: number; status?: string; message?: string; details?: Array<Record<string, any>> } }

const DEFAULT_API = 'https://generativelanguage.googleapis.com/v1beta'
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash'
export const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite'
/** One-call threshold (estimated tokens, see services/chunking.ts). The estimate over-counts by ~1.5x
    for English, so 200k estimated is ~130k real tokens: inside a free-tier tokens-per-minute budget. */
export const GEMINI_DIRECT_TOKENS = 200_000
const MAX_OUTPUT = 65_536
const BLOCKED = new Set(['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'LANGUAGE', 'OTHER'])
const SAFETY = ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT']
  .map((category) => ({ category, threshold: 'BLOCK_ONLY_HIGH' }))

/** A 400 INVALID_ARGUMENT: a bug in our request. Not retried, not hidden by a fallback. */
export class GeminiRequestError extends ProviderError {
  constructor() { super('PROVIDER_RESPONSE', 'err.ai_failed', 502, false) }
}

/** The model is skipped (no request sent) because it hit its quota; the chain moves on quietly. */
export class QuotaCooldownError extends ProviderError {
  constructor(ocr = false) { super('PROVIDER_RATE_LIMIT', ocr ? 'err.ocr_busy' : 'err.ai_busy', 429, true) }
}

/** Gemini 2.x takes temperature and thinkingBudget; Gemini 3+ wants the default temperature (1.0;
    Google warns lower values can cause looping) and thinkingLevel instead of a budget. */
const legacy = (model: string) => /^gemini-(1|2)\./.test(model)

export function thinkingConfig(model: string, level: string): Record<string, unknown> | undefined {
  const l = level.trim().toLowerCase()
  if (!l || l === 'default') return undefined
  if (legacy(model)) return { thinkingBudget: l === 'minimal' || l === 'off' ? 0 : l === 'low' ? 1024 : l === 'medium' ? 4096 : -1 }
  return { thinkingLevel: l === 'off' ? 'minimal' : l }
}

/** Our chat messages as Gemini contents: system messages become the system instruction,
    assistant becomes "model", and consecutive turns of one role are merged. */
export function toGemini(messages: ChatMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const contents: Content[] = []
  for (const m of messages) {
    if (m.role === 'system') continue
    const role = m.role === 'assistant' ? 'model' : 'user'
    const last = contents[contents.length - 1]
    if (last && last.role === role) last.parts.push({ text: m.content })
    else contents.push({ role, parts: [{ text: m.content }] })
  }
  return { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents }
}

/* Gemini's structured output takes a subset of JSON Schema. Keep the keywords it supports
   (types, properties, required, items, array sizes, enums, number bounds, anyOf) and drop the rest
   (pattern, minLength, $schema, …) so the request is not rejected; the zod check still applies them.
   maxItems is dropped too: nested maxItems (quiz: 30 questions x 6 choices) make the schema too complex
   and Gemini answers 400 "invalid argument" (measured); minItems alone is accepted. */
const KEEP = new Set(['type', 'properties', 'required', 'items', 'prefixItems', 'minItems', 'enum', 'minimum', 'maximum', 'anyOf', 'description', 'title', 'additionalProperties', 'nullable'])
export function geminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(geminiSchema)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === 'const') out.enum = [value]
    else if (key === 'format' && ['date-time', 'date', 'time'].includes(String(value))) out.format = value
    else if (key === 'pattern') out.description = `${(node as any).description ? `${(node as any).description} ` : ''}Must match ${value}`
    else if (!KEEP.has(key)) continue
    else if (key === 'description' && out.description) continue
    else if (key === 'properties') out.properties = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, geminiSchema(v)]))
    else if (key === 'items' || key === 'prefixItems' || key === 'anyOf' || (key === 'additionalProperties' && typeof value === 'object')) out[key] = geminiSchema(value)
    else if ((key === 'minimum' || key === 'maximum') && Math.abs(Number(value)) >= Number.MAX_SAFE_INTEGER) continue
    else out[key] = value
  }
  return out
}

export function buildRequest(model: string, messages: ChatMessage[], options: CompleteOptions, thinking = 'low') {
  const { systemInstruction, contents } = toGemini(messages)
  const think = thinkingConfig(model, thinking)
  // thinking tokens count against maxOutputTokens: leave room so the answer itself is not cut off
  const headroom = !think ? 4096 : think.thinkingBudget === 0 || think.thinkingLevel === 'minimal' ? 512 : think.thinkingLevel === 'low' || think.thinkingBudget === 1024 ? 4096 : 12_000
  const generationConfig: Record<string, unknown> = {}
  if (options.maxTokens) generationConfig.maxOutputTokens = Math.min(MAX_OUTPUT, options.maxTokens + headroom)
  if (options.temperature !== undefined && legacy(model)) generationConfig.temperature = options.temperature
  if (options.seed !== undefined) generationConfig.seed = options.seed
  if (options.json) generationConfig.responseMimeType = 'application/json'
  const schema = options.json && options.jsonSchema ? geminiSchema(options.jsonSchema) : undefined
  if (schema) generationConfig.responseJsonSchema = schema
  if (think) generationConfig.thinkingConfig = think
  const body: Record<string, unknown> = { contents, generationConfig, safetySettings: SAFETY }
  if (systemInstruction) body.systemInstruction = systemInstruction
  return body
}

export type Parsed = { text: string; finishReason: string; blocked: string | null }

/** The answer text (thought parts skipped) and why generation stopped. */
export function parseResponse(raw: GenerateResponse): Parsed {
  const candidate = raw.candidates?.[0]
  const finishReason = candidate?.finishReason ?? ''
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')
  const blocked = raw.promptFeedback?.blockReason ? `prompt:${raw.promptFeedback.blockReason}` : BLOCKED.has(finishReason) && !text.trim() ? finishReason : null
  return { text, finishReason, blocked }
}

const looksComplete = (text: string) => { try { JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); return true } catch { return false } }

/** Maps an HTTP error onto our errors. `ocr` picks the upload-flavoured messages. */
export function errorFor(status: number, body: ErrorBody, ocr = false): ProviderError {
  const k = (chat: ErrKey, upload: ErrKey) => (ocr ? upload : chat)
  const reason = body.error?.status ?? ''
  if (status === 400 && ocr) return new ProviderError('EXTRACTION_FAILED', 'err.ocr_unreadable', 422)
  if (status === 400 && reason !== 'FAILED_PRECONDITION') return new GeminiRequestError()
  if (status === 401 || status === 403) return new ProviderError('PROVIDER_AUTH', k('err.ai_auth', 'err.ocr_auth'), 503)
  if (status === 429) return new ProviderError('PROVIDER_RATE_LIMIT', k('err.ai_busy', 'err.ocr_busy'), 429, true)
  // 404: model retired or not offered to this key; FAILED_PRECONDITION: e.g. free tier not offered in the region
  return new ProviderError('PROVIDER_RESPONSE', k('err.ai_failed', 'err.ocr_failed'), 502, status >= 500 || status === 408)
}

/** Log line for a failed call: no request text, no key. */
/* Free-tier quotas are per model and per day (measured: gemini-3.5-flash allows 20 requests/day).
   After a 429 the model is skipped in this isolate until Google's retryDelay has passed, so later calls
   go straight to the fallback instead of collecting another 429 first. */
const cooldown = new Map<string, number>()
export const resetGeminiCooldown = () => cooldown.clear()
export function cooldownMs(body: ErrorBody): number {
  const d = describeError(body)
  const retry = typeof d.retry === 'string' && /^\d+(\.\d+)?s$/.test(d.retry) ? Math.round(parseFloat(d.retry) * 1000) : null
  const daily = /PerDay/i.test(String(d.quota?.id ?? ''))
  return daily ? Math.min(retry ?? 3_600_000, 24 * 3_600_000) : Math.min(retry ?? 10_000, 60_000)
}

function describeError(body: ErrorBody) {
  const details = body.error?.details ?? []
  const quota = details.find((d) => String(d['@type']).includes('QuotaFailure'))?.violations?.[0]
  const retry = details.find((d) => String(d['@type']).includes('RetryInfo'))?.retryDelay
  return { status: body.error?.status, message: String(body.error?.message ?? '').slice(0, 200), quota: quota ? { id: quota.quotaId, value: quota.quotaValue } : undefined, retry }
}

function base64(bytes: Uint8Array) {
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(binary)
}

export type GeminiConfig = { key: string; model?: string; thinking?: string; directTokens?: number; baseUrl?: string; tiers?: readonly Tier[] }

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini'
  readonly contextTokens = 1_000_000
  readonly directTokens: number
  readonly model: string
  readonly tiers?: readonly Tier[]
  private key: string
  private thinking: string
  private api: string

  constructor(config: GeminiConfig) {
    if (!config.key) throw new ProviderError('PROVIDER_AUTH', 'err.ai_config', 503)
    this.key = config.key
    this.model = (config.model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//, '')
    this.thinking = config.thinking ?? 'low'
    this.directTokens = config.directTokens && config.directTokens > 0 ? config.directTokens : GEMINI_DIRECT_TOKENS
    this.tiers = config.tiers
    this.api = (config.baseUrl || DEFAULT_API).replace(/\/$/, '')
  }

  private post(body: unknown, timeoutMs: number, deadlineMs: number) {
    return fetchWithRetry(`${this.api}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': this.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }, {
      // a 429 on the free tier is usually a per-minute or per-day quota: move on to the fallback model
      // instead of waiting; 5xx ("overloaded") gets one quick retry
      attempts: 2, timeoutMs, baseDelayMs: 1000, maxDelayMs: 4000, deadlineMs,
      shouldRetry: (response) => response.status !== 429,
      onRetry: (info) => console.warn('gemini retry', this.model, info)
    })
  }

  private async generate(body: Record<string, unknown>, options: CompleteOptions, ocr = false): Promise<Parsed> {
    const started = Date.now()
    const until = cooldown.get(this.model) ?? 0
    // silent: the 429 that started the cooldown was logged once, with the time it ends
    if (until > started) throw new QuotaCooldownError(ocr)
    const timeoutMs = options.timeoutMs ?? 60_000
    const response = await this.post(body, timeoutMs, options.deadlineMs ?? timeoutMs + 15_000)
    if (!response.ok) {
      const err = await response.json().catch(() => ({})) as ErrorBody
      const error = errorFor(response.status, err, ocr)
      const d = describeError(err)
      if (response.status === 429) {
        const until = Date.now() + cooldownMs(err)
        cooldown.set(this.model, until)
        console.warn('gemini quota reached', this.model, JSON.stringify({ quota: d.quota, skippedUntil: new Date(until).toISOString() }))
      } else {
        const log = response.status === 400 && error instanceof GeminiRequestError ? console.error : console.warn
        log('gemini failed', this.model, response.status, JSON.stringify(d))
      }
      throw error
    }
    const raw = await readJson(response) as GenerateResponse
    const parsed = parseResponse(raw)
    const u = raw.usageMetadata ?? {}
    console.info(`gemini ok model=${raw.modelVersion ?? this.model} ms=${Date.now() - started} finish=${parsed.finishReason} in=${u.promptTokenCount ?? '?'} out=${u.candidatesTokenCount ?? '?'} thoughts=${u.thoughtsTokenCount ?? 0}`)
    return parsed
  }

  async complete(messages: ChatMessage[], options: CompleteOptions = {}): Promise<string> {
    const body = buildRequest(this.model, messages, options, this.thinking)
    const config = body.generationConfig as Record<string, any>
    let result: Parsed
    try {
      result = await this.generate(body, options)
    } catch (error) {
      // a schema Gemini refuses is our bug: log it loudly, then answer without the schema (the zod check still runs)
      if (!(error instanceof GeminiRequestError) || !config.responseJsonSchema) throw error
      console.error('gemini rejected the response schema; retrying without it', this.model)
      delete config.responseJsonSchema
      result = await this.generate(body, options)
    }
    // cut off mid-JSON (thinking used up the budget): one more try with twice the room
    if (result.finishReason === 'MAX_TOKENS' && options.json && !looksComplete(result.text)) {
      config.maxOutputTokens = Math.min(MAX_OUTPUT, (config.maxOutputTokens || 8192) * 2)
      console.warn('gemini truncated JSON, retrying with more room', this.model)
      result = await this.generate(body, options)
      if (result.finishReason === 'MAX_TOKENS' && !looksComplete(result.text)) throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_malformed', 502, true)
    }
    if (result.blocked) {
      console.warn('gemini blocked', this.model, result.blocked)
      throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_failed', 502, true)
    }
    if (!result.text.trim()) throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_empty', 502, true)
    return result.text
  }

  /** Images only (Gemini vision reads Devanagari as well as Latin). PDFs are not sent here. */
  async ocr(bytes: Uint8Array, mime: string, _options: OcrOptions = {}): Promise<OcrResult> {
    if (!mime.startsWith('image/')) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_plan', 503, false)
    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: VISION_PROMPT }, { inlineData: { mimeType: mime, data: base64(bytes) } }] }],
      generationConfig: { maxOutputTokens: 8000 + 4096, ...(thinkingConfig(this.model, this.thinking) ? { thinkingConfig: thinkingConfig(this.model, this.thinking) } : {}) },
      safetySettings: SAFETY
    }
    const result = await this.generate(body, { timeoutMs: 90_000, deadlineMs: 110_000 }, true)
    const content = result.text.trim()
    if (result.blocked || !content) throw new ProviderError('EXTRACTION_FAILED', 'err.no_text', 422)
    return { content, metadata: { pages: 1, extraction: 'gemini-vision' } }
  }
}
