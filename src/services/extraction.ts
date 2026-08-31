import { strFromU8, unzipSync } from 'fflate'
import { ValidationError } from '../lib/errors'
import { MistralOcrProvider } from '../providers/mistral-ocr'
import type { SourceType } from '../types/models'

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
  if (!file.size) throw new ValidationError('The selected file is empty.')
  if (file.size > maxBytes) throw new ValidationError(`Files must be ${Math.floor(maxBytes/1024/1024)} MB or smaller.`)
  const config = ALLOWED[file.type as keyof typeof ALLOWED]
  if (!config || !config.extensions.includes(extension(file.name) as never)) throw new ValidationError('Unsupported file. Use PDF, DOCX, TXT, MD, PNG, JPG, or WebP.')
  return config.type as SourceType
}

export async function extractUpload(file: File, bytes: Uint8Array, type: SourceType, ocr: MistralOcrProvider) {
  if (type === 'pdf') {
    if (!starts(bytes,[0x25,0x50,0x44,0x46])) throw new ValidationError('The PDF signature is invalid or the file is corrupt.')
    return ocr.extract(bytes,'application/pdf')
  }
  if (type === 'docx') {
    if (!starts(bytes,[0x50,0x4b])) throw new ValidationError('The DOCX signature is invalid or the file is corrupt.')
    try {
      const zip=unzipSync(bytes); const xml=zip['word/document.xml']; if(!xml) throw new Error('Missing document.xml')
      const markup=strFromU8(xml)
      const content=markup.replace(/<w:tab\s*\/>/g,'\t').replace(/<w:br\s*\/>/g,'\n').replace(/<\/w:p>/g,'\n\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\n{3,}/g,'\n\n').trim()
      if (!content) throw new ValidationError('No readable text was found in this DOCX file.')
      return { content, metadata: { characters: content.length, extraction: 'docx-xml' } }
    } catch (error) { if(error instanceof ValidationError) throw error; throw new ValidationError('The DOCX file is corrupt or unreadable.') }
  }
  if (type === 'text') {
    if (bytes.subarray(0,Math.min(bytes.length,4096)).includes(0)) throw new ValidationError('This does not appear to be a text file.')
    const content=new TextDecoder('utf-8',{ fatal: false, ignoreBOM: false }).decode(bytes).trim()
    if(content.length<1) throw new ValidationError('The text file is empty.')
    return { content, metadata: { characters: content.length, words: content.split(/\s+/).length, extraction:'utf-8' } }
  }
  const mime=file.type
  const valid = mime==='image/png' ? starts(bytes,[0x89,0x50,0x4e,0x47]) : mime==='image/jpeg' ? starts(bytes,[0xff,0xd8,0xff]) : mime==='image/webp' ? starts(bytes,[0x52,0x49,0x46,0x46]) && String.fromCharCode(...bytes.slice(8,12))==='WEBP' : false
  if(!valid) throw new ValidationError('The image signature is invalid or the file is corrupt.')
  return ocr.extract(bytes,mime)
}
