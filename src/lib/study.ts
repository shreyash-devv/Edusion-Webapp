/* Study progress rules, kept pure so they are easy to test:
   - the daily study streak (days in a row with at least one finished quiz or flashcard session),
   - the flashcard review schedule (Leitner boxes: 1 = tomorrow, 2 = 3 days, 3 = 7 days, 4 = 14 days),
   - XP limits, so a crafted request can't award itself a fortune.
   Days are the student's LOCAL calendar date ("YYYY-MM-DD") sent by the browser. */

export type Day = string

const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

/** a real calendar date in YYYY-MM-DD form */
export const isDay = (v: unknown): v is Day => {
  if (typeof v !== 'string' || !DAY_RE.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

const toUtc = (d: Day) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) }
const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10)

/** whole days from a to b (b - a) */
export const dayDiff = (a: Day, b: Day) => Math.round((toUtc(b) - toUtc(a)) / 86400000)
export const addDays = (d: Day, n: number): Day => fromUtc(toUtc(d) + n * 86400000)

/** The browser's "today" must be a date that exists somewhere on Earth right now
    (UTC-12 … UTC+14), i.e. the server's UTC date, the day before, or the day after. */
export function plausibleToday(today: unknown, now: Date = new Date()): today is Day {
  if (!isDay(today)) return false
  const utc = fromUtc(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return Math.abs(dayDiff(utc, today)) <= 1
}

export interface StreakState { streak: number; best: number; lastDay: Day | null }

/** the streak after finishing a session on `today` */
export function nextStreak(prev: StreakState, today: Day): StreakState {
  const last = prev.lastDay
  let streak: number
  if (!last) streak = 1
  else {
    const gap = dayDiff(last, today)
    if (gap <= 0) streak = Math.max(1, prev.streak) // same day (or the clock went back a little): unchanged
    else if (gap === 1) streak = Math.max(0, prev.streak) + 1 // the next day: one more
    else streak = 1 // missed a day: start again
  }
  return { streak, best: Math.max(prev.best, streak), lastDay: last && dayDiff(last, today) < 0 ? last : today }
}

/** the streak to show today: still alive if the last study day was today or yesterday, else 0 */
export function currentStreak(prev: StreakState, today: Day): number {
  if (!prev.lastDay) return 0
  const gap = dayDiff(prev.lastDay, today)
  return gap <= 1 ? prev.streak : 0
}

/* ---- flashcards: Leitner boxes */
export const BOX_DAYS = [0, 1, 3, 7, 14] as const
export const MAX_BOX = 4
/** a card's session result: `clean` = "Got it" on the first try, `almost` = needed another look,
    `again` = rated "Still learning" at least once */
export type CardResult = 'clean' | 'almost' | 'again'

export function nextBox(prevBox: number, result: CardResult): number {
  const prev = Math.max(0, Math.min(MAX_BOX, Math.floor(prevBox) || 0))
  if (result === 'clean') return Math.min(MAX_BOX, prev + 1)
  if (result === 'almost') return Math.max(1, prev)
  return 1
}
export const dueAfter = (box: number, today: Day): Day => addDays(today, BOX_DAYS[Math.max(1, Math.min(MAX_BOX, box))])

export type CardState = 'new' | 'due' | 'learning' | 'mastered'
export function cardState(row: { box: number; due: Day } | null | undefined, today: Day): CardState {
  if (!row) return 'new'
  if (dayDiff(today, row.due) <= 0) return 'due'
  return row.box >= 2 ? 'mastered' : 'learning'
}

/* ---- XP limits */
export const XP_PER_ITEM_MAX = 15
export const XP_PER_SESSION_MAX = 450
export const XP_PER_DAY_MAX = 3000
/** the XP a finished session may add: within what its size allows and what is left of today's cap */
export function allowedXp(claimed: number, items: number, earnedToday: number): number {
  const n = Math.max(0, Math.floor(claimed) || 0)
  const cap = Math.min(items * XP_PER_ITEM_MAX, XP_PER_SESSION_MAX, Math.max(0, XP_PER_DAY_MAX - earnedToday))
  return Math.max(0, Math.min(n, cap))
}
