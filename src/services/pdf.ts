/* Reads a PDF's own text layer with unpdf (PDF.js built for serverless/edge runtimes). No AI call.
   Each page is classified (services/pdf-text.ts): text pages are used as they are; scanned pages
   (no text layer, or a broken one) are listed so they can be OCR'd. */
import { getDocumentProxy, getResolvedPDFJS } from 'unpdf'
import { ValidationError } from '../lib/errors'
import { classifyPage, cleanPageText, type PageKind } from './pdf-text'

export type ReadPage = { page: number; text: string; kind: PageKind }
/** sample: the start of all extracted text, garbage included (its script still hints at the OCR language) */
export type ReadPdf = { pageCount: number; pages: ReadPage[]; sample: string }

type TextItem = { str?: string; hasEOL?: boolean }

/** Joins PDF.js text items into lines (hasEOL marks a line end). */
export function itemsToText(items: TextItem[]): string {
  let out = ''
  for (const item of items) {
    if (typeof item.str !== 'string') continue
    out += item.str
    if (item.hasEOL) out += '\n'
  }
  return cleanPageText(out)
}

const IMAGE_OPS = (OPS: Record<string, number>) => new Set(
  ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject', 'paintImageXObjectRepeat', 'paintImageMaskXObjectRepeat', 'paintSolidColorImageMask', 'paintInlineImageXObjectGroup', 'paintImageMaskXObjectGroup', 'paintJpegXObject']
    .map((name) => OPS[name]).filter((v): v is number => typeof v === 'number')
)

export async function readPdf(bytes: Uint8Array): Promise<ReadPdf> {
  let doc: Awaited<ReturnType<typeof getDocumentProxy>>
  try {
    // PDF.js may detach the buffer it is given; pass a copy so the caller's bytes stay usable
    doc = await getDocumentProxy(bytes.slice(), { useSystemFonts: false, stopAtErrors: false })
  } catch (error) {
    const name = (error as { name?: string })?.name
    if (name === 'PasswordException') throw new ValidationError('err.pdf_password')
    throw new ValidationError('err.pdf_corrupt')
  }
  try {
    const { OPS } = await getResolvedPDFJS()
    const imageOps = IMAGE_OPS(OPS as unknown as Record<string, number>)
    const pages: ReadPage[] = []
    let sample = ''
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const text = itemsToText(content.items as TextItem[])
      if (sample.length < 4000) sample += text.slice(0, 4000 - sample.length) + '\n'
      let kind = classifyPage(text, false)
      // only a page without usable text is checked for pictures (a scan); the operator list costs CPU
      if (kind !== 'text') {
        const ops = await page.getOperatorList()
        kind = classifyPage(text, ops.fnArray.some((fn) => imageOps.has(fn)))
      }
      pages.push({ page: n, text: kind === 'text' ? text : '', kind })
      page.cleanup()
    }
    return { pageCount: doc.numPages, pages, sample }
  } catch (error) {
    if (error instanceof ValidationError) throw error
    console.warn('pdf read failed', (error as Error)?.name, (error as Error)?.message)
    throw new ValidationError('err.pdf_corrupt')
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined)
  }
}
