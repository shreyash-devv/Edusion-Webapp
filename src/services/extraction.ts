import { strFromU8, unzipSync } from 'fflate'
import { ValidationError } from '../lib/errors'
import { AppError, ProviderError } from '../lib/errors'
import type { AIProvider, OcrResult } from '../ai/provider'
import type { SourceType } from '../types/models'
import { readPdf } from './pdf'
import { formatPages, ocrLanguages } from './pdf-text'

/** Scanned pages one PDF may send to OCR (env PDF_OCR_MAX_PAGES). */
export const DEFAULT_MAX_OCR_PAGES = 30

export type ExtractOptions = {
  /** false when the OCR model is known to have no quota (or is switched off) */
  useOcrModel?: boolean
  maxOcrPages?: number
  /** interface language: a hint for the browser's OCR languages */
  uiLang?: string
}

/** pendingOcr: these scanned pages still need OCR in the browser; content holds the text pages so far. */
export type UploadResult = OcrResult & {
  pendingOcr?: { pages: number[]; pageCount: number; langs: string[] }
  /** the OCR model answered "no quota": remember it so later uploads don't call it */
  ocrNoQuota?: boolean
}

const ALLOWED = {
  'application/pdf': { type: 'pdf', extensions: ['pdf'] },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { type: 'docx', extensions: ['docx'] },
  'text/plain': { type: 'text', extensions: ['txt','md'] },
  'text/markdown': { type: 'text', extensions: ['md'] },
  'image/png': { type: 'image', extensions: ['png'] },
  'image/jpeg': { type: 'image', extensions: ['jpg','jpeg'] },
  'image/webp': { type: 'image', extensions: ['webp'] }
} as const

const extension = (name:string) => name.toLowerCase().split('.').pop() || ''
const starts = (b:Uint8Array, sig:number[]) => sig.every((v,i)=>b[i]===v)

export function validateUpload(file: File, maxBytes = 10 * 1024 * 1024) {
  if (!file.size) throw new ValidationError('err.file_empty')
  if (file.size > maxBytes) throw new ValidationError('err.file_too_big',undefined,{mb:Math.floor(maxBytes/1024/1024)})
  const config = ALLOWED[file.type as keyof typeof ALLOWED]
  if (!config || !config.extensions.includes(extension(file.name) as never)) throw new ValidationError('err.file_type')
  return config.type as SourceType
}

/**
 * PDF: the text layer is read for free (no AI). Scanned pages, and pages whose text layer is garbage,
 * go to the OCR model if it is usable, else back to the browser to OCR (pendingOcr).
 */
export async function extractPdf(bytes: Uint8Array, ocr: Pick<AIProvider, 'ocr'>, options: ExtractOptions = {}): Promise<UploadResult> {
  // the header may follow a little junk; PDF readers accept "%PDF-" within the first 1 KB
  const head = String.fromCharCode(...bytes.subarray(0, 1024))
  if (!head.includes('%PDF-')) throw new ValidationError('err.pdf_bad')
  const doc = await readPdf(bytes)
  const textPages = doc.pages.filter((p) => p.kind === 'text' && p.text)
  const scanned = doc.pages.filter((p) => p.kind === 'scanned').map((p) => p.page)
  const metadata = { pages: doc.pageCount, textPages: textPages.length, scannedPages: scanned.length, extraction: 'pdf-text' }
  const content = formatPages(textPages)
  if (!scanned.length) {
    if (!content) throw new ValidationError('err.pdf_empty')
    return { content, metadata }
  }
  const max = options.maxOcrPages ?? DEFAULT_MAX_OCR_PAGES
  if (scanned.length > max) throw new ValidationError('err.pdf_ocr_limit', undefined, { count: scanned.length, max })
  let ocrNoQuota = false
  if (options.useOcrModel !== false) {
    try {
      const result = await ocr.ocr(bytes, 'application/pdf', { pages: scanned })
      const pages = [...textPages, ...(result.pages ?? []).filter((p) => scanned.includes(p.page))]
      const merged = formatPages(pages)
      if (merged) return { content: merged, metadata: { ...metadata, extraction: 'pdf-text+mistral-ocr' } }
    } catch (error) {
      ocrNoQuota = error instanceof AppError && error.key === 'err.ocr_plan'
      // any OCR-model failure (no quota, busy, down): the browser can still read the pages
      if (!(error instanceof ProviderError) && !(error instanceof AppError)) console.warn('pdf ocr failed', (error as Error)?.message)
    }
  }
  return {
    content, ocrNoQuota,
    metadata: { ...metadata, ocrPending: scanned },
    pendingOcr: { pages: scanned, pageCount: doc.pageCount, langs: ocrLanguages(options.uiLang ?? 'en', doc.sample) }
  }
}

export async function extractUpload(file: File, bytes: Uint8Array, type: SourceType, ocr: Pick<AIProvider, 'ocr'>, options: ExtractOptions = {}): Promise<UploadResult> {
  if (type === 'pdf') return extractPdf(bytes, ocr, options)
  if (type === 'docx') {
    if (!starts(bytes,[0x50,0x4b])) throw new ValidationError('err.docx_bad')
    try {
      const zip=unzipSync(bytes); const xml=zip['word/document.xml']; if(!xml) throw new Error('Missing document.xml')
      const markup=strFromU8(xml)
      const content=markup.replace(/<w:tab\s*\/>/g,'\t').replace(/<w:br\s*\/>/g,'\n').replace(/<\/w:p>/g,'\n\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\n{3,}/g,'\n\n').trim()
      if (!content) throw new ValidationError('err.docx_empty')
      return { content, metadata: { characters: content.length, extraction: 'docx-xml' } }
    } catch (error) { if(error instanceof ValidationError) throw error; throw new ValidationError('err.docx_corrupt') }
  }
  if (type === 'text') {
    if (bytes.subarray(0,Math.min(bytes.length,4096)).includes(0)) throw new ValidationError('err.not_text')
    const content=new TextDecoder('utf-8',{ fatal: false, ignoreBOM: false }).decode(bytes).trim()
    if(content.length<1) throw new ValidationError('err.text_empty')
    return { content, metadata: { characters: content.length, words: content.split(/\s+/).length, extraction:'utf-8' } }
  }
  const mime=file.type
  const valid = mime==='image/png' ? starts(bytes,[0x89,0x50,0x4e,0x47]) : mime==='image/jpeg' ? starts(bytes,[0xff,0xd8,0xff]) : mime==='image/webp' ? starts(bytes,[0x52,0x49,0x46,0x46]) && String.fromCharCode(...bytes.slice(8,12))==='WEBP' : false
  if(!valid) throw new ValidationError('err.image_bad')
  const result = await ocr.ocr(bytes,mime,{ useOcrModel: options.useOcrModel })
  return { ...result, ocrNoQuota: result.metadata.ocrNoQuota === true }
}
