import type { Bindings } from '../types/models'
import { ProviderError } from '../lib/errors'
import { MistralProvider } from '../providers/mistral'
import { DEFAULT_GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_MODEL, GeminiProvider } from '../providers/gemini'
import { FallbackProvider } from './fallback'
import type { AIProvider } from './provider'

export type { AIProvider, ChatMessage, CompleteOptions, OcrOptions, OcrResult } from './provider'

type ProviderEnv = Partial<Pick<Bindings, 'AI_PROVIDER' | 'MISTRAL_API_KEY' | 'MISTRAL_MODEL' | 'MISTRAL_OCR_MODEL' | 'MISTRAL_VISION_MODEL' | 'MISTRAL_BASE_URL'
  | 'GEMINI_API_KEY' | 'GEMINI_MODEL_HEAVY' | 'GEMINI_MODEL_LIGHT' | 'GEMINI_MODEL' | 'GEMINI_FALLBACK_MODEL' | 'GEMINI_THINKING' | 'GEMINI_DIRECT_TOKENS' | 'GEMINI_BASE_URL'>>

const mistral = (env: ProviderEnv) =>
  new MistralProvider({ key: env.MISTRAL_API_KEY ?? '', model: env.MISTRAL_MODEL, ocrModel: env.MISTRAL_OCR_MODEL, visionModel: env.MISTRAL_VISION_MODEL, baseUrl: env.MISTRAL_BASE_URL })

/** Heavy calls: heavy model -> light model -> Mistral; light calls: light model -> Mistral (see routing.ts).
    GEMINI_MODEL / GEMINI_FALLBACK_MODEL are older names for the heavy / light model. */
function geminiChain(env: ProviderEnv): AIProvider {
  const common = { key: env.GEMINI_API_KEY ?? '', thinking: env.GEMINI_THINKING, directTokens: Number(env.GEMINI_DIRECT_TOKENS) || undefined, baseUrl: env.GEMINI_BASE_URL }
  const pick = (...values: Array<string | undefined>) => values.map((v) => v?.trim()).find((v) => v) ?? ''
  const heavy = pick(env.GEMINI_MODEL_HEAVY, env.GEMINI_MODEL, DEFAULT_GEMINI_MODEL)
  const light = pick(env.GEMINI_MODEL_LIGHT, env.GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL)
  const links: AIProvider[] = []
  // light = "none" (or the same model): the heavy model serves every call
  if (light.toLowerCase() === 'none' || light === heavy) links.push(new GeminiProvider({ ...common, model: heavy }))
  else links.push(new GeminiProvider({ ...common, model: heavy, tiers: ['heavy'] }), new GeminiProvider({ ...common, model: light }))
  if (env.MISTRAL_API_KEY) links.push(mistral(env))
  return new FallbackProvider(links)
}

/** The configured provider. AI_PROVIDER: "auto" (default: Gemini when GEMINI_API_KEY is set, else Mistral), "gemini", "mistral". */
export function createProvider(env: ProviderEnv): AIProvider {
  let name = (env.AI_PROVIDER || 'auto').trim().toLowerCase()
  if (name === 'auto') name = env.GEMINI_API_KEY ? 'gemini' : 'mistral'
  switch (name) {
    case 'gemini':
      if (env.GEMINI_API_KEY) return geminiChain(env)
      console.error('AI_PROVIDER=gemini but GEMINI_API_KEY is not set; using Mistral')
      return mistral(env)
    case 'mistral':
      return mistral(env)
    default:
      console.error('Unknown AI_PROVIDER', name)
      throw new ProviderError('PROVIDER_AUTH', 'err.ai_config', 503)
  }
}
