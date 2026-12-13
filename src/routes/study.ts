/* Study progress API (login required, everything scoped to the logged-in user's owner_id):
   GET  /api/study/stats?today=YYYY-MM-DD          total XP, daily streak, best streak, today's XP
   GET  /api/study/cards/:sessionId?today=…        the review schedule of that note's flashcards
   POST /api/study/finish                          record a finished quiz / flashcard session
   The rules (streak, Leitner boxes, XP caps) live in src/lib/study.ts. */
import { Hono, type Context } from 'hono'
import type { AppEnv } from '../types/models'
import { requireUser } from '../lib/auth'
import { ValidationError, errKey } from '../lib/errors'
import { assertSessionOwner, getAsset } from '../db/repository'
import { idParam, studyFinishInput } from '../validation/schemas'
import { allowedXp, currentStreak, dueAfter, nextBox, nextStreak, plausibleToday, type Day } from '../lib/study'

export const study = new Hono<AppEnv>()
study.use('*', requireUser)

interface StatsRow { xp: number; streak: number; best_streak: number; last_day: string | null; day_xp: number; sessions: number }

const today = (raw: unknown): Day => {
  if (!plausibleToday(raw)) throw new ValidationError('err.invalid_request')
  return raw
}
const readStats = (c: Context<AppEnv>) =>
  c.env.DB.prepare('SELECT xp, streak, best_streak, last_day, day_xp, sessions FROM study_stats WHERE owner_id=?').bind(c.get('user').id).first<StatsRow>()

const view = (row: StatsRow | null, day: Day) => {
  const s = { streak: row?.streak ?? 0, best: row?.best_streak ?? 0, lastDay: row?.last_day ?? null }
  return {
    xp: row?.xp ?? 0,
    streak: currentStreak(s, day),
    best: s.best,
    lastDay: s.lastDay,
    todayXp: row && row.last_day === day ? row.day_xp : 0,
    studiedToday: !!row && row.last_day === day,
    sessions: row?.sessions ?? 0
  }
}

study.get('/stats', async (c) => {
  const day = today(c.req.query('today'))
  return c.json(view(await readStats(c), day))
})

study.get('/cards/:id', async (c) => {
  const parsed = idParam.safeParse(c.req.param('id'))
  if (!parsed.success) throw new ValidationError('err.invalid_request')
  await assertSessionOwner(c.env.DB, parsed.data, c.get('user').id)
  const { results } = await c.env.DB.prepare('SELECT card_key AS key, box, due_day AS due FROM card_reviews WHERE owner_id=? AND session_id=?')
    .bind(c.get('user').id, parsed.data).all<{ key: string; box: number; due: string }>()
  return c.json({ cards: results ?? [] })
})

/** how many items the note's quiz / deck really has: a session can't claim more than that */
const assetSize = (asset: unknown, kind: 'quiz' | 'flash') => {
  const list = Array.isArray(asset) ? asset : (asset as Record<string, unknown> | null)?.[kind === 'quiz' ? 'questions' : 'flashcards']
  return Array.isArray(list) ? list.length : 0
}

study.post('/finish', async (c) => {
  const result = studyFinishInput.safeParse(await c.req.json().catch(() => null))
  if (!result.success) throw new ValidationError(errKey(result.error.issues[0]?.message))
  const input = result.data
  const day = today(input.today)
  const ownerId = c.get('user').id
  await assertSessionOwner(c.env.DB, input.sessionId, ownerId)
  const size = assetSize(await getAsset(c.env.DB, input.sessionId, input.kind === 'quiz' ? 'quiz' : 'flashcards'), input.kind)
  if (!size || input.total > size) throw new ValidationError('err.invalid_request')

  const prev = await readStats(c)
  const earnedToday = prev && prev.last_day === day ? prev.day_xp : 0
  const gained = allowedXp(input.xp, input.total, earnedToday)
  const streak = nextStreak({ streak: prev?.streak ?? 0, best: prev?.best_streak ?? 0, lastDay: prev?.last_day ?? null }, day)
  const dayXp = streak.lastDay === day ? earnedToday + gained : earnedToday
  const now = new Date().toISOString()
  const writes = [c.env.DB.prepare(`INSERT INTO study_stats (owner_id, xp, streak, best_streak, last_day, day_xp, sessions, updated_at) VALUES (?,?,?,?,?,?,1,?)
    ON CONFLICT(owner_id) DO UPDATE SET xp=xp+excluded.xp, streak=excluded.streak, best_streak=excluded.best_streak, last_day=excluded.last_day, day_xp=excluded.day_xp, sessions=sessions+1, updated_at=excluded.updated_at`)
    .bind(ownerId, gained, streak.streak, streak.best, streak.lastDay, dayXp, now)]

  if (input.kind === 'flash' && input.cards?.length) {
    const keys = [...new Map(input.cards.map((k) => [k.key, k])).values()].slice(0, size)
    const { results } = await c.env.DB.prepare(`SELECT card_key, box FROM card_reviews WHERE owner_id=? AND session_id=? AND card_key IN (${keys.map(() => '?').join(',')})`)
      .bind(ownerId, input.sessionId, ...keys.map((k) => k.key)).all<{ card_key: string; box: number }>()
    const boxes = new Map((results ?? []).map((r) => [r.card_key, r.box]))
    for (const card of keys) {
      const box = nextBox(boxes.get(card.key) ?? 0, card.result)
      writes.push(c.env.DB.prepare(`INSERT INTO card_reviews (owner_id, session_id, card_key, box, due_day, updated_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(owner_id, session_id, card_key) DO UPDATE SET box=excluded.box, due_day=excluded.due_day, updated_at=excluded.updated_at`)
        .bind(ownerId, input.sessionId, card.key, box, dueAfter(box, day), now))
    }
  }
  await c.env.DB.batch(writes)
  return c.json({ gained, ...view(await readStats(c), day) })
})
