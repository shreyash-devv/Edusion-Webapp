import { toJSONSchema, type z } from 'zod'
import type { AIProvider, ChatMessage } from '../ai/provider'
import { ProviderError } from '../lib/errors'
import { mapLimit } from '../lib/retry'
import { TOOL_TIER, type AiTask } from '../ai/routing'
import { MistralProvider } from '../providers/mistral'
import { briefPrompt, chatLanguageRule, chatPrompt, flashcardsPrompt, languageRule, learnerRule, mindmapPrompt, notesPrompt, quizPrompt, regenerateRule, reportPrompt, type LearnerTask } from '../prompts'
import type { LearnerProfile } from '../lib/learner-profile'
import { DEFAULT_LANG, type Lang } from '../i18n'
import { briefSchema, chatSchema, flashcardsSchema, mindmapSchema, notesSchema, quizSchemaFor, reportSchema } from '../validation/schemas'
import type { AssetType, BriefContent } from '../types/models'
import { LIMITS, callTimeoutMs, cutPoint, estimateTokens, planBrief } from './chunking'

/** JSON Schema of what the validator accepts (its output shape), for structured output. Undefined if it can't be expressed. */
const schemaCache = new WeakMap<object, Record<string, unknown> | undefined>()
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> | undefined {
  if (schemaCache.has(schema)) return schemaCache.get(schema)
  let result: Record<string, unknown> | undefined
  try { result = toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown> } catch { result = undefined }
  schemaCache.set(schema, result)
  return result
}

export type SourceContext = { id: string; name: string; type: string; extracted_content: string; metadata: string }

function parseJsonText(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(cleaned) } catch {
    const start = cleaned.indexOf('{'); const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) { try { return JSON.parse(cleaned.slice(start, end + 1)) } catch {} }
    throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_malformed', 502, true)
  }
}

/* Sampling: normal generation is fairly stable; a regeneration is deliberately varied
   (higher temperature + a fresh seed + the previous version as "don't repeat" context). */
const NORMAL_TEMPERATURE = 0.3
const REGENERATE_TEMPERATURE = 0.75
const MAX_TOKENS: Record<AssetType | 'brief' | 'chat', number> = { brief: 4000, flashcards: 3000, quiz: 3500, report: 5000, mindmap: 2500, chat: 1500 }
const randomSeed = () => Math.floor(Math.random() * 2 ** 31)

/** A short list of what the previous version contained, so the model can avoid repeating it. */
export function previousDigest(type: AssetType | 'brief', previous: unknown): string {
  const p = previous as any
  let lines: string[] = []
  try {
    if (type === 'flashcards' && Array.isArray(p)) lines = p.map((f: any) => `- ${f.question}`)
    else if (type === 'quiz' && Array.isArray(p)) lines = p.map((q: any) => `- ${q.question}`)
    else if (type === 'report' && p?.sections) lines = [`Title: ${p.title}`, ...p.sections.map((s: any) => `- ${s.heading}`)]
    else if (type === 'mindmap' && p?.nodes) lines = [`Root: ${p.root}`, ...p.nodes.map((n: any) => `- ${n.label}`)]
    else if (type === 'brief' && p?.sections) lines = [`Subject: ${p.subject}`, ...p.sections.map((s: any) => `- ${s.title}: ${(s.items || []).map((i: any) => i.lead || String(i.body).slice(0, 60)).join(' | ')}`)]
  } catch { lines = [] }
  return lines.join('\n').slice(0, 6000)
}

export class AIService {
  constructor(protected provider: AIProvider) {}

  /** One JSON completion validated against `schema`, with a single repair turn for bad/invalid JSON. */
  private async json<T>(system: string, user: string, schema: z.ZodType<T>, opts: { temperature?: number; maxTokens: number; seed?: number; task: AiTask }): Promise<T> {
    const messages: ChatMessage[] = [{ role: 'system', content: system }, { role: 'user', content: user }]
    const jsonSchema = jsonSchemaOf(schema)
    const call = (msgs: ChatMessage[]) => this.provider.complete(msgs, {
      json: true, jsonSchema, tier: TOOL_TIER[opts.task], temperature: opts.temperature ?? NORMAL_TEMPERATURE, maxTokens: opts.maxTokens, seed: opts.seed,
      timeoutMs: callTimeoutMs(msgs.reduce((n, m) => n + m.content.length, 0), opts.maxTokens)
    })
    let problem = ''
    const text = await call(messages)
    try {
      const result = schema.safeParse(parseJsonText(text))
      if (result.success) return result.data
      problem = result.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    } catch { problem = 'the response was not valid JSON' }
    // repair turn: show the model its own answer and what was wrong with it
    const repaired = await call([...messages, { role: 'assistant', content: text.slice(0, 20_000) }, { role: 'user', content: `Your last response failed validation (${problem}). Return the corrected JSON only, exactly in the requested shape.` }])
    const result = (() => { try { return schema.safeParse(parseJsonText(repaired)) } catch { return null } })()
    if (result?.success) return result.data
    // still invalid after the repair turn: one try with the next vendor in the chain (e.g. Mistral after Gemini)
    const next = this.provider.formatFallback?.()
    if (next) {
      // the schema problem (field paths and rule names only, no content) helps tune prompts/schemas
      console.warn('ai invalid JSON after repair, trying fallback provider', JSON.stringify({ from: this.provider.model ?? this.provider.name, to: next.model ?? next.name, firstProblem: problem.slice(0, 300) }))
      return new AIService(next).json(system, user, schema, opts)
    }
    throw new ProviderError('PROVIDER_RESPONSE', 'err.ai_format', 502, true)
  }

  /** one call when all sources fit in this many estimated tokens (from the provider), else a chunked job */
  get directTokens() { return this.provider.directTokens ?? LIMITS.directTokens }

  formatSources(sources: SourceContext[]) {
    return sources.map((s) => `\n<SOURCE id="${s.id}" name="${s.name}" type="${s.type}">\n${s.extracted_content}\n</SOURCE>`).join('\n')
  }

  static evidenceBlock(evidence: string) {
    return `<COMPRESSED_EVIDENCE generated_from_all_source_chunks="true">\n${evidence}\n</COMPRESSED_EVIDENCE>`
  }

  /** Context for assets and chat-free tasks: the full sources when they fit, else the brief job's notes, else even excerpts. */
  assetContext(sources: SourceContext[], evidence?: string | null) {
    const total = sources.reduce((n, s) => n + estimateTokens(s.extracted_content), 0)
    if (total <= this.directTokens) return this.formatSources(sources)
    if (evidence) return AIService.evidenceBlock(evidence)
    const ratio = this.directTokens / total
    return this.formatSources(sources.map((s) => ({ ...s, extracted_content: `${s.extracted_content.slice(0, Math.floor(s.extracted_content.length * ratio))}\n[…excerpt: the rest of this source is not shown…]` })))
  }

  /* the language rule, then the learner profile block (prompts: learnerRule) when the student set one */
  private inLang(prompt: string, lang: Lang, profile?: LearnerProfile | null, task?: LearnerTask) {
    const learner = task ? learnerRule(profile, task) : ''
    return `${prompt}\n\n${languageRule(lang)}${learner ? `\n\n${learner}` : ''}`
  }
  private withPrevious(system: string, type: AssetType | 'brief', what: string, previous?: unknown) {
    const digest = previous ? previousDigest(type, previous) : ''
    return digest ? { system: `${system}\n\n${regenerateRule(what, digest)}`, extra: `\n<PREVIOUS_VERSION>\n${digest}\n</PREVIOUS_VERSION>`, temperature: REGENERATE_TEMPERATURE, seed: randomSeed() } : { system, extra: '', temperature: NORMAL_TEMPERATURE, seed: undefined }
  }

  /* ---- brief: direct (one call) or from chunk notes (see services/brief-job.ts) ---- */

  async briefFromContext(context: string, sourceCount: number, lang: Lang = DEFAULT_LANG, previous?: BriefContent | null, profile?: LearnerProfile | null) {
    const v = this.withPrevious(this.inLang(briefPrompt, lang, profile, 'brief'), 'brief', 'brief', previous)
    const result = await this.json(v.system, context + v.extra, briefSchema, { maxTokens: MAX_TOKENS.brief, temperature: previous ? 0.7 : NORMAL_TEMPERATURE, seed: v.seed, task: 'brief' })
    return { ...result, sourceCount }
  }

  /** Evidence notes for one chunk of source text. */
  async chunkNotes(chunk: string, label: string, maxTokens: number) {
    const result = await this.json(notesPrompt, `${label}\n${chunk}`, notesSchema, { maxTokens, temperature: 0.2, task: 'notes' })
    return result.notes
  }

  /** Whole brief in one go (small inputs, tests and scripts). The web app uses the step-wise brief job. */
  async brief(sources: SourceContext[], lang: Lang = DEFAULT_LANG, previous?: BriefContent | null, profile?: LearnerProfile | null) {
    const plan = planBrief(sources, { ...LIMITS, directTokens: this.directTokens })
    if (plan.mode === 'direct') return this.briefFromContext(this.formatSources(sources), sources.length, lang, previous, profile)
    const notes = await mapLimit(plan.chunks, 2, (c, i) => this.chunkNotes(chunkText(sources, c), `Part ${i + 1} of ${plan.chunks.length}:`, plan.noteTokens))
    return this.briefFromContext(AIService.evidenceBlock(notes.flat().join('\n')), sources.length, lang, previous, profile)
  }

  /* ---- study assets; pass `previous` to regenerate a visibly different version ---- */

  private asset<T>(type: AssetType, prompt: string, what: string, schema: z.ZodType<T>, context: string, brief: BriefContent, lang: Lang, previous?: unknown, profile?: LearnerProfile | null) {
    const v = this.withPrevious(this.inLang(prompt, lang, profile, type === 'mindmap' ? undefined : type), type, what, previous)
    return this.json(v.system, `${context}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>${v.extra}`, schema, { maxTokens: MAX_TOKENS[type], temperature: v.temperature, seed: v.seed, task: type })
  }
  async flashcards(context: string, brief: BriefContent, lang: Lang = DEFAULT_LANG, previous?: unknown, profile?: LearnerProfile | null) { return (await this.asset('flashcards', flashcardsPrompt, 'set of flashcards', flashcardsSchema, context, brief, lang, previous, profile)).flashcards }
  async quiz(context: string, brief: BriefContent, lang: Lang = DEFAULT_LANG, previous?: unknown, profile?: LearnerProfile | null) { return (await this.asset('quiz', quizPrompt, 'quiz', quizSchemaFor(lang), context, brief, lang, previous, profile)).questions }
  async report(context: string, brief: BriefContent, lang: Lang = DEFAULT_LANG, previous?: unknown, profile?: LearnerProfile | null) { return this.asset('report', reportPrompt, 'report', reportSchema, context, brief, lang, previous, profile) }
  async mindmap(context: string, brief: BriefContent, lang: Lang = DEFAULT_LANG, previous?: unknown) { return this.asset('mindmap', mindmapPrompt, 'mind map', mindmapSchema, context, brief, lang, previous) }

  async chat(sources: SourceContext[], brief: BriefContent, history: Array<{role:string;content:string}>, question: string, lang: Lang = DEFAULT_LANG, profile?: LearnerProfile | null) {
    // \p{L}/\p{M}: Devanagari words (with their vowel signs) count as words too
    const terms = new Set(question.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 3))
    // long paragraphs (a 2-hour transcript has no blank lines) are cut into ~1,800-char windows so every part can be found
    const passages = sources.flatMap((s) => passagesOf(s.extracted_content).map((text) => ({ name:s.name,text,score:[...terms].filter((t) => text.toLowerCase().includes(t)).length }))).sort((a,b)=>b.score-a.score).slice(0,18)
    const relevant = passages.map((p) => `<PASSAGE source="${p.name}">${p.text}</PASSAGE>`).join('\n').slice(0,55_000)
    const learner = learnerRule(profile, 'chat')
    return this.json(`${chatPrompt}\n\n${chatLanguageRule(lang)}${learner ? `\n\n${learner}` : ''}`, `${relevant}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>\n<HISTORY>${JSON.stringify(history.slice(-12))}</HISTORY>\n<QUESTION>${question}</QUESTION>`, chatSchema, { maxTokens: MAX_TOKENS.chat, task: 'chat' })
  }
}

/** Chat retrieval units: paragraphs, with long ones cut at line/sentence boundaries. */
export function passagesOf(text: string, size = 1800) {
  return text.split(/\n{2,}/).flatMap((p) => {
    if (p.length <= size * 1.5) return [p]
    const out: string[] = []
    for (let start = 0; start < p.length;) { const end = cutPoint(p, start, start + size); out.push(p.slice(start, end)); start = end }
    return out
  })
}

/** The text of one planned chunk, wrapped with its source label. */
export function chunkText(sources: Array<{ name: string; type: string; extracted_content: string }>, chunk: { source: number; start: number; end: number }) {
  const s = sources[chunk.source]
  return `<SOURCE name="${s.name}" type="${s.type}">\n${s.extracted_content.slice(chunk.start, chunk.end)}\n</SOURCE>`
}

/** Back-compat: the Mistral-backed service (tests and scripts). The app uses createProvider(env). */
export class MistralAIService extends AIService {
  constructor(key: string, model?: string) { super(new MistralProvider({ key, model })) }
}
