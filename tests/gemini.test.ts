import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GeminiProvider, GeminiRequestError, buildRequest, cooldownMs, resetGeminiCooldown, errorFor, geminiSchema, parseResponse, thinkingConfig, toGemini } from '../src/providers/gemini'
import { briefSchema, mindmapSchema, quizSchemaFor } from '../src/validation/schemas'
import { FallbackProvider, shouldFallback } from '../src/ai/fallback'
import { createProvider } from '../src/ai'
import { AIService, jsonSchemaOf } from '../src/services/ai'
import { ProviderError } from '../src/lib/errors'
import { LIMITS, planBrief } from '../src/services/chunking'
import type { AIProvider, ChatMessage, CompleteOptions } from '../src/ai/provider'

beforeEach(() => { vi.spyOn(console, 'info').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); resetGeminiCooldown() })

const ok = (text: string, finishReason = 'STOP', extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ candidates: [{ finishReason, content: { role: 'model', parts: [{ text: 'thinking…', thought: true }, { text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 }, ...extra }), { status: 200 })
const fail = (status: number, reason = '', message = 'x') => new Response(JSON.stringify({ error: { code: status, status: reason, message } }), { status })
const messages: ChatMessage[] = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'Hello' }, { role: 'assistant', content: '{"a":' }, { role: 'user', content: 'Fix it' }]
const brief = { subject: 'RNP', summary: 'Grounded.', sections: [{ id: 'core', title: 'Core', items: [{ body: 'RNP activity is transient.' }] }, { id: 'limits', title: 'Limits', items: [{ body: 'No timing was supplied.' }] }] }
const source = [{ id: 's1', name: 'notes.txt', type: 'text', extracted_content: 'RNP activity is transient.', metadata: '{}' }]

describe('gemini request building', () => {
  it('maps system to systemInstruction and assistant to model', () => {
    const { systemInstruction, contents } = toGemini(messages)
    expect(systemInstruction).toEqual({ parts: [{ text: 'SYS' }] })
    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user'])
  })

  it('merges consecutive turns of one role', () => {
    const { contents } = toGemini([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }])
    expect(contents).toEqual([{ role: 'user', parts: [{ text: 'a' }, { text: 'b' }] }])
  })

  it('asks for JSON, passes the seed and leaves room for thinking', () => {
    const body = buildRequest('gemini-3.5-flash', messages, { json: true, maxTokens: 4000, temperature: 0.75, seed: 42 }, 'low') as any
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.generationConfig.seed).toBe(42)
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThan(4000)
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' })
    // Gemini 3+: default temperature (Google advises against lowering it)
    expect(body.generationConfig.temperature).toBeUndefined()
    expect(body.safetySettings.length).toBeGreaterThan(0)
  })

  it('uses temperature and a thinking budget on Gemini 2.x', () => {
    const body = buildRequest('gemini-2.5-flash', messages, { temperature: 0.3 }, 'minimal') as any
    expect(body.generationConfig.temperature).toBe(0.3)
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 })
    expect(thinkingConfig('gemini-3.5-flash', 'default')).toBeUndefined()
  })

  it('sends the key only in the x-goog-api-key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok('{"x":1}'))
    vi.stubGlobal('fetch', fetchMock)
    await new GeminiProvider({ key: 'SECRET', model: 'gemini-3.5-flash' }).complete(messages, { json: true })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent')
    expect(url).not.toContain('SECRET')
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('SECRET')
    expect(String(init.body)).not.toContain('SECRET')
  })
})

describe('gemini response parsing', () => {
  it('skips thought parts', () => {
    expect(parseResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'hmm', thought: true }, { text: '{"a":1}' }] } }] }).text).toBe('{"a":1}')
  })

  it('flags safety blocks and blocked prompts', () => {
    expect(parseResponse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }).blocked).toBe('SAFETY')
    expect(parseResponse({ promptFeedback: { blockReason: 'OTHER' } }).blocked).toBe('prompt:OTHER')
    expect(parseResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'fine' }] } }] }).blocked).toBeNull()
  })

  it('throws retryable errors on safety blocks and empty answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok('', 'SAFETY')).mockResolvedValueOnce(ok('')))
    const p = new GeminiProvider({ key: 'k' })
    await expect(p.complete(messages)).rejects.toMatchObject({ code: 'PROVIDER_RESPONSE', retryable: true })
    await expect(p.complete(messages)).rejects.toMatchObject({ key: 'err.ai_empty' })
  })

  it('retries truncated JSON (MAX_TOKENS) once with more room', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok('{"a":', 'MAX_TOKENS')).mockResolvedValueOnce(ok('{"a":1}'))
    vi.stubGlobal('fetch', fetchMock)
    expect(await new GeminiProvider({ key: 'k' }).complete(messages, { json: true, maxTokens: 1000 })).toBe('{"a":1}')
    const first = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body)).generationConfig.maxOutputTokens
    const second = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body)).generationConfig.maxOutputTokens
    expect(second).toBe(first * 2)
  })

  it('maps HTTP errors', () => {
    expect(errorFor(400, { error: { status: 'INVALID_ARGUMENT' } })).toBeInstanceOf(GeminiRequestError)
    expect(errorFor(400, { error: { status: 'FAILED_PRECONDITION' } })).not.toBeInstanceOf(GeminiRequestError)
    expect(errorFor(429, { error: { status: 'RESOURCE_EXHAUSTED' } })).toMatchObject({ code: 'PROVIDER_RATE_LIMIT', status: 429 })
    expect(errorFor(503, {})).toMatchObject({ code: 'PROVIDER_RESPONSE', retryable: true })
    expect(errorFor(403, {})).toMatchObject({ code: 'PROVIDER_AUTH' })
    expect(errorFor(429, {}, true)).toMatchObject({ key: 'err.ocr_busy' })
  })

  it('does not retry a 429 on the same model (moves on to the fallback instead)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(fail(429, 'RESOURCE_EXHAUSTED'))
    vi.stubGlobal('fetch', fetchMock)
    await expect(new GeminiProvider({ key: 'k' }).complete(messages)).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMIT' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

/** a scripted provider for chain tests */
const fake = (name: string, model: string, script: Array<string | Error>, contextTokens = 1_000_000): AIProvider & { calls: CompleteOptions[] } => {
  const calls: CompleteOptions[] = []
  return {
    name, model, contextTokens, calls,
    async complete(_m: ChatMessage[], o: CompleteOptions = {}) { calls.push(o); const next = script.shift(); if (next instanceof Error) throw next; if (next === undefined) throw new Error('script exhausted'); return next },
    async ocr() { return { content: `${name} ocr`, metadata: {} } }
  }
}

describe('fallback chain', () => {
  const rate = () => new ProviderError('PROVIDER_RATE_LIMIT', 'err.ai_busy', 429, true)

  it('decides what falls back', () => {
    expect(shouldFallback(rate())).toBe(true)
    expect(shouldFallback(new ProviderError('PROVIDER_TIMEOUT', 'err.timeout', 504, true))).toBe(true)
    expect(shouldFallback(new ProviderError('PROVIDER_RESPONSE', 'err.ai_failed', 502, true))).toBe(true)
    expect(shouldFallback(new GeminiRequestError())).toBe(false)
    expect(shouldFallback(new TypeError('bug'))).toBe(false)
  })

  it('Gemini 429 -> fallback model -> Mistral answers', async () => {
    const a = fake('gemini', 'flash', [rate()]); const b = fake('gemini', 'lite', [rate()]); const c = fake('mistral', 'nemo', ['{"ok":1}'])
    expect(await new FallbackProvider([a, b, c]).complete(messages)).toBe('{"ok":1}')
    expect([a.calls.length, b.calls.length, c.calls.length]).toEqual([1, 1, 1])
  })

  it('does not fall back on a 400 bug in our request', async () => {
    const a = fake('gemini', 'flash', [new GeminiRequestError()]); const c = fake('mistral', 'nemo', ['x'])
    await expect(new FallbackProvider([a, c]).complete(messages)).rejects.toBeInstanceOf(GeminiRequestError)
    expect(c.calls.length).toBe(0)
  })

  it('skips a provider the prompt does not fit', async () => {
    const a = fake('gemini', 'flash', [rate()]); const c = fake('mistral', 'nemo', ['x'], 100)
    await expect(new FallbackProvider([a, c]).complete(messages, { maxTokens: 500 })).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMIT' })
    expect(c.calls.length).toBe(0)
  })

  it('a real 429 from Gemini (mocked fetch) ends with Mistral answering', async () => {
    const fetchMock = vi.fn(async (url: string) => url.includes('googleapis') ? fail(429, 'RESOURCE_EXHAUSTED') : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(brief) } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const provider = createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' })
    const result = await new AIService(provider).brief(source)
    expect(result.subject).toBe('RNP')
    const hosts = fetchMock.mock.calls.map((c) => new URL(String(c[0])).host)
    expect(hosts).toEqual(['generativelanguage.googleapis.com', 'generativelanguage.googleapis.com', 'api.mistral.ai'])
  })

  it('invalid JSON after the repair turn goes to the next vendor once', async () => {
    const a = fake('gemini', 'flash', ['not json', 'still not json']); const c = fake('mistral', 'nemo', [JSON.stringify(brief)])
    const result = await new AIService(new FallbackProvider([a, c])).brief(source)
    expect(result.subject).toBe('RNP')
    expect([a.calls.length, c.calls.length]).toEqual([2, 1])
  })

  it('OCR: images try Gemini vision first, PDFs skip it', async () => {
    const g = fake('gemini', 'flash', []); const m = fake('mistral', 'nemo', [])
    g.ocr = async () => { throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_busy', 429, true) }
    const chain = new FallbackProvider([g, m])
    expect((await chain.ocr(new Uint8Array([1]), 'image/png')).content).toBe('mistral ocr')
    const g2 = fake('gemini', 'flash', [])
    expect((await new FallbackProvider([g2, m]).ocr(new Uint8Array([1]), 'image/png')).content).toBe('gemini ocr')
    expect((await new FallbackProvider([g2, m]).ocr(new Uint8Array([1]), 'application/pdf')).content).toBe('mistral ocr')
  })
})

describe('provider selection and long-source threshold', () => {
  it('auto picks Gemini when its key exists, with Mistral behind it', () => {
    const p = createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' }) as FallbackProvider
    expect(p.name).toBe('gemini')
    expect(p.chain).toEqual(['gemini:gemini-3.5-flash', 'gemini:gemini-3.5-flash-lite', 'mistral:open-mistral-nemo'])
    expect(createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm', AI_PROVIDER: 'mistral' }).name).toBe('mistral')
    expect((createProvider({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'm1', GEMINI_FALLBACK_MODEL: 'none' }) as FallbackProvider).chain).toEqual(['gemini:m1'])
  })

  it('the one-call threshold comes from the provider', () => {
    const gemini = new AIService(createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' }))
    const mistral = new AIService(createProvider({ MISTRAL_API_KEY: 'm' }))
    expect(gemini.directTokens).toBeGreaterThan(LIMITS.directTokens)
    expect(mistral.directTokens).toBe(LIMITS.directTokens)
    const long = [{ id: 'a', extracted_content: 'word '.repeat(60_000) }] // ~115k estimated tokens
    expect(planBrief(long, { ...LIMITS, directTokens: gemini.directTokens }).mode).toBe('direct')
    expect(planBrief(long, { ...LIMITS, directTokens: mistral.directTokens }).mode).toBe('chunked')
  })
})

describe('gemini structured output', () => {
  it('builds a Gemini-safe schema from the zod validator (sizes kept, unsupported keywords dropped)', () => {
    const brief = geminiSchema(jsonSchemaOf(briefSchema)) as any
    expect(brief.properties.sections.minItems).toBe(2)
    expect(brief.required).toEqual(['subject', 'summary', 'sections'])
    const text = JSON.stringify(brief) + JSON.stringify(geminiSchema(jsonSchemaOf(mindmapSchema))) + JSON.stringify(geminiSchema(jsonSchemaOf(quizSchemaFor('hi'))))
    for (const banned of ['"pattern"', '"minLength"', '"maxLength"', '"$schema"', '"const"', '"default"']) expect(text).not.toContain(banned)
    expect(brief.properties.sections.items.properties.id.description).toContain('a-z0-9')
  })

  it('sends responseJsonSchema with JSON mode only', () => {
    const schema = jsonSchemaOf(briefSchema)
    expect((buildRequest('gemini-3.5-flash', messages, { json: true, jsonSchema: schema }) as any).generationConfig.responseJsonSchema.type).toBe('object')
    expect((buildRequest('gemini-3.5-flash', messages, { jsonSchema: schema }) as any).generationConfig.responseJsonSchema).toBeUndefined()
  })

  it('AIService passes the schema; a schema Gemini rejects (400) is retried once without it', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(fail(400, 'INVALID_ARGUMENT')).mockResolvedValueOnce(ok(JSON.stringify(brief)))
    vi.stubGlobal('fetch', fetchMock)
    const result = await new AIService(new GeminiProvider({ key: 'k' })).brief(source)
    expect(result.subject).toBe('RNP')
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).generationConfig)
    expect(bodies[0].responseJsonSchema).toBeDefined()
    expect(bodies[1].responseJsonSchema).toBeUndefined()
  })

  it('drops maxItems (nested ones make Gemini answer 400) but keeps minItems', () => {
    const quiz = geminiSchema(jsonSchemaOf(quizSchemaFor('en'))) as any
    expect(JSON.stringify(quiz)).not.toContain('maxItems')
    expect(quiz.properties.questions.minItems).toBe(3)
    expect(quiz.properties.questions.items.properties.type.enum).toEqual(['multiple_choice', 'true_false'])
  })
})

describe('gemini quota cooldown', () => {
  const daily = { error: { status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '29368s' }] } }

  it('reads the wait from RetryInfo, capped (per-minute 60 s, per-day 24 h)', () => {
    expect(cooldownMs(daily)).toBe(29_368_000)
    expect(cooldownMs({ error: { details: [{ '@type': 'x.RetryInfo', retryDelay: '300s' }] } })).toBe(60_000)
  })

  it('after a daily-quota 429 the model is skipped without a request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(daily), { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    const p = new GeminiProvider({ key: 'k' })
    await expect(p.complete(messages)).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMIT' })
    await expect(p.complete(messages)).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMIT' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('per-tool model routing', () => {
  const quizJson = JSON.stringify({ questions: [1, 2, 3].map((n) => ({ type: 'multiple_choice', question: `Q${n}?`, choices: ['A', 'B'], correctIndex: 0, explanation: 'Because.' })) })
  const modelOf = (url: unknown) => String(url).match(/models\/([^:]+):/)?.[1] ?? new URL(String(url)).host

  it('maps brief/report to heavy and everything else to light, in one place', async () => {
    const { TOOL_TIER } = await import('../src/ai/routing')
    expect(TOOL_TIER).toMatchObject({ brief: 'heavy', report: 'heavy', notes: 'light', flashcards: 'light', quiz: 'light', mindmap: 'light', chat: 'light', ocr: 'light' })
  })

  it('brief uses the heavy model; quiz goes straight to the light model', async () => {
    const fetchMock = vi.fn(async (url: string) => ok(url.includes('flash-lite') ? quizJson : JSON.stringify(brief)))
    vi.stubGlobal('fetch', fetchMock)
    const service = new AIService(createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' }))
    await service.brief(source)
    await service.quiz('ctx', brief as any)
    expect(fetchMock.mock.calls.map((c) => modelOf(c[0]))).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash-lite'])
  })

  it('light tasks fall back to Mistral, never to the heavy model', async () => {
    const fetchMock = vi.fn(async (url: string) => url.includes('googleapis') ? fail(503, 'UNAVAILABLE') : new Response(JSON.stringify({ choices: [{ message: { content: quizJson } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await new AIService(createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' })).quiz('ctx', brief as any)
    const models = fetchMock.mock.calls.map((c) => modelOf(c[0]))
    expect(models).not.toContain('gemini-3.5-flash')
    expect(models.at(-1)).toBe('api.mistral.ai')
  })

  it('env names: HEAVY/LIGHT win, GEMINI_MODEL/GEMINI_FALLBACK_MODEL still work', () => {
    expect((createProvider({ GEMINI_API_KEY: 'g', GEMINI_MODEL_HEAVY: 'h', GEMINI_MODEL_LIGHT: 'l', GEMINI_MODEL: 'old' }) as FallbackProvider).chain).toEqual(['gemini:h', 'gemini:l'])
    expect((createProvider({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'h2', GEMINI_FALLBACK_MODEL: 'l2' }) as FallbackProvider).chain).toEqual(['gemini:h2', 'gemini:l2'])
  })

  it('image reading uses the light model', async () => {
    const fetchMock = vi.fn(async (_url: string) => ok('text from image'))
    vi.stubGlobal('fetch', fetchMock)
    const result = await createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' }).ocr(new Uint8Array([1, 2]), 'image/png')
    expect(result.content).toBe('text from image')
    expect(modelOf(fetchMock.mock.calls[0][0])).toBe('gemini-3.5-flash-lite')
  })

  it('after the heavy model hits its daily quota: one log line, later briefs skip it silently', async () => {
    const daily = { error: { status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3600s' }] } }
    const fetchMock = vi.fn(async (url: string) => url.includes('flash-lite') ? ok(JSON.stringify(brief)) : new Response(JSON.stringify(daily), { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const service = new AIService(createProvider({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm' }))
    for (let i = 0; i < 3; i++) await service.brief(source)
    expect(fetchMock.mock.calls.map((c) => modelOf(c[0]))).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'])
    const lines = warn.mock.calls.map((c) => String(c[0]))
    expect(lines.filter((l) => l === 'gemini quota reached')).toHaveLength(1)
    expect(lines.filter((l) => l === 'ai answered by fallback')).toHaveLength(1)
  })
})
