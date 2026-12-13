/* Pure helpers for PDF text: page markers, the garbage-text heuristic and page classification.
   No PDF library here, so these run (and are tested) anywhere.

   Why a garbage check: many Devanagari PDFs have a broken text layer. Legacy fonts (Kruti Dev,
   DV-TTSurekh, used by NCERT and the Legislative Department) map Hindi glyphs onto Latin letters,
   so the "text" reads "ge iaNh mUeqDr" or "£ÉÉ®iÉ BÉEÉ". Unicode fonts with a weak ToUnicode map
   (Chrome's own PDFs, many exports) lose conjuncts as U+0000 and put the "ि" sign before its
   consonant. Such pages look fine on screen, so we treat them as scanned and OCR the rendering. */

export type PageKind = 'text' | 'scanned' | 'empty'
export type PdfPage = { page: number; text: string }

/** Below this many letters a page counts as having no text layer (a page number, a stray header). */
export const MIN_PAGE_LETTERS = 40

export const pageMarker = (page: number) => `--- Page ${page} ---`

/** Pages joined in order with "--- Page N ---" markers so a brief can cite pages; empty pages are left out. */
export function formatPages(pages: PdfPage[]): string {
  return [...pages]
    .sort((a, b) => a.page - b.page)
    .map((p) => ({ page: p.page, text: p.text.trim() }))
    .filter((p) => p.text)
    .map((p) => `${pageMarker(p.page)}\n${p.text}`)
    .join('\n\n')
}

/** The inverse of formatPages: page number → text. Text before the first marker is ignored. */
export function parsePages(content: string): PdfPage[] {
  const pages: PdfPage[] = []
  const re = /^--- Page (\d+) ---$/gm
  const marks = [...content.matchAll(re)]
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length
    const end = i + 1 < marks.length ? marks[i + 1].index ?? content.length : content.length
    pages.push({ page: Number(m[1]), text: content.slice(start, end).trim() })
  })
  return pages
}

/** Merges new page texts (OCR results) into stored formatted content; a new page replaces an old one. */
export function mergePages(content: string, added: PdfPage[]): string {
  const byPage = new Map(parsePages(content).map((p) => [p.page, p.text]))
  for (const p of added) if (p.text.trim()) byPage.set(p.page, p.text.trim())
  return formatPages([...byPage].map(([page, text]) => ({ page, text })))
}

/* ---- the garbage heuristic ---- */

const DEVA = /[\u0900-\u097F\uA8E0-\uA8FF]/u
const LATIN = /[A-Za-z\u00C0-\u024F]/u
/** letters/marks of scripts other than Latin and Devanagari (the app's four languages use only these two) */
const OTHER_SCRIPT = /[\u0370-\u08FF\u0980-\u1FFF\u3040-\u9FFF\uAC00-\uD7AF]/u
/** NUL and other control characters, private-use glyphs and U+FFFD: what a broken font map leaves behind */
const BAD_CHAR = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uE000-\uF8FF\uFFFD]/gu
/** Devanagari signs that can never start a word in correct Unicode text (vowel signs, virama, nukta…) */
const DEVA_DEPENDENT = /^[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963]/u
const VIRAMA_END = /\u094D$/u
/** a vowel sign right after something that can't carry one (a sign, an independent vowel): "संिवधान" */
const DEVA_BAD_SEQUENCE = /[\u0900-\u0914\u093E-\u094D\u0960\u0961][\u093E-\u094C]/u
/** Latin-1 symbols (£ ® º ´ ¯ ¼ …) and × ÷: legacy Indic fonts put Devanagari glyphs on these code points */
const LATIN1_SYMBOL = /[\u00A1-\u00BF\u00D7\u00F7]/u
const VOWEL = /[aeiouyAEIOUY\u00E0-\u00F6\u00F8-\u00FF\u00C0-\u00D6\u00D8-\u00DF]/u
const ACCENTED = /[\u00C0-\u024F]/gu
/** a lowercase letter followed by an uppercase one inside a word ("mUeqDr", "iaNh", "iÉ") */
const CAMEL = /[a-z\u00DF-\u00FF][A-Z\u00C0-\u00DE]/u
/** characters a real word may contain in the middle: letters, marks, digits, apostrophes, hyphens, dots */
const WORD_INNER_OK = /^[\p{L}\p{M}\p{N}'\u2019.\-\u2010]+$/u

export type TextQuality = {
  letters: number
  words: number
  badWords: number
  badChars: number
  /** words in Devanagari, and how many of them are impossible in correct Unicode */
  devaWords: number
  devaBadWords: number
  devanagari: number
  latin: number
  other: number
}

function badWord(token: string): boolean {
  // trim surrounding punctuation, quotes, brackets and digits ("(1)", "“word”,", "२६.")
  const word = token.replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, '')
  if (!word) return false
  if (OTHER_SCRIPT.test(word)) return true
  const deva = DEVA.test(word), latin = LATIN.test(word)
  if (deva && latin) return true
  if (!WORD_INNER_OK.test(word)) return true
  if (deva) return DEVA_DEPENDENT.test(word) || DEVA_BAD_SEQUENCE.test(word) || (VIRAMA_END.test(word) && word.length <= 3)
  if (LATIN1_SYMBOL.test(word) || CAMEL.test(word)) return true
  // legacy fonts produce runs of accented capitals ("BÉEÉ", "ºÉÆÉÊ´É"); Spanish has at most a few accents per word
  const accents = word.match(ACCENTED)?.length ?? 0
  if (accents >= 2 && accents / word.length > 0.34) return true
  // long lowercase words with no vowel at all ("dfjk", "rhfy") are not English or Spanish
  if (word.length >= 4 && word !== word.toUpperCase() && !VOWEL.test(word)) return true
  return false
}

export function textQuality(text: string): TextQuality {
  const q: TextQuality = { letters: 0, words: 0, badWords: 0, badChars: 0, devaWords: 0, devaBadWords: 0, devanagari: 0, latin: 0, other: 0 }
  q.badChars = text.match(BAD_CHAR)?.length ?? 0
  for (const ch of text) {
    if (DEVA.test(ch)) q.devanagari++
    else if (LATIN.test(ch)) q.latin++
    else if (OTHER_SCRIPT.test(ch)) q.other++
  }
  q.letters = q.devanagari + q.latin + q.other
  // U+0000 often sits inside a word; count it as a separator so the rest of the word is judged normally
  for (const token of text.replace(BAD_CHAR, ' ').split(/\s+/)) {
    if (!/[\p{L}]/u.test(token)) continue
    q.words++
    const bad = badWord(token)
    if (bad) q.badWords++
    if (DEVA.test(token)) { q.devaWords++; if (bad) q.devaBadWords++ }
  }
  return q
}

/** True when a page's text layer is not real text in the expected scripts (Latin, Devanagari). */
export function isGarbage(text: string): boolean {
  const q = textQuality(text)
  if (q.letters === 0) return false
  if (q.badChars >= 3 && q.badChars / q.letters > 0.01) return true
  if (q.other / q.letters > 0.2) return true
  if (q.words >= 5 && q.badWords / q.words > 0.25) return true
  // correct Devanagari Unicode practically never has these; a few per page means a broken font map
  if (q.devaWords >= 5 && q.devaBadWords / q.devaWords > 0.1) return true
  return false
}

/**
 * text: a usable text layer. scanned: little or unusable text, but something is drawn (images or
 * glyphs we can't read) so OCR can help. empty: nothing to read (a blank or separator page).
 */
export function classifyPage(text: string, hasImages: boolean): PageKind {
  const q = textQuality(text)
  if (q.letters >= MIN_PAGE_LETTERS && !isGarbage(text)) return 'text'
  if (hasImages) return 'scanned'
  // garbage glyphs are still drawn on the page; rendering them and reading the picture recovers the text
  if (q.letters >= MIN_PAGE_LETTERS) return 'scanned'
  return q.letters > 0 ? 'text' : 'empty'
}

/** Normalizes one page of extracted text: NFC, no trailing spaces, at most one blank line in a row. */
export function cleanPageText(text: string): string {
  return text.normalize('NFC').replace(/[ \t ]+\n/g, '\n').replace(/[ \t ]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

/* ---- OCR language hint for the browser (tesseract model names) ---- */

// ळ, ॲ, or common Marathi words: आहे, आहेत, आणि, नाही, मध्ये, च्या, ची, चे, होते
const MARATHI_HINT = /[\u0933\u0972]|\s(?:\u0906\u0939\u0947|\u0906\u0939\u0947\u0924|\u0906\u0923\u093F|\u0928\u093E\u0939\u0940|\u092E\u0927\u094D\u092F\u0947|\u091A\u094D\u092F\u093E|\u091A\u0940|\u091A\u0947|\u0939\u094B\u0924\u0947)\s/u

/**
 * Tesseract models to start with. English always; Devanagari models when the UI language or the
 * document's own readable text suggests them; Spanish for a Spanish UI or Spanish text. The browser
 * adds the Devanagari models on its own if the first page reads badly with these.
 */
export function ocrLanguages(uiLang: string, sampleText: string): string[] {
  const langs = new Set<string>()
  const q = textQuality(sampleText)
  if (uiLang === 'es' || /[ñáéíóú¿¡]/i.test(sampleText)) langs.add('spa')
  langs.add('eng')
  if (uiLang === 'hi' || uiLang === 'mr' || q.devanagari > 20) {
    if (uiLang === 'mr' || MARATHI_HINT.test(` ${sampleText} `)) langs.add('mar')
    langs.add('hin')
  }
  return [...langs]
}
