import { z } from 'zod'

/* The learner profile: what a student is studying a note for and how they like it explained.
   Chosen in the brief setup (public/static/setup.js), saved per note (sessions.learner_profile)
   and as the account's defaults (users.preferences.learner). Every value is an allowlisted enum
   except `focus`, a short free-text request that prompts always quote as data, never as instructions. */

export const GOALS = ['exam', 'understand', 'revise', 'assignment', 'teach'] as const
export const LEVELS = ['new', 'basics', 'confident'] as const
export const GUIDES = ['friend', 'teacher', 'coach', 'expert'] as const
export const STYLES = ['simple', 'academic', 'story', 'exam', 'visual'] as const
export const DEPTHS = ['quick', 'balanced', 'deep'] as const
export const FOCUS_MAX = 200

export type LearnerProfile = {
  goal: (typeof GOALS)[number]
  level: (typeof LEVELS)[number]
  guide: (typeof GUIDES)[number]
  style: (typeof STYLES)[number]
  depth: (typeof DEPTHS)[number]
  examDate?: string
  focus?: string
}

export const DEFAULT_PROFILE: LearnerProfile = { goal: 'understand', level: 'basics', guide: 'teacher', style: 'simple', depth: 'balanced' }

/** Free text from the student: one line, printable characters only, no markup or prompt delimiters, capped. */
export function cleanFocus(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFC')
    // control and format characters (zero-width, bidi overrides), then anything that could open a tag or a code fence
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/\p{Cf}/gu, (c) => (c === '\u200c' || c === '\u200d' ? c : '')) // keep ZWNJ/ZWJ (Devanagari spelling)
    .replace(/[<>{}\[\]`\\|]+/g, ' ')
    .replace(/"+/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FOCUS_MAX)
    .trim()
}

const examDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)), 'err.invalid_request')

/** What the browser sends. Unknown keys are rejected; the free text is cleaned and capped rather than refused. */
export const learnerProfileInput = z.strictObject({
  goal: z.enum(GOALS),
  level: z.enum(LEVELS),
  guide: z.enum(GUIDES),
  style: z.enum(STYLES),
  depth: z.enum(DEPTHS),
  examDate: examDate.nullish(),
  focus: z.string().max(2000).nullish()
}).transform((p): LearnerProfile => {
  const out: LearnerProfile = { goal: p.goal, level: p.level, guide: p.guide, style: p.style, depth: p.depth }
  if (p.examDate && p.goal === 'exam') out.examDate = p.examDate
  const focus = cleanFocus(p.focus)
  if (focus) out.focus = focus
  return out
})

/** PUT /api/sessions/:id/learner: the note's profile, and whether to skip the setup next time. */
export const learnerSaveInput = z.strictObject({ profile: learnerProfileInput, skip: z.boolean().optional() })

/** A stored value (JSON text or object) back to a profile; anything invalid gives null. */
export function readProfile(raw: unknown): LearnerProfile | null {
  let value = raw
  if (typeof raw === 'string') { try { value = JSON.parse(raw) } catch { return null } }
  if (!value || typeof value !== 'object') return null
  const { skip: _skip, ...rest } = value as Record<string, unknown>
  const parsed = learnerProfileInput.safeParse(rest)
  return parsed.success ? parsed.data : null
}

/** The account's defaults inside users.preferences: { learner: { ...profile, skip } }. */
export function readDefaults(preferences: string | null | undefined): { profile: LearnerProfile | null; skip: boolean } {
  let prefs: Record<string, unknown> = {}
  try { prefs = preferences ? JSON.parse(preferences) : {} } catch { prefs = {} }
  const learner = prefs && typeof prefs === 'object' ? (prefs as Record<string, unknown>).learner : null
  const profile = readProfile(learner)
  return { profile, skip: !!profile && !!(learner as Record<string, unknown>)?.skip }
}
