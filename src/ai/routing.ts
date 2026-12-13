import type { Tier } from './provider'

/* Which model class each AI task uses. The free Gemini tier gives the heavy model very few
   requests a day (gemini-3.5-flash: 20/day per project, measured), so it is kept for the outputs
   where quality shows most: the brief and the report. Everything else uses the light model
   (GEMINI_MODEL_LIGHT), which has its own, separate quota. With Gemini the chain is
     heavy: GEMINI_MODEL_HEAVY -> GEMINI_MODEL_LIGHT -> Mistral
     light: GEMINI_MODEL_LIGHT -> Mistral
   Mistral (one model) serves both. */
export const TOOL_TIER = {
  brief: 'heavy',
  report: 'heavy',
  /** evidence notes for long sources: many calls per brief, so light */
  notes: 'light',
  flashcards: 'light',
  quiz: 'light',
  mindmap: 'light',
  chat: 'light',
  /** image reading (FallbackProvider.ocr) */
  ocr: 'light'
} as const satisfies Record<string, Tier>

export type AiTask = keyof typeof TOOL_TIER
