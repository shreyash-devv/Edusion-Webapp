import { describe, expect, it } from 'vitest'
import { addDays, allowedXp, cardState, currentStreak, dayDiff, dueAfter, isDay, nextBox, nextStreak, plausibleToday, XP_PER_DAY_MAX, XP_PER_SESSION_MAX } from '../src/lib/study'
import { studyFinishInput } from '../src/validation/schemas'
// the browser script, run as-is (no document here, so it only sets the pure rules on globalThis.EdusionStudy)
import source from '../public/static/study.js?raw'

new Function(source).call(globalThis)
const S = (globalThis as any).EdusionStudy

describe('daily study streak', () => {
  const start = { streak: 0, best: 0, lastDay: null }
  it('starts at 1 on the first finished session', () => {
    expect(nextStreak(start, '2026-10-04')).toEqual({ streak: 1, best: 1, lastDay: '2026-10-04' })
  })
  it('same day: unchanged', () => {
    const s = nextStreak({ streak: 3, best: 5, lastDay: '2026-10-04' }, '2026-10-04')
    expect(s).toEqual({ streak: 3, best: 5, lastDay: '2026-10-04' })
  })
  it('next day: +1, and best follows', () => {
    expect(nextStreak({ streak: 5, best: 5, lastDay: '2026-10-04' }, '2026-10-05')).toEqual({ streak: 6, best: 6, lastDay: '2026-10-05' })
  })
  it('across a month and a year boundary', () => {
    expect(nextStreak({ streak: 2, best: 2, lastDay: '2026-09-30' }, '2026-10-01').streak).toBe(3)
    expect(nextStreak({ streak: 2, best: 2, lastDay: '2026-12-31' }, '2027-01-01').streak).toBe(3)
    expect(nextStreak({ streak: 2, best: 2, lastDay: '2028-02-28' }, '2028-02-29').streak).toBe(3)
  })
  it('a gap resets to 1 but keeps the best', () => {
    expect(nextStreak({ streak: 7, best: 9, lastDay: '2026-10-01' }, '2026-10-04')).toEqual({ streak: 1, best: 9, lastDay: '2026-10-04' })
  })
  it('timezone edge: a date earlier than the last one (flew west) neither breaks nor moves the streak back', () => {
    expect(nextStreak({ streak: 4, best: 4, lastDay: '2026-10-05' }, '2026-10-04')).toEqual({ streak: 4, best: 4, lastDay: '2026-10-05' })
  })
  it('shown streak: alive today and yesterday, 0 after a missed day', () => {
    const s = { streak: 4, best: 4, lastDay: '2026-10-04' }
    expect(currentStreak(s, '2026-10-04')).toBe(4)
    expect(currentStreak(s, '2026-10-05')).toBe(4)
    expect(currentStreak(s, '2026-10-06')).toBe(0)
    expect(currentStreak(start, '2026-10-06')).toBe(0)
  })
  it('accepts only a local date that exists somewhere on Earth now (UTC-12 … UTC+14)', () => {
    const now = new Date('2026-10-04T23:30:00Z') // already Oct 5 in Kiribati (UTC+14), still Oct 4 in UTC-12
    expect(plausibleToday('2026-10-04', now)).toBe(true)
    expect(plausibleToday('2026-10-05', now)).toBe(true)
    expect(plausibleToday('2026-10-03', now)).toBe(true)
    expect(plausibleToday('2026-10-06', now)).toBe(false)
    expect(plausibleToday('2026-10-01', now)).toBe(false)
    expect(plausibleToday('2026-02-30', now)).toBe(false)
    expect(plausibleToday('x', now)).toBe(false)
  })
  it('date helpers', () => {
    expect(isDay('2026-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
    expect(dayDiff('2026-10-04', '2026-10-18')).toBe(14)
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
})

describe('flashcard schedule (Leitner boxes)', () => {
  it('a clean "Got it" moves one box up, to at most 4', () => {
    expect(nextBox(0, 'clean')).toBe(1)
    expect(nextBox(1, 'clean')).toBe(2)
    expect(nextBox(4, 'clean')).toBe(4)
  })
  it('"Almost" keeps the box (at least 1), "Still learning" goes back to box 1', () => {
    expect(nextBox(3, 'almost')).toBe(3)
    expect(nextBox(0, 'almost')).toBe(1)
    expect(nextBox(4, 'again')).toBe(1)
  })
  it('box 1 = tomorrow, 2 = 3 days, 3 = 7 days, 4 = 14 days', () => {
    expect(dueAfter(1, '2026-10-04')).toBe('2026-10-05')
    expect(dueAfter(2, '2026-10-04')).toBe('2026-10-07')
    expect(dueAfter(3, '2026-10-04')).toBe('2026-10-11')
    expect(dueAfter(4, '2026-10-04')).toBe('2026-10-18')
  })
  it('card state on a later day (server and browser agree)', () => {
    const today = '2026-10-07'
    const rows = [null, { box: 2, due: '2026-10-07' }, { box: 1, due: '2026-10-08' }, { box: 3, due: '2026-10-11' }]
    expect(rows.map((r) => cardState(r, today))).toEqual(['new', 'due', 'learning', 'mastered'])
    expect(rows.map((r) => S.cardState(r, today))).toEqual(['new', 'due', 'learning', 'mastered'])
    const plan = S.deckPlan(['a', 'b', 'c', 'd'], [{ key: 'b', ...rows[1] }, { key: 'c', ...rows[2] }, { key: 'd', ...rows[3] }], today)
    expect(plan.review).toEqual([1, 0]) // due first, then new
    expect(plan.mastered).toEqual([3])
  })
})

describe('XP limits', () => {
  it('caps per session and per day', () => {
    expect(allowedXp(80, 8, 0)).toBe(80)
    expect(allowedXp(9999, 8, 0)).toBe(120)
    expect(allowedXp(9999, 60, 0)).toBe(XP_PER_SESSION_MAX)
    expect(allowedXp(400, 30, XP_PER_DAY_MAX - 50)).toBe(50)
    expect(allowedXp(-5, 8, 0)).toBe(0)
  })
  it('finish input is validated', () => {
    const ok = { kind: 'quiz', sessionId: '6f1c1f0e-4b7b-4a43-9a43-2f5f0f8f8a11', today: '2026-10-04', xp: 80, total: 8, correct: 6 }
    expect(studyFinishInput.safeParse(ok).success).toBe(true)
    expect(studyFinishInput.safeParse({ ...ok, correct: 9 }).success).toBe(false)
    expect(studyFinishInput.safeParse({ ...ok, owner_id: 'x' }).success).toBe(false)
    expect(studyFinishInput.safeParse({ ...ok, kind: 'flash', cards: [{ key: 'zz', result: 'clean' }] }).success).toBe(false)
    expect(studyFinishInput.safeParse({ ...ok, kind: 'flash', cards: [{ key: '0a1b2c3d', result: 'clean' }] }).success).toBe(true)
  })
})

describe('quiz run (browser rules)', () => {
  it('scores first tries only, re-queues misses, and gives combo bonus from 3 in a row', () => {
    const run = S.quizRun(4)
    for (const ok of [true, true, true, false]) { S.quizAnswer(run, ok); S.quizNext(run) }
    expect(run.correct).toBe(3)
    expect(run.best).toBe(3)
    expect(run.xp).toBe(10 + 10 + 12) // third in a row: +2
    expect(run.queue.length).toBe(5) // the miss comes back
    expect(S.quizRetryStarts(run)).toBe(true)
    S.quizAnswer(run, true)
    expect(run.correct).toBe(3) // honest score: the second try doesn't count
    expect(run.xp).toBe(32 + S.XP.retry)
    expect(S.quizNext(run)).toBe(true)
    expect(S.accuracy(run.correct, run.n)).toBe(75)
  })
  it('a question comes back at most twice', () => {
    const run = S.quizRun(1)
    expect(S.quizAnswer(run, false).requeued).toBe(true); S.quizNext(run)
    expect(S.quizAnswer(run, false).requeued).toBe(true); S.quizNext(run)
    expect(S.quizAnswer(run, false).requeued).toBe(false)
    expect(S.quizNext(run)).toBe(true)
  })
  it('never passes the per-quiz XP cap', () => {
    const run = S.quizRun(30)
    for (let i = 0; i < 30; i++) { S.quizAnswer(run, true); S.quizNext(run) }
    expect(run.xp).toBeLessThanOrEqual(S.sessionCap(30))
  })
})

describe('flashcard run (in-session Leitner queue)', () => {
  it('"Still learning" comes back after a few cards, "Almost" at the end, "Got it" is done', () => {
    const run = S.flashRun([0, 1, 2, 3, 4, 5])
    S.flashRate(run, 'again') // card 0 back after 3 more cards
    expect(run.queue.slice(run.pos)).toEqual([1, 2, 3, 0, 4, 5])
    S.flashRate(run, 'almost') // card 1 to the end
    expect(run.queue.slice(run.pos)).toEqual([2, 3, 0, 4, 5, 1])
    while (!S.flashDone(run)) S.flashRate(run, 'got')
    expect(S.flashMastered(run)).toBe(6)
    const res = Object.fromEntries(S.flashResults(run).map((r: any) => [r.id, r.result]))
    expect(res).toEqual({ 0: 'again', 1: 'almost', 2: 'clean', 3: 'clean', 4: 'clean', 5: 'clean' })
    expect(S.flashHard(run)).toEqual([0, 1])
  })
  it('first-try "Got it" earns more, and 5 in a row adds a combo bonus', () => {
    const run = S.flashRun([0, 1, 2, 3, 4])
    for (let i = 0; i < 5; i++) S.flashRate(run, 'got')
    expect(run.best).toBe(5)
    expect(run.xp).toBe(5 * S.XP.cardClean + S.XP.cardCombo)
    const later = S.flashRun([0])
    S.flashRate(later, 'almost'); S.flashRate(later, 'got')
    expect(later.xp).toBe(S.XP.cardLater)
  })
  it('skip moves the card to the end, unrated', () => {
    const run = S.flashRun([0, 1, 2])
    expect(S.flashSkip(run)).toBe(true)
    expect(run.queue).toEqual([1, 2, 0])
    expect(S.flashResults(run)).toEqual([])
  })
  it('card keys are stable 8-hex hashes; dates are local YYYY-MM-DD', () => {
    expect(S.cardKey('What is ATP?\nEnergy')).toMatch(/^[0-9a-f]{8}$/)
    expect(S.cardKey('a')).toBe(S.cardKey('a'))
    expect(S.cardKey('a')).not.toBe(S.cardKey('b'))
    expect(S.localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(S.fmtTime(125)).toBe('2:05')
  })
})
