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
export const quizSchema = z.object({ questions: z.array(z.object({ type: z.enum(['multiple_choice','true_false']), question: z.string().min(1), choices: z.array(z.string().min(1)).min(2).max(5), correctIndex: z.number().int().nonnegative(), explanation: z.string().min(1) }).refine((q) => q.correctIndex < q.choices.length, 'Correct answer index is out of range')).min(4).max(25) })
export const reportSchema = z.object({ title: z.string().min(1), sections: z.array(z.object({ heading: z.string().min(1), paragraphs: z.array(z.string().min(1)).min(1), bullets: z.array(z.string().min(1)).optional() })).min(2).max(12) })
export const mindmapSchema = z.object({ root: z.string().min(1), nodes: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/), label: z.string().min(1).max(100), parentId: z.string().nullable(), relationship: z.string().max(100).optional() })).min(3).max(30) })
export const notesSchema = z.object({ notes: z.array(z.string().min(1)).min(1).max(120) })
export const chatSchema = z.object({ answer: z.string().min(1), citations: z.array(z.string()).max(8).default([]) })
