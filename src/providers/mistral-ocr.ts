import { fetchWithTimeout, readJson } from '../lib/http'
import { ProviderError } from '../lib/errors'

type OcrResponse = { pages?: Array<{ index?: number; markdown?: string; blocks?: Array<{ type?: string; content?: string }> }> }

function base64(bytes: Uint8Array) {
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(binary)
}

export class MistralOcrProvider {
  constructor(private key: string, private model = 'mistral-ocr-latest') {
    if (!key) throw new ProviderError('PROVIDER_AUTH', 'OCR service is not configured.', 503)
  }
  async extract(bytes: Uint8Array, mime: string) {
    const kind = mime.startsWith('image/') ? 'image_url' : 'document_url'
    const dataUrl = `data:${mime};base64,${base64(bytes)}`
    const response = await fetchWithTimeout('https://api.mistral.ai/v1/ocr', {
      method: 'POST', headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, document: { type: kind, [kind]: dataUrl }, include_image_base64: false, table_format: 'markdown', extract_header: true, extract_footer: true })
    }, { timeoutMs: 110_000, retries: 1 })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new ProviderError('PROVIDER_AUTH', 'OCR credentials were rejected.', 503)
      if (response.status === 429) throw new ProviderError('PROVIDER_RATE_LIMIT', 'OCR is busy. Please retry shortly.', 429, true)
      if (response.status === 400 || response.status === 422) throw new ProviderError('EXTRACTION_FAILED', 'This file could not be read by OCR.', 422)
      throw new ProviderError('PROVIDER_RESPONSE', 'OCR could not process this file.', 502, response.status >= 500)
    }
    const data = await readJson(response) as OcrResponse
    const pages = data.pages ?? []
    const content = pages.map((p, i) => `## Page ${p.index ?? i + 1}\n\n${p.markdown ?? p.blocks?.map((b) => b.content ?? '').join('\n') ?? ''}`).join('\n\n').trim()
    if (!content) throw new ProviderError('EXTRACTION_FAILED', 'No readable text was found in this file.', 422)
    return { content, metadata: { pages: pages.length, extraction: 'mistral-ocr' } }
  }
}
