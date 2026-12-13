/* Pure planning helpers for long sources (no I/O; unit-tested).

   Measured on open-mistral-nemo (128k context): a 1 h 56 min lecture transcript with
   timestamps is 135k characters = 49.5k prompt tokens (2.7 chars/token) and one brief
   call over all of it took 28 s. So anything up to ~80k estimated tokens is sent in ONE
   call; only longer material is split into chunks that a brief job reads step by step. */

export type PlanSource = { id: string; extracted_content: string }
export type ChunkRef = { source: number; start: number; end: number }
export type BriefPlan = { mode: 'direct' | 'chunked'; chunks: ChunkRef[]; noteTokens: number; estTokens: number }

/** Conservative token estimate: ASCII ~2.6 chars/token (timestamps, code), other scripts ~1 char/token. */
export function estimateTokens(text: string) {
  let ascii = 0
  let other = 0
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) < 128) ascii++
    else other++
  }
  return Math.ceil(ascii / 2.6 + other)
}

export const LIMITS = {
  /** one call when all sources fit in this many tokens */
  directTokens: 80_000,
  /** target size of one chunk */
  chunkTokens: 22_000,
  /** a chunk never grows beyond this (stays well inside a 128k context) */
  maxChunkTokens: 40_000,
  maxChunks: 60,
  /** total size of the notes that the final brief call reads */
  evidenceTokens: 24_000,
  minNoteTokens: 500,
  maxNoteTokens: 2_500
}

/** Where to cut text near `target` without splitting a line/sentence when possible. */
export function cutPoint(text: string, start: number, target: number) {
  if (target >= text.length) return text.length
  const floor = start + Math.floor((target - start) * 0.6)
  for (const sep of ['\n\n', '\n', '. ', '? ', '! ', '। ', ' ']) {
    const at = text.lastIndexOf(sep, target - sep.length)
    if (at >= floor) return at + sep.length
  }
  return target
}

/** Splits every source into chunks of about `chunkTokens` tokens. */
export function splitSources(sources: PlanSource[], chunkTokens: number): ChunkRef[] {
  const chunks: ChunkRef[] = []
  sources.forEach((source, index) => {
    const text = source.extracted_content || ''
    if (!text.trim()) return
    const tokens = Math.max(1, estimateTokens(text))
    const chunkChars = Math.max(2_000, Math.floor((chunkTokens * text.length) / tokens))
    let start = 0
    while (start < text.length) {
      const end = cutPoint(text, start, start + chunkChars)
      chunks.push({ source: index, start, end })
      start = end
    }
  })
  return chunks
}

export function planBrief(sources: PlanSource[], limits = LIMITS): BriefPlan {
  const estTokens = sources.reduce((sum, s) => sum + estimateTokens(s.extracted_content || ''), 0)
  if (estTokens <= limits.directTokens) return { mode: 'direct', chunks: [], noteTokens: 0, estTokens }
  let chunkTokens = limits.chunkTokens
  let chunks = splitSources(sources, chunkTokens)
  // very long material: grow the chunks (up to the cap) rather than make hundreds of calls
  while (chunks.length > limits.maxChunks && chunkTokens < limits.maxChunkTokens) {
    chunkTokens = Math.min(limits.maxChunkTokens, Math.ceil(chunkTokens * 1.5))
    chunks = splitSources(sources, chunkTokens)
  }
  if (chunks.length > limits.maxChunks) return { mode: 'chunked', chunks: [], noteTokens: 0, estTokens }
  const noteTokens = Math.max(limits.minNoteTokens, Math.min(limits.maxNoteTokens, Math.floor(limits.evidenceTokens / chunks.length)))
  return { mode: 'chunked', chunks, noteTokens, estTokens }
}

/** Changes whenever the set of readable sources (or their text) changes. */
export function sourceSignature(sources: PlanSource[]) {
  let hash = 2166136261
  const input = sources.map((s) => `${s.id}:${(s.extracted_content || '').length}:${(s.extracted_content || '').slice(0, 64)}`).join('|')
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${sources.length}-${(hash >>> 0).toString(16)}`
}

/** Per-call timeout sized to the work: base + prompt reading + generation, capped. */
export function callTimeoutMs(promptChars: number, maxTokens: number) {
  const promptTokens = promptChars / 2.6
  return Math.round(Math.min(110_000, Math.max(30_000, 15_000 + promptTokens * 0.6 + maxTokens * 30)))
}
