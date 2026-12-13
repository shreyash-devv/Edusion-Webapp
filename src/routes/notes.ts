/* My notes API (login required, owner-scoped; the session must belong to the logged-in user):
   GET /api/sessions/:id/notes   → { html, updatedAt }   (html "" and updatedAt null when nothing is written yet)
   PUT /api/sessions/:id/notes   { html, base, force? } → { html, updatedAt }
        base = the updatedAt the browser edited from. Another tab saved since → 409 with the current copy,
        unless force (the person chose "Keep mine"). Over 200 KB after sanitising → 413.
   GET /api/notes                → { sessions: [ids] }  (which notes have personal notes, for Recents)
   Stored and returned HTML is always run through the sanitiser (src/lib/notes-html.ts). */
import { Hono, type Context } from 'hono'
import type { AppEnv } from '../types/models'
import { requireUser } from '../lib/auth'
import { AppError, ValidationError, errKey } from '../lib/errors'
import { assertSessionOwner, getUserNote, listUserNoteSessions, putUserNote } from '../db/repository'
import { idParam, userNoteInput } from '../validation/schemas'
import { t } from '../i18n'
import { NOTE_MAX_BYTES, NOTE_MAX_INPUT, noteBytes, noteIsBlank, sanitizeNoteHtml } from '../lib/notes-html'

export const notes = new Hono<AppEnv>()
notes.use('/sessions/:id/notes', requireUser)
notes.use('/notes', requireUser)

const sessionOf = async (c: Context<AppEnv>) => {
  const parsed = idParam.safeParse(c.req.param('id'))
  if (!parsed.success) throw new ValidationError('err.invalid_request')
  await assertSessionOwner(c.env.DB, parsed.data, c.get('user').id)
  return parsed.data
}

notes.get('/sessions/:id/notes', async (c) => {
  const sessionId = await sessionOf(c)
  const note = await getUserNote(c.env.DB, c.get('user').id, sessionId)
  c.header('Cache-Control', 'no-store')
  return c.json({ html: sanitizeNoteHtml(note.html), updatedAt: note.updatedAt })
})

notes.put('/sessions/:id/notes', async (c) => {
  const sessionId = await sessionOf(c)
  const raw = await c.req.text()
  if (raw.length > NOTE_MAX_INPUT + 1000) throw new AppError('VALIDATION_ERROR', 'err.note_too_long', 413)
  let body: unknown = null
  try { body = JSON.parse(raw) } catch { body = null }
  const parsed = userNoteInput.safeParse(body)
  if (!parsed.success) {
    const key = errKey(parsed.error.issues[0]?.message)
    if (key === 'err.note_too_long') throw new AppError('VALIDATION_ERROR', key, 413)
    throw new ValidationError(key)
  }
  const html = sanitizeNoteHtml(parsed.data.html)
  if (noteBytes(html) > NOTE_MAX_BYTES) throw new AppError('VALIDATION_ERROR', 'err.note_too_long', 413)
  const result = await putUserNote(c.env.DB, c.get('user').id, sessionId, html, parsed.data.base, { blank: noteIsBlank(html), force: parsed.data.force })
  if (!result.ok) {
    return c.json({ error: { code: 'CONFLICT', key: 'err.note_conflict', message: t(c.get('lang'), 'err.note_conflict'), retryable: false }, current: { html: sanitizeNoteHtml(result.current.html), updatedAt: result.current.updatedAt } }, 409)
  }
  return c.json({ html, updatedAt: result.updatedAt })
})

notes.get('/notes', async (c) => {
  c.header('Cache-Control', 'no-store')
  return c.json({ sessions: await listUserNoteSessions(c.env.DB, c.get('user').id) })
})
