import { z } from 'zod'

export const sessionInput = z.object({ title: z.string().trim().min(1).max(160).optional() })
export const textSourceInput = z.object({ sessionId: z.string().uuid(), name: z.string().trim().min(1).max(240).optional(), text: z.string().trim().min(40).max(500_000) })
export const youtubeSourceInput = z.object({ sessionId: z.string().uuid(), url: z.string().trim().max(500).refine((v) => /^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[\w-]{11}(?:[?&#].*)?$/.test(v) || /^[\w-]{11}$/.test(v), 'Enter a valid YouTube URL or video ID.') })
export const chatInput = z.object({ message: z.string().trim().min(1).max(4_000) })
export const idParam = z.string().uuid()

export const briefSchema = z.object({
  subject: z.string().min(1).max(200),
  summary: z.string().min(1),
  sections: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(1), items: z.array(z.object({ lead: z.string().optional(), body: z.string().min(1) })).min(1) })).min(2).max(10)
})
export const flashcardsSchema = z.object({ flashcards: z.array(z.object({ question: z.string().min(1), answer: z.string().min(1), source: z.string().min(1) })).min(4).max(30) })
const quizQuestionSchema = z.preprocess((val: any) => {
  if (typeof val !== 'object' || val === null) return val
  const copy = { ...val }
  
  const rawType = String(copy.type || '').toLowerCase()
  const isTf = rawType.includes('true') || rawType.includes('false')
  copy.type = isTf ? 'true_false' : 'multiple_choice'

  if (!Array.isArray(copy.choices) || copy.choices.length < 2) {
    if (copy.type === 'true_false') {
      copy.choices = ['True', 'False']
    } else if (Array.isArray(copy.options) && copy.options.length >= 2) {
      copy.choices = copy.options
    }
  }

  if (Array.isArray(copy.choices)) {
    copy.choices = copy.choices.map((c: any) => String(c ?? '').trim()).filter((c: string) => c.length > 0)
    if (copy.choices.length < 2 && copy.type === 'true_false') {
      copy.choices = ['True', 'False']
    }
  } else {
    copy.choices = copy.type === 'true_false' ? ['True', 'False'] : ['Option A', 'Option B']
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
    copy.explanation = 'Refer to the source material for additional context.'
  }

  return copy
}, z.object({
  type: z.enum(['multiple_choice', 'true_false']),
  question: z.string().min(1),
  choices: z.array(z.string().min(1)).min(2).max(6),
  correctIndex: z.number().int().nonnegative(),
  explanation: z.string().min(1)
}))

export const quizSchema = z.preprocess((val: any) => {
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
  questions: z.array(quizQuestionSchema).min(3).max(30)
}))
export const reportSchema = z.object({ title: z.string().min(1), sections: z.array(z.object({ heading: z.string().min(1), paragraphs: z.array(z.string().min(1)).min(1), bullets: z.array(z.string().min(1)).optional() })).min(2).max(12) })
export const mindmapSchema = z.object({ root: z.string().min(1), nodes: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/), label: z.string().min(1).max(100), parentId: z.string().nullable(), relationship: z.string().max(100).optional() })).min(3).max(30) })
export const notesSchema = z.object({ notes: z.array(z.string().min(1)).min(1).max(120) })
export const chatSchema = z.object({ answer: z.string().min(1), citations: z.array(z.string()).max(8).default([]) })
