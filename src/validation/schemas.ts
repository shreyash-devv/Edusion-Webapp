import { z } from 'zod'
import { LANGS, t, type Lang } from '../i18n'

export const sessionInput = z.object({ title: z.string().trim().min(1).max(160).optional() })
export const textSourceInput = z.object({ sessionId: z.string().uuid(), name: z.string().trim().min(1).max(240).optional(), text: z.string().trim().min(40).max(500_000) })
export const youtubeSourceInput = z.object({ sessionId: z.string().uuid(), url: z.string().trim().max(500).refine((v) => /^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[\w-]{11}(?:[?&#].*)?$/.test(v) || /^[\w-]{11}$/.test(v), 'err.yt_url') })
export const chatInput = z.object({ message: z.string().trim().min(1).max(4_000) })
export const idParam = z.string().uuid()

const emailField = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'err.email_invalid')
export const signupInput = z.object({
  name: z.string().trim().min(1, 'err.name_required').max(80),
  email: emailField,
  password: z.string().min(8, 'err.password_short').max(128)
})
export const loginInput = z.object({ email: emailField, password: z.string().min(1, 'err.password_required').max(128) })

export const briefSchema = z.object({
  subject: z.string().min(1).max(200),
  summary: z.string().min(1),
  sections: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(1), items: z.array(z.object({ lead: z.string().optional(), body: z.string().min(1) })).min(1) })).min(2).max(10)
})
export const flashcardsSchema = z.object({ flashcards: z.array(z.object({ question: z.string().min(1), answer: z.string().min(1), source: z.string().min(1) })).min(4).max(30) })
/* The quiz schema is built per output language so filled-in fallbacks (True/False, "Option A", the default explanation) match the quiz. */
const quizQuestionSchemaFor = (lang: Lang) => z.preprocess((val: any) => {
  const TF = [t(lang, 'srv.true'), t(lang, 'srv.false')]
  if (typeof val !== 'object' || val === null) return val
  const copy = { ...val }
  
  const rawType = String(copy.type || '').toLowerCase()
  const isTf = rawType.includes('true') || rawType.includes('false')
  copy.type = isTf ? 'true_false' : 'multiple_choice'

  if (!Array.isArray(copy.choices) || copy.choices.length < 2) {
    if (copy.type === 'true_false') {
      copy.choices = TF
    } else if (Array.isArray(copy.options) && copy.options.length >= 2) {
      copy.choices = copy.options
    }
  }

  if (Array.isArray(copy.choices)) {
    copy.choices = copy.choices.map((c: any) => String(c ?? '').trim()).filter((c: string) => c.length > 0)
    if (copy.choices.length < 2 && copy.type === 'true_false') {
      copy.choices = TF
    }
  } else {
    copy.choices = copy.type === 'true_false' ? TF : [t(lang, 'srv.option', { letter: 'A' }), t(lang, 'srv.option', { letter: 'B' })]
  }

  if (typeof copy.correctIndex === 'string') {
    const letter = copy.correctIndex.trim().toUpperCase()
    if (/^[A-E]$/.test(letter)) {
      copy.correctIndex = letter.charCodeAt(0) - 65
    } else {
      const parsed = parseInt(copy.correctIndex, 10)
      copy.correctIndex = isNaN(parsed) ? 0 : parsed
    }
  } else if (typeof copy.correctIndex !== 'number') {
    if (typeof copy.correctAnswer === 'number') {
      copy.correctIndex = copy.correctAnswer
    } else if (typeof copy.answer === 'number') {
      copy.correctIndex = copy.answer
    } else {
      copy.correctIndex = 0
    }
  }

  const maxLen = copy.choices.length
  if (maxLen > 0) {
    if (copy.correctIndex >= maxLen) {
      copy.correctIndex = Math.max(0, maxLen - 1)
    } else if (copy.correctIndex < 0) {
      copy.correctIndex = 0
    }
  }

  if (!copy.explanation || typeof copy.explanation !== 'string') {
    copy.explanation = t(lang, 'srv.see_sources')
  }

  return copy
}, z.object({
  type: z.enum(['multiple_choice', 'true_false']),
  question: z.string().min(1),
  choices: z.array(z.string().min(1)).min(2).max(6),
  correctIndex: z.number().int().nonnegative(),
  explanation: z.string().min(1)
}))

export const quizSchemaFor = (lang: Lang) => z.preprocess((val: any) => {
  if (typeof val === 'object' && val !== null) {
    if (!Array.isArray(val.questions) && Array.isArray(val.quiz)) {
      return { ...val, questions: val.quiz }
    }
    if (Array.isArray(val)) {
      return { questions: val }
    }
  }
  return val
}, z.object({
  questions: z.array(quizQuestionSchemaFor(lang)).min(3).max(30)
}))
export const quizSchema = quizSchemaFor('en')
export const reportSchema = z.object({ title: z.string().min(1), sections: z.array(z.object({ heading: z.string().min(1), paragraphs: z.array(z.string().min(1)).min(1), bullets: z.array(z.string().min(1)).optional() })).min(2).max(12) })
export const mindmapSchema = z.object({ root: z.string().min(1), nodes: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/), label: z.string().min(1).max(100), parentId: z.string().nullable(), relationship: z.string().max(100).optional() })).min(3).max(30) })
/* Models sometimes return notes as objects ({timestamp, topic, details:[...]}) instead of strings.
   The content is still good evidence, so flatten it into strings rather than failing the whole brief. */
const flattenNote = (value: unknown): string[] => {
  if (value === null || value === undefined) return []
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return [String(value).trim()].filter(Boolean)
  if (Array.isArray(value)) return value.flatMap(flattenNote)
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>).flatMap(([key, v]) => {
      const inner = flattenNote(v)
      if (!inner.length) return []
      return typeof v === 'object' ? [`${key}: ${inner.join('; ')}`] : [/^(text|note|content|body|fact|description|summary)$/i.test(key) ? inner[0] : `${key}: ${inner[0]}`]
    })
    return parts.length ? [parts.join('; ')] : []
  }
  return []
}
export const notesSchema = z.object({
  notes: z.preprocess((v) => (Array.isArray(v) ? v.flatMap(flattenNote).slice(0, 200) : typeof v === 'object' && v !== null ? flattenNote(v) : v), z.array(z.string().min(1)).min(1))
})
export const chatSchema = z.object({ answer: z.string().min(1), citations: z.array(z.string()).max(8).default([]) })

// Reading & accessibility preferences saved to the account (see public/static/a11y.js).
const prefLevel = (max: number) => z.number().int().min(0).max(max)
export const PREFERENCES_MAX_BYTES = 2048
export const preferencesInput = z
  .strictObject({
    text: prefLevel(4),
    lh: prefLevel(3),
    spacing: z.boolean(),
    font: z.boolean(),
    align: z.boolean(),
    contrast: prefLevel(2),
    links: z.boolean(),
    cursor: z.boolean(),
    focus: z.boolean(),
    read: z.boolean(),
    guide: prefLevel(2),
    focusMode: z.boolean(),
    motion: z.boolean(),
    prof: z.array(z.enum(['reading', 'vision', 'focus', 'motion'])).max(4),
    rate: z.number().min(0.5).max(2),
    voice: z.string().max(120),
    t: z.number().int().min(0).max(9_999_999_999_999),
    // interface language (also stored in users.language)
    lang: z.enum(LANGS)
  })
  .partial()
  .refine((v) => JSON.stringify(v).length <= PREFERENCES_MAX_BYTES, 'err.prefs_too_large')

export const languageInput = z.object({ lang: z.enum(LANGS, { message: 'err.lang_invalid' }), next: z.string().max(500).optional() })

/* OCR text for a PDF's scanned pages, read in the browser (tesseract.js) or page by page with the vision model.
   `unreadable`: pages that gave no usable text; `failed`: OCR could not run at all on this device. */
export const ocrPagesInput = z.object({
  pages: z.array(z.object({ page: z.number().int().min(1).max(100_000), text: z.string().max(40_000) })).max(500),
  unreadable: z.array(z.number().int().min(1).max(100_000)).max(500).default([]),
  engine: z.enum(['tesseract', 'vision', 'mixed']).optional(),
  failed: z.boolean().optional()
})

/* A finished quiz or flashcard session (POST /api/study/finish). The server recomputes and caps the XP;
   `today` is the browser's local date. Card keys are short hashes of the card's text. */
const studyDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const studyFinishInput = z.object({
  kind: z.enum(['quiz', 'flash']),
  sessionId: z.string().uuid(),
  today: studyDay,
  xp: z.number().int().min(0).max(10_000),
  total: z.number().int().min(1).max(60),
  correct: z.number().int().min(0).max(60),
  seconds: z.number().int().min(0).max(86_400).optional(),
  cards: z.array(z.object({ key: z.string().regex(/^[0-9a-f]{8}$/), result: z.enum(['clean', 'almost', 'again']) })).max(60).optional()
}).strict().refine((v) => v.correct <= v.total, { message: 'err.invalid_request' })
export const studyDayQuery = studyDay

/* My notes (PUT /api/sessions/:id/notes): html is sanitised by the route; base = the version it was edited from */
export const userNoteInput = z.object({
  html: z.string().max(400_000, 'err.note_too_long'),
  base: z.string().max(40).nullable(),
  force: z.boolean().optional()
}).strict()
