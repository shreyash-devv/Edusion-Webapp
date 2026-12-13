import { afterEach, describe, expect, it, vi } from 'vitest'
import { ENCRYPTED_PDF_BASE64 } from './fixtures/encrypted-pdf'
import { classifyPage, formatPages, isGarbage, mergePages, ocrLanguages, pageMarker, parsePages, textQuality } from '../src/services/pdf-text'
import { readPdf } from '../src/services/pdf'
import { extractPdf } from '../src/services/extraction'
import { ProviderError } from '../src/lib/errors'
import { MistralProvider } from '../src/providers/mistral'
import { ocrModelUsable, rememberNoOcrQuota, resetOcrQuotaMemo } from '../src/services/ocr-quota'

/* ---- a tiny PDF built in the test: page 1 text, page 2 only an image (a "scan"), page 3 blank ---- */
function tinyPdf(pages: Array<'text' | 'image' | 'blank'>): Uint8Array {
  const objects: string[] = []
  const add = (body: string) => { objects.push(body); return objects.length }
  const stream = (data: string, dict = '') => `<< /Length ${data.length}${dict} >>\nstream\n${data}\nendstream`
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const image = add(stream('\x80', ' /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8'))
  const pagesId = objects.length + 1 + pages.length * 2 // Pages object comes after all page/content pairs
  const kids: number[] = []
  for (const kind of pages) {
    const content = kind === 'text'
      ? 'BT /F1 12 Tf 72 720 Td (Photosynthesis turns light, water and carbon dioxide into sugar.) Tj 0 -16 Td (Oxygen is released as a by-product of the process.) Tj ET'
      : kind === 'image' ? 'q 400 0 0 500 72 200 cm /Im1 Do Q' : ''
    const c = add(stream(content))
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${c} 0 R /Resources << /Font << /F1 ${font} 0 R >> /XObject << /Im1 ${image} 0 R >> >> >>`))
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`)
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n` })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0))
}

describe('page markers', () => {
  it('formats pages in order with markers and skips empty ones', () => {
    expect(pageMarker(3)).toBe('--- Page 3 ---')
    const text = formatPages([{ page: 3, text: 'Third' }, { page: 1, text: ' First \n' }, { page: 2, text: '   ' }])
    expect(text).toBe('--- Page 1 ---\nFirst\n\n--- Page 3 ---\nThird')
  })
  it('parses and merges OCR pages back into place', () => {
    const stored = formatPages([{ page: 1, text: 'One' }, { page: 4, text: 'Four' }])
    expect(parsePages(stored)).toEqual([{ page: 1, text: 'One' }, { page: 4, text: 'Four' }])
    const merged = mergePages(stored, [{ page: 2, text: 'दो' }, { page: 3, text: '' }])
    expect(parsePages(merged).map((p) => p.page)).toEqual([1, 2, 4])
    expect(merged).toContain('--- Page 2 ---\nदो')
    expect(mergePages('', [{ page: 5, text: 'Only OCR' }])).toBe('--- Page 5 ---\nOnly OCR')
  })
})

describe('garbage-text heuristic', () => {
  const clean = {
    en: 'The water cycle describes how water moves between the oceans, the air and the land. Heat from the Sun makes water evaporate.',
    es: 'La fotosíntesis es el proceso mediante el cual las plantas verdes producen su propio alimento. Utilizan la energía de la luz solar.',
    hi: 'प्रकाश संश्लेषण वह प्रक्रिया है जिसके द्वारा हरे पौधे सूर्य के प्रकाश की उपस्थिति में अपना भोजन बनाते हैं।',
    mr: 'भारतीय संविधान २६ जानेवारी १९५० रोजी अंमलात आले. संविधानाने नागरिकांना मूलभूत हक्क दिले आहेत.',
    headings: 'CAPÍTULO 4. INTRODUCCIÓN — Chapter 4: e.g. DNA, RNA and ATP (pp. 12–14); the U.S. and McDonald’s.'
  }
  it('accepts real English, Spanish, Hindi and Marathi text', () => {
    for (const [lang, text] of Object.entries(clean)) expect(isGarbage(text), lang).toBe(false)
  })
  it('flags legacy Kruti Dev text (NCERT) mapped onto Latin letters', () => {
    expect(isGarbage('ge iaNh mUeqDr xxu osQ ¯itjc¼ u xk ik,¡xs] dud&rhfy;ksa ls Vdjkdj iqyfdr ia[k VwV tk,¡xsA ge cgrk ty ihusokys')).toBe(true)
  })
  it('flags DV-TTSurekh text (Legislative Department) made of Latin-1 symbols', () => {
    expect(isGarbage('£ÉÉ®iÉ BÉEÉ ºÉÆÉÊ´ÉvÉÉxÉ £ÉÉ®iÉ BÉEÉ ºÉÆÉÊ´ÉvÉÉxÉ ºÉÆPÉ +ÉÉè®ú =ºÉBÉEÉ ®úÉVªÉIÉäjÉ')).toBe(true)
  })
  it('flags Unicode Devanagari with a broken ToUnicode map (lost conjuncts, "ि" before its consonant)', () => {
    expect(isGarbage('अ\u0000ाय 1: प्र काश सं \u0000ेषण प्र िक्र या है िजसके \u0000ारा हरे पौधे सूय\u0000 के प्र काश की उप\u0000\u0000थित म\u0000 का\u0000\u0000न')).toBe(true)
    expect(isGarbage('भारतीय संिवधान २६ जानेवारी रोजी अंमलात आले. संिवधानाने नाग िरकांना मूलभूत हक्क िदले आहेत, जसे की समानतेचा हक्क')).toBe(true)
  })
  it('flags text in a script none of the app languages use', () => {
    expect(isGarbage('উন্নত কৃষি পদ্ধতি সম্পর্কে জ্ঞান লাভের মাধ্যমে কৃষকরা তাদের চাষাবাদ পদ্ধতি পরিবর্তন')).toBe(true)
  })
  it('counts scripts', () => {
    const q = textQuality('Hello नमस्ते')
    expect(q.latin).toBe(5)
    expect(q.devanagari).toBeGreaterThan(4)
    expect(q.words).toBe(2)
  })
})

describe('page classification', () => {
  const text = 'The cell is the basic unit of life. Every living organism is made of one or more cells.'
  it('keeps a page with a good text layer', () => expect(classifyPage(text, true)).toBe('text'))
  it('sends a picture-only page to OCR', () => expect(classifyPage('', true)).toBe('scanned'))
  it('sends a scan with only a page number to OCR', () => expect(classifyPage('12', true)).toBe('scanned'))
  it('sends a page with a garbage text layer to OCR even without images', () => expect(classifyPage('ge iaNh mUeqDr xxu osQ ¯itjc¼ u xk ik,¡xs] dud&rhfy;ksa ls Vdjkdj iqyfdr ia[k VwV', false)).toBe('scanned'))
  it('skips a blank page', () => expect(classifyPage('', false)).toBe('empty'))
  it('keeps a short heading page as text', () => expect(classifyPage('Chapter 3', false)).toBe('text'))
})

describe('OCR language hint', () => {
  it('adds Devanagari models for Hindi/Marathi', () => {
    expect(ocrLanguages('en', '')).toEqual(['eng'])
    expect(ocrLanguages('hi', '')).toEqual(['eng', 'hin'])
    expect(ocrLanguages('mr', '')).toEqual(['eng', 'mar', 'hin'])
    expect(ocrLanguages('en', 'मराठी ही महाराष्ट्राची राजभाषा आहे आणि ती देवनागरी लिपीत लिहिली जाते')).toEqual(['eng', 'mar', 'hin'])
    expect(ocrLanguages('es', 'Capítulo uno')).toEqual(['spa', 'eng'])
  })
})

describe('reading PDFs (unpdf)', () => {
  it('classifies text, scanned and blank pages', async () => {
    const doc = await readPdf(tinyPdf(['text', 'image', 'blank']))
    expect(doc.pageCount).toBe(3)
    expect(doc.pages.map((p) => p.kind)).toEqual(['text', 'scanned', 'empty'])
    expect(doc.pages[0].text).toContain('Photosynthesis turns light')
  })
  it('reports password-protected and corrupted PDFs', async () => {
    await expect(readPdf(Uint8Array.from(atob(ENCRYPTED_PDF_BASE64), (c) => c.charCodeAt(0)))).rejects.toMatchObject({ key: 'err.pdf_password' })
    await expect(readPdf(Uint8Array.from('%PDF-1.7\nthis is not a pdf', (c) => c.charCodeAt(0)))).rejects.toMatchObject({ key: 'err.pdf_corrupt' })
  })
})

describe('PDF extraction', () => {
  const noOcr = { ocr: vi.fn() }
  it('returns a text-only PDF with page markers and no AI call', async () => {
    const result = await extractPdf(tinyPdf(['text', 'text']), noOcr)
    expect(result.content).toMatch(/^--- Page 1 ---\nPhotosynthesis/)
    expect(result.content).toContain('--- Page 2 ---')
    expect(result.pendingOcr).toBeUndefined()
    expect(noOcr.ocr).not.toHaveBeenCalled()
  })
  it('hands scanned pages to the browser when the OCR model is known to have no quota', async () => {
    const result = await extractPdf(tinyPdf(['text', 'image', 'blank', 'image']), noOcr, { useOcrModel: false, uiLang: 'hi' })
    expect(result.pendingOcr).toEqual({ pages: [2, 4], pageCount: 4, langs: ['eng', 'hin'] })
    expect(result.content).toMatch(/^--- Page 1 ---/)
    expect(noOcr.ocr).not.toHaveBeenCalled()
  })
  it('remembers "no quota" from the OCR model and falls back to the browser', async () => {
    const ocr = { ocr: vi.fn().mockRejectedValue(new ProviderError('PROVIDER_RATE_LIMIT', 'err.ocr_plan', 503)) }
    const result = await extractPdf(tinyPdf(['image']), ocr)
    expect(result.ocrNoQuota).toBe(true)
    expect(result.pendingOcr?.pages).toEqual([1])
    expect(ocr.ocr).toHaveBeenCalledWith(expect.any(Uint8Array), 'application/pdf', { pages: [1] })
  })
  it('merges OCR-model pages when the model has quota', async () => {
    const ocr = { ocr: vi.fn().mockResolvedValue({ content: '', metadata: {}, pages: [{ page: 2, text: 'Scanned words' }] }) }
    const result = await extractPdf(tinyPdf(['text', 'image']), ocr)
    expect(parsePages(result.content).map((p) => p.page)).toEqual([1, 2])
    expect(result.metadata.extraction).toBe('pdf-text+mistral-ocr')
  })
  it('enforces the scanned-page cap and reports empty PDFs', async () => {
    await expect(extractPdf(tinyPdf(['image', 'image', 'image']), noOcr, { maxOcrPages: 2 })).rejects.toMatchObject({ key: 'err.pdf_ocr_limit', vars: { count: 3, max: 2 } })
    await expect(extractPdf(tinyPdf(['blank']), noOcr)).rejects.toMatchObject({ key: 'err.pdf_empty' })
    await expect(extractPdf(Uint8Array.from('hello', (c) => c.charCodeAt(0)), noOcr)).rejects.toMatchObject({ key: 'err.pdf_bad' })
  })
})

describe('OCR model quota memory', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetOcrQuotaMemo() })
  const db = () => {
    const rows = new Map<string, number>()
    return {
      rows,
      prepare: (sql: string) => ({ bind: (...args: unknown[]) => ({
        first: async () => (rows.has(String(args[0])) ? { until_ms: rows.get(String(args[0])) } : null),
        run: async () => { if (sql.startsWith('INSERT')) rows.set(String(args[0]), Number(args[1])); return {} }
      }) })
    } as unknown as D1Database & { rows: Map<string, number> }
  }
  it('skips the OCR model after a no-quota answer, and when switched off', async () => {
    const DB = db()
    expect(await ocrModelUsable({ DB })).toBe(true)
    await rememberNoOcrQuota({ DB })
    resetOcrQuotaMemo() // a new isolate still knows, from D1
    expect(await ocrModelUsable({ DB })).toBe(false)
    expect(await ocrModelUsable({ DB: db(), MISTRAL_OCR: 'off' })).toBe(false)
  })
  it('sends images straight to the vision model when the OCR model is skipped', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'Text in the picture' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await new MistralProvider({ key: 'k' }).ocr(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png', { useOcrModel: false })
    expect(result.content).toBe('Text in the picture')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/chat\/completions$/)
  })
})
