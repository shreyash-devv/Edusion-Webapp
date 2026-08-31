import type { z } from 'zod'
import { fetchWithTimeout, readJson } from '../lib/http'
import { ProviderError } from '../lib/errors'
import { briefPrompt, chatPrompt, flashcardsPrompt, mindmapPrompt, notesPrompt, quizPrompt, reportPrompt } from '../prompts'
import { briefSchema, chatSchema, flashcardsSchema, mindmapSchema, notesSchema, quizSchema, reportSchema } from '../validation/schemas'
import type { BriefContent } from '../types/models'

type SourceContext = { id: string; name: string; type: string; extracted_content: string; metadata: string }
type MistralResponse = { choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }> }

function parseJsonText(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(cleaned) } catch {
    const start = cleaned.indexOf('{'); const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) { try { return JSON.parse(cleaned.slice(start, end + 1)) } catch {} }
    throw new ProviderError('PROVIDER_RESPONSE', 'The AI returned malformed structured output. Please retry.', 502, true)
  }
}

export class MistralAIService {
  constructor(private key: string, private model = 'mistral-small-latest') {
    if (!key) throw new ProviderError('PROVIDER_AUTH', 'AI service is not configured.', 503)
  }

  private async json<T>(system: string, user: string, schema: z.ZodType<T>, retry = true): Promise<T> {
    const response = await fetchWithTimeout('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, temperature: 0.1, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] })
    }, { timeoutMs: 90_000, retries: 1 })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new ProviderError('PROVIDER_AUTH', 'The AI service credentials were rejected.', 503)
      if (response.status === 429) throw new ProviderError('PROVIDER_RATE_LIMIT', 'The AI service is busy. Please retry shortly.', 429, true)
      throw new ProviderError('PROVIDER_RESPONSE', 'The AI service could not complete this request.', 502, response.status >= 500)
    }
    const raw = await readJson(response) as MistralResponse
    const content = raw.choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => p.text ?? '').join('') : ''
    if (!text) throw new ProviderError('PROVIDER_RESPONSE', 'The AI returned an empty response.', 502, true)
    const parsed = parseJsonText(text)
    const result = schema.safeParse(parsed)
    if (result.success) return result.data
    if (retry) return this.json(system, `${user}\n\nYour last response failed validation. Return corrected JSON only. Validation: ${result.error.issues.map((i) => i.message).join('; ')}`, schema, false)
    throw new ProviderError('PROVIDER_RESPONSE', 'The AI response did not match the required format.', 502, true)
  }

  private formatSources(sources: SourceContext[]) {
    return sources.map((s) => `\n<SOURCE id="${s.id}" name="${s.name}" type="${s.type}">\n${s.extracted_content}\n</SOURCE>`).join('\n')
  }

  private chunks(sources: SourceContext[], maxChars = 38_000) {
    const chunks: string[] = []
    for (const source of sources) {
      const header = `<SOURCE name="${source.name}" type="${source.type}">\n`
      const paragraphs = source.extracted_content.split(/\n{2,}|(?=^#{1,4}\s)/m)
      let current = header
      for (const paragraph of paragraphs) {
        if (current.length + paragraph.length > maxChars && current.length > header.length) { chunks.push(current + '\n</SOURCE>'); current = header }
        if (paragraph.length > maxChars) {
          const sentences = paragraph.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) ?? [paragraph]
          for (const sentence of sentences) { if (current.length + sentence.length > maxChars) { chunks.push(current + '\n</SOURCE>'); current = header } current += sentence }
        } else current += paragraph + '\n\n'
      }
      if (current.length > header.length) chunks.push(current + '\n</SOURCE>')
    }
    return chunks
  }

  private async managedContext(sources: SourceContext[]) {
    const full = this.formatSources(sources)
    if (full.length <= 70_000) return full
    const chunks = this.chunks(sources)
    const notes: string[] = []
    for (let i = 0; i < chunks.length; i++) {
      const result = await this.json(notesPrompt, `Chunk ${i + 1}/${chunks.length}:\n${chunks[i]}`, notesSchema)
      notes.push(...result.notes.map((n) => `[Chunk ${i + 1}; source-preserving note] ${n}`))
    }
    let evidence = notes.join('\n')
    while (evidence.length > 68_000) {
      const groups = evidence.match(/[\s\S]{1,36_000}(?:\n|$)/g) ?? [evidence]
      const condensed: string[] = []
      for (let i = 0; i < groups.length; i++) {
        const result = await this.json(notesPrompt, `Consolidate these source-labeled evidence notes without dropping unique facts. Part ${i + 1}/${groups.length}:\n${groups[i]}`, notesSchema)
        condensed.push(...result.notes)
      }
      evidence = condensed.join('\n')
    }
    return `<COMPRESSED_EVIDENCE generated_from_all_source_chunks="true">\n${evidence}\n</COMPRESSED_EVIDENCE>`
  }

  async brief(sources: SourceContext[]) { const context = await this.managedContext(sources); const result = await this.json(briefPrompt, context, briefSchema); return { ...result, sourceCount: sources.length } }
  async flashcards(sources: SourceContext[], brief: BriefContent) { return (await this.json(flashcardsPrompt, `${await this.managedContext(sources)}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>`, flashcardsSchema)).flashcards }
  async quiz(sources: SourceContext[], brief: BriefContent) { return (await this.json(quizPrompt, `${await this.managedContext(sources)}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>`, quizSchema)).questions }
  async report(sources: SourceContext[], brief: BriefContent) { return this.json(reportPrompt, `${await this.managedContext(sources)}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>`, reportSchema) }
  async mindmap(sources: SourceContext[], brief: BriefContent) { return this.json(mindmapPrompt, `${await this.managedContext(sources)}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>`, mindmapSchema) }
  async chat(sources: SourceContext[], brief: BriefContent, history: Array<{role:string;content:string}>, question: string) {
    const terms = new Set(question.toLowerCase().split(/\W+/).filter((w) => w.length > 3))
    const passages = sources.flatMap((s) => s.extracted_content.split(/\n{2,}/).map((text) => ({ name:s.name,text,score:[...terms].filter((t) => text.toLowerCase().includes(t)).length }))).sort((a,b)=>b.score-a.score).slice(0,18)
    const relevant = passages.map((p) => `<PASSAGE source="${p.name}">${p.text}</PASSAGE>`).join('\n').slice(0,55_000)
    return this.json(chatPrompt, `${relevant}\n<EDUSION_BRIEF>${JSON.stringify(brief)}</EDUSION_BRIEF>\n<HISTORY>${JSON.stringify(history.slice(-12))}</HISTORY>\n<QUESTION>${question}</QUESTION>`, chatSchema)
  }
}
