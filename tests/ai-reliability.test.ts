import { afterEach, describe, expect, it, vi } from 'vitest'
import { backoffDelay, fetchWithRetry, mapLimit, parseRetryAfter } from '../src/lib/retry'
import { LIMITS, callTimeoutMs, cutPoint, estimateTokens, planBrief, sourceSignature, splitSources } from '../src/services/chunking'
import { AIService, passagesOf, previousDigest } from '../src/services/ai'
import { MistralProvider } from '../src/providers/mistral'
import { createProvider } from '../src/ai'
import { notesSchema } from '../src/validation/schemas'
import type { AIProvider, ChatMessage, CompleteOptions } from '../src/ai/provider'

afterEach(() => vi.unstubAllGlobals())

const res = (status: number, headers: Record<string, string> = {}, body = '{}') => new Response(body, { status, headers })
const noSleep = () => { const waits: number[] = []; return { waits, sleep: async (ms: number) => { waits.push(ms) } } }

describe('retry/backoff', () => {
  it('parses Retry-After as seconds or an HTTP date', () => {
    expect(parseRetryAfter('3')).toBe(3000)
    expect(parseRetryAfter('1.5')).toBe(1500)
    expect(parseRetryAfter(new Date(10_000 + 7000).toUTCString(), 10_000)).toBe(7000)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
  })

  it('backs off exponentially with jitter inside [half, full] and caps the delay', () => {
    expect(backoffDelay(0, 1000, 20_000, () => 0)).toBe(500)
    expect(backoffDelay(0, 1000, 20_000, () => 1)).toBe(1000)
    expect(backoffDelay(3, 1000, 20_000, () => 1)).toBe(8000)
    expect(backoffDelay(10, 1000, 20_000, () => 1)).toBe(20_000)
  })

  it('retries 429/503 honouring Retry-After, then returns the success', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(res(429, { 'retry-after': '2' }))
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(200, {}, '{"ok":true}'))
    vi.stubGlobal('fetch', fetchMock)
    const { waits, sleep } = noSleep()
    const response = await fetchWithRetry('https://x.test', {}, { attempts: 3, sleep, random: () => 0.5, baseDelayMs: 1000 })
    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(waits).toEqual([2000, 1500])
  })

  it('stops after the attempt limit and hands back the last response (no endless loop)', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => res(429))
    vi.stubGlobal('fetch', fetchMock)
    const { waits, sleep } = noSleep()
    const response = await fetchWithRetry('https://x.test', {}, { attempts: 3, sleep })
    expect(response.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(waits).toHaveLength(2)
  })

  it('does not wait when Retry-After is longer than the cap', async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(429, { 'retry-after': '120' }))
    vi.stubGlobal('fetch', fetchMock)
    const { waits, sleep } = noSleep()
    const response = await fetchWithRetry('https://x.test', {}, { attempts: 4, sleep, maxDelayMs: 15_000 })
    expect(response.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(waits).toEqual([])
  })

  it('never retries client errors, and respects a shouldRetry veto', async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(400))
    vi.stubGlobal('fetch', fetchMock)
    await fetchWithRetry('https://x.test', {}, { attempts: 3, sleep: noSleep().sleep })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const zero = vi.fn().mockResolvedValue(res(429, { 'x-ratelimit-limit-req-minute': '0' }))
    vi.stubGlobal('fetch', zero)
    await fetchWithRetry('https://x.test', {}, { attempts: 3, sleep: noSleep().sleep, shouldRetry: (r) => r.headers.get('x-ratelimit-limit-req-minute') !== '0' })
    expect(zero).toHaveBeenCalledTimes(1)
  })

  it('retries network errors and maps a final timeout to PROVIDER_TIMEOUT', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const fetchMock = vi.fn().mockRejectedValue(abort)
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchWithRetry('https://x.test', {}, { attempts: 2, sleep: noSleep().sleep })).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', retryable: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up early when the next wait would pass the deadline', async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(503, { 'retry-after': '10' }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await fetchWithRetry('https://x.test', {}, { attempts: 5, sleep: noSleep().sleep, deadlineMs: 5000 })
    expect(response.status).toBe(503)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('mapLimit keeps order and never exceeds the concurrency limit', async () => {
    let inFlight = 0
    let peak = 0
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      inFlight++; peak = Math.max(peak, inFlight)
      await new Promise((r) => setTimeout(r, n * 2))
      inFlight--
      return n * 10
    })
    expect(out).toEqual([50, 10, 40, 20, 30])
    expect(peak).toBe(2)
  })
})

describe('Mistral provider errors', () => {
  it('fails fast with a plan message when the model has zero quota', async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(429, { 'x-ratelimit-limit-req-minute': '0' }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(new MistralProvider({ key: 'k' }).complete([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({ key: 'err.ai_plan', retryable: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('PDF OCR without quota explains the plan limit instead of "busy"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(429, { 'x-ratelimit-limit-req-minute': '0' })))
    await expect(new MistralProvider({ key: 'k' }).ocr(new Uint8Array([37, 80, 68, 70]), 'application/pdf')).rejects.toMatchObject({ key: 'err.ocr_plan', retryable: false })
  })

  it('image OCR without quota falls back to the vision model', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(res(429, { 'x-ratelimit-limit-req-minute': '0' }))
      .mockResolvedValueOnce(res(200, {}, JSON.stringify({ choices: [{ message: { content: 'Mitochondria make ATP.' } }] })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await new MistralProvider({ key: 'k', visionModel: 'pixtral-12b-latest' }).ocr(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png')
    expect(result.content).toBe('Mitochondria make ATP.')
    expect(result.metadata.extraction).toBe('mistral-vision')
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).model).toBe('pixtral-12b-latest')
  })

  it('selects the provider from AI_PROVIDER (default mistral) and rejects unknown ones', () => {
    expect(createProvider({ MISTRAL_API_KEY: 'k' }).name).toBe('mistral')
    expect(createProvider({ MISTRAL_API_KEY: 'k', AI_PROVIDER: 'Mistral' }).name).toBe('mistral')
    expect(() => createProvider({ MISTRAL_API_KEY: 'k', AI_PROVIDER: 'nope' })).toThrow()
  })
})

describe('chunk planner', () => {
  const lines = (n: number, len = 60) => Array.from({ length: n }, (_, i) => `[${i}:00] ${'word '.repeat(Math.ceil(len / 5))}`.slice(0, len)).join('\n')

  it('sends a 2-hour transcript (~135k chars) in one call', () => {
    const transcript = lines(2950, 45) // ≈ 135k chars, like the measured lecture
    const plan = planBrief([{ id: 'a', extracted_content: transcript }])
    expect(plan.mode).toBe('direct')
    expect(plan.estTokens).toBeLessThanOrEqual(LIMITS.directTokens)
  })

  it('splits long material into contiguous chunks cut at line ends', () => {
    const text = lines(9000, 60) // ≈ 549k chars
    const plan = planBrief([{ id: 'a', extracted_content: text }, { id: 'b', extracted_content: 'short source' }])
    expect(plan.mode).toBe('chunked')
    const a = plan.chunks.filter((c) => c.source === 0)
    expect(a[0].start).toBe(0)
    expect(a.at(-1)!.end).toBe(text.length)
    for (let i = 1; i < a.length; i++) expect(a[i].start).toBe(a[i - 1].end)
    for (const c of a.slice(0, -1)) expect(text[c.end - 1]).toBe('\n')
    for (const c of a) expect(estimateTokens(text.slice(c.start, c.end))).toBeLessThanOrEqual(LIMITS.chunkTokens * 1.05)
    expect(plan.chunks.some((c) => c.source === 1)).toBe(true)
    expect(plan.noteTokens).toBeGreaterThanOrEqual(LIMITS.minNoteTokens)
    expect(plan.noteTokens * plan.chunks.length).toBeLessThanOrEqual(Math.max(LIMITS.evidenceTokens, LIMITS.minNoteTokens * plan.chunks.length))
  })

  it('grows chunks for very long material and refuses what cannot fit', () => {
    const big = 'x'.repeat(4_000_000)
    const plan = planBrief([{ id: 'a', extracted_content: big }])
    expect(plan.chunks.length).toBeLessThanOrEqual(LIMITS.maxChunks)
    const huge = planBrief([{ id: 'a', extracted_content: 'y'.repeat(9_000_000) }])
    expect(huge.mode).toBe('chunked')
    expect(huge.chunks).toEqual([])
  })

  it('counts Devanagari more heavily than ASCII', () => {
    expect(estimateTokens('नमस्ते दुनिया')).toBeGreaterThan(estimateTokens('hello world!!'))
  })

  it('cuts at a newline or sentence end, and always moves forward', () => {
    const text = 'First sentence. Second sentence.\nThird line here.'
    expect(text.slice(0, cutPoint(text, 0, 40))).toBe('First sentence. Second sentence.\n')
    expect(cutPoint('abcdefghij', 0, 5)).toBe(5)
    expect(splitSources([{ id: 'a', extracted_content: '' }], 1000)).toEqual([])
  })

  it('signature changes when sources change', () => {
    const one = sourceSignature([{ id: 'a', extracted_content: 'hello' }])
    expect(sourceSignature([{ id: 'a', extracted_content: 'hello' }])).toBe(one)
    expect(sourceSignature([{ id: 'a', extracted_content: 'hello!' }])).not.toBe(one)
    expect(sourceSignature([{ id: 'a', extracted_content: 'hello' }, { id: 'b', extracted_content: 'x' }])).not.toBe(one)
  })

  it('sizes call timeouts to the work, within bounds', () => {
    expect(callTimeoutMs(1000, 1500)).toBeGreaterThan(55_000)
    expect(callTimeoutMs(1000, 1500)).toBeLessThan(65_000)
    expect(callTimeoutMs(135_000, 4000)).toBe(110_000)
    expect(callTimeoutMs(100, 100)).toBe(30_000)
  })

  it('cuts long transcripts into chat passages so later parts can be found', () => {
    const p = passagesOf(lines(3000, 45))
    expect(p.length).toBeGreaterThan(50)
    expect(Math.max(...p.map((x) => x.length))).toBeLessThan(2800)
  })
})

describe('notes and regeneration', () => {
  it('flattens object-shaped notes instead of failing the brief', () => {
    const parsed = notesSchema.parse({ notes: [{ timestamp: '1:38:59', topic: 'Dropout', details: [{ description: 'masks change every pass' }] }, 'plain note', ''] })
    expect(parsed.notes).toHaveLength(2)
    expect(parsed.notes[0]).toContain('1:38:59')
    expect(parsed.notes[0]).toContain('masks change every pass')
  })

  class FakeProvider implements AIProvider {
    name = 'fake'; contextTokens = 128_000
    calls: Array<{ messages: ChatMessage[]; options?: CompleteOptions }> = []
    constructor(private reply: unknown) {}
    async complete(messages: ChatMessage[], options?: CompleteOptions) { this.calls.push({ messages, options }); return JSON.stringify(this.reply) }
    async ocr() { return { content: '', metadata: {} } }
  }
  const brief = { subject: 'S', summary: 'x', sections: [] } as any
  const cards = { flashcards: [{ question: 'Q new 1', answer: 'A', source: 's' }, { question: 'Q new 2', answer: 'A', source: 's' }, { question: 'Q new 3', answer: 'A', source: 's' }, { question: 'Q new 4', answer: 'A', source: 's' }] }

  it('normal generation is stable; regeneration is varied and sees the previous version', async () => {
    const fake = new FakeProvider(cards)
    const service = new AIService(fake)
    await service.flashcards('<SOURCE>text</SOURCE>', brief, 'en')
    await service.flashcards('<SOURCE>text</SOURCE>', brief, 'en', [{ question: 'What is ATP?', answer: 'a', source: 's' }])
    const [normal, regen] = fake.calls
    expect(normal.options?.temperature).toBe(0.3)
    expect(normal.options?.seed).toBeUndefined()
    expect(normal.messages[0].content).not.toContain('REGENERATION')
    expect(regen.options?.temperature).toBeGreaterThanOrEqual(0.7)
    expect(typeof regen.options?.seed).toBe('number')
    expect(regen.messages[0].content).toContain('REGENERATION')
    expect(regen.messages[1].content).toContain('<PREVIOUS_VERSION>')
    expect(regen.messages[1].content).toContain('What is ATP?')
  })

  it('repairs invalid JSON once, then reports a format error (no loop)', async () => {
    const fake = new FakeProvider({ wrong: true })
    await expect(new AIService(fake).flashcards('ctx', brief, 'en')).rejects.toMatchObject({ key: 'err.ai_format' })
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls[1].messages.at(-1)!.content).toContain('failed validation')
  })

  it('digests previous versions of every asset type', () => {
    expect(previousDigest('quiz', [{ question: 'Q1' }])).toContain('Q1')
    expect(previousDigest('report', { title: 'T', sections: [{ heading: 'H' }] })).toContain('H')
    expect(previousDigest('mindmap', { root: 'R', nodes: [{ label: 'L' }] })).toContain('L')
    expect(previousDigest('brief', { subject: 'S', sections: [{ title: 'T', items: [{ body: 'b' }] }] })).toContain('T')
  })
})
