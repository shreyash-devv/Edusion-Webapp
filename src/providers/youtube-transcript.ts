import { fetchWithTimeout, readJson } from '../lib/http'
import { ProviderError, ValidationError } from '../lib/errors'

type TranscriptResponse = {
  video_id?: string
  language?: string
  transcript?: Array<{ text?: string; start?: number; duration?: number }>
  metadata?: { title?: string; author_name?: string; author_url?: string; thumbnail_url?: string }
  length_seconds?: number | null
  lengthText?: string | null
}

export class YouTubeTranscriptProvider {
  constructor(private key: string) {
    if (!key) throw new ProviderError('PROVIDER_AUTH', 'err.yt_config', 503)
  }
  async extract(input: string) {
    const videoId = this.videoId(input)
    const url = new URL('https://transcriptapi.com/api/v2/youtube/transcript')
    url.searchParams.set('video_url', videoId)
    url.searchParams.set('format', 'json')
    url.searchParams.set('include_timestamp', 'true')
    url.searchParams.set('send_metadata', 'true')
    const response = await fetchWithTimeout(url.toString(), { headers: { Authorization: `Bearer ${this.key}`, Accept: 'application/json' } }, { timeoutMs: 45_000, retries: 2 })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new ProviderError('PROVIDER_AUTH', 'err.yt_auth', 503)
      if (response.status === 404) throw new ProviderError('EXTRACTION_FAILED', 'err.yt_none', 422)
      if (response.status === 422 || response.status === 400) throw new ValidationError('err.yt_invalid')
      if (response.status === 429) throw new ProviderError('PROVIDER_RATE_LIMIT', 'err.yt_busy', 429, true)
      throw new ProviderError('PROVIDER_RESPONSE', 'err.yt_failed', 502, response.status >= 500)
    }
    const data = await readJson(response) as TranscriptResponse
    const segments = data.transcript
    if (!Array.isArray(segments) || !segments.length) throw new ProviderError('EXTRACTION_FAILED', 'err.yt_empty', 422)
    const content = segments.map((s) => `[${this.time(s.start ?? 0)}] ${String(s.text ?? '').trim()}`).filter((s) => s.length > 10).join('\n')
    if (!content.trim()) throw new ProviderError('EXTRACTION_FAILED', 'err.yt_empty', 422)
    return { name: data.metadata?.title || `YouTube · ${videoId}`, content, metadata: { videoId, language: data.language, durationSeconds: data.length_seconds, duration: data.lengthText, ...data.metadata } }
  }
  videoId(input: string) {
    const value = input.trim()
    if (/^[\w-]{11}$/.test(value)) return value
    try {
      const url = new URL(value.startsWith('http') ? value : `https://${value}`)
      const id = url.hostname === 'youtu.be' ? url.pathname.slice(1).split('/')[0] : url.searchParams.get('v') || url.pathname.match(/\/(?:shorts|embed)\/([\w-]{11})/)?.[1]
      if (id && /^[\w-]{11}$/.test(id)) return id
    } catch {}
    throw new ValidationError('err.yt_url')
  }
  private time(seconds: number) { const h=Math.floor(seconds/3600); const m=Math.floor((seconds%3600)/60); const s=Math.floor(seconds%60); return h ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${m}:${String(s).padStart(2,'0')}` }
}
