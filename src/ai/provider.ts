/* The AI provider seam. Everything above this (prompts, validation, retries of bad JSON,
   chunk planning, brief jobs) is provider-independent; a provider only knows how to talk
   to one vendor's HTTP API and how to map its errors onto our ProviderError keys.
   Select with the AI_PROVIDER env var (src/ai/index.ts; default "auto": Gemini when GEMINI_API_KEY is set,
   with Gemini fallback model and Mistral behind it, else Mistral). */

/** Which model class a call needs (src/ai/routing.ts maps each tool to one). */
export type Tier = 'heavy' | 'light'

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

export type CompleteOptions = {
  /** 0 = most repeatable; regenerations use a higher value so the result really changes */
  temperature?: number
  /** cap on generated tokens (keeps each call's time bounded) */
  maxTokens?: number
  /** ask for a JSON object */
  json?: boolean
  /** model class for this call (default "light"); a chain only uses the links that serve it */
  tier?: Tier
  /** JSON Schema of that object (from the zod schema the answer is validated with); providers with
      structured output enforce it, the others ignore it */
  jsonSchema?: Record<string, unknown>
  /** sampling seed, when the provider supports one */
  seed?: number
  /** per-try timeout */
  timeoutMs?: number
  /** overall budget for this call including transient-error retries */
  deadlineMs?: number
}

export type OcrOptions = {
  /** false: don't call the OCR model (it is known to have no quota); images go to the vision model */
  useOcrModel?: boolean
  /** PDFs only: the 1-based pages to read (default: all) */
  pages?: number[]
}

/** `pages` is filled for PDFs: the text of each page read, by 1-based page number. */
export type OcrResult = { content: string; metadata: Record<string, unknown>; pages?: Array<{ page: number; text: string }> }

export interface AIProvider {
  readonly name: string
  /** model context window in tokens (the fallback chain skips a provider a prompt would not fit) */
  readonly contextTokens: number
  /** one call when all sources fit in this many estimated tokens, else a chunked brief job (default LIMITS.directTokens) */
  readonly directTokens?: number
  /** the model in use, for logs */
  readonly model?: string
  /** the tiers this provider serves inside a chain (default: all) */
  readonly tiers?: readonly Tier[]
  /** the provider to try once more when answers stay invalid JSON after the repair turn (null: none) */
  formatFallback?(): AIProvider | null
  /** one chat completion; returns the text of the first choice */
  complete(messages: ChatMessage[], options?: CompleteOptions): Promise<string>
  /** text from a PDF or image (OCR, or a vision model as fallback). When the OCR model turns out to
      have no quota, an image result carries metadata.ocrNoQuota and a PDF fails with err.ocr_plan. */
  ocr(bytes: Uint8Array, mime: string, options?: OcrOptions): Promise<OcrResult>
}
