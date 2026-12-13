import { AppError } from '../lib/errors'
import type { AssetType, BriefContent, SessionRecord, SourceRecord, SourceType } from '../types/models'
import { DEFAULT_LANG, isLang, type Lang } from '../i18n'

const id = () => crypto.randomUUID()
const now = () => new Date().toISOString()

async function one<T>(stmt: D1PreparedStatement): Promise<T | null> {
  try { return (await stmt.first<T>()) ?? null } catch (error) { throw new AppError('DATABASE_ERROR', 'err.db', 500, true, error) }
}
async function run(stmt: D1PreparedStatement) {
  try { return await stmt.run() } catch (error) { throw new AppError('DATABASE_ERROR', 'err.db', 500, true, error) }
}

/* An empty note: nothing was ever added to it (no sources, brief, brief job, chat, generated tools, card reviews or My notes).
   The title does not count, so a renamed but empty note is still empty. */
const EMPTY_TABLES = ['sources', 'briefs', 'brief_jobs', 'chat_messages', 'generated_assets', 'card_reviews']
const EMPTY = (s: string, withNotes = true) => [...EMPTY_TABLES, ...(withNotes ? ['user_notes'] : [])].map((t) => `NOT EXISTS (SELECT 1 FROM ${t} WHERE session_id=${s}.id)`).join(' AND ')
/* My notes (migration 0008) also count as content. Until that migration has run, the same query runs without
   them, so Recents and New note never fail because of it. */
const missingNotesTable = (e: unknown) => /no such table:\s*user_notes/i.test(String((e as { message?: string })?.message ?? e) + String((e as { details?: unknown })?.details ?? '') + String(((e as { details?: { message?: string } })?.details)?.message ?? ''))
async function withNotesFallback<T>(q: (withNotes: boolean) => Promise<T>): Promise<T> {
  try { return await q(true) } catch (e) { if (missingNotesTable(e)) return q(false); throw e }
}

/** New note. If this owner already has an empty note, that one is reopened instead (moved to the top of Recents),
 *  so clicking New note again and again, in any tab, never piles up "Untitled session" rows. */
export async function createSession(db: D1Database, ownerId: string, title = 'Untitled session') {
  const name = title.trim().slice(0, 160) || 'Untitled session'
  const empty = await withNotesFallback((n) => one<SessionRecord>(db.prepare(`SELECT s.id, s.title, s.status, s.created_at, s.updated_at FROM sessions s WHERE s.owner_id=? AND ${EMPTY('s', n)} ORDER BY s.updated_at DESC LIMIT 1`).bind(ownerId)))
  if (empty) {
    const session: SessionRecord = { ...empty, title: name === 'Untitled session' ? empty.title : name, updated_at: now() }
    await run(db.prepare('UPDATE sessions SET title=?, updated_at=? WHERE id=? AND owner_id=?').bind(session.title, session.updated_at, session.id, ownerId))
    return session
  }
  const session: SessionRecord = { id: id(), title: name, status: 'pending', created_at: now(), updated_at: now() }
  await run(db.prepare('INSERT INTO sessions (id,title,status,owner_id,created_at,updated_at) VALUES (?,?,?,?,?,?)').bind(session.id, session.title, session.status, ownerId, session.created_at, session.updated_at))
  return session
}

/** Recents: the owner's notes, newest first, without empty ones; except `keepId` (the note open right now), which
 *  stays listed even while empty. Each row says whether it is empty, so the browser can drop it once it is left. */
export async function listSessions(db: D1Database, ownerId: string, limit = 50, keepId = ''): Promise<Array<SessionRecord & { empty: number }>> {
  const result = await withNotesFallback((n) => db.prepare(`SELECT s.id, s.title, s.status, s.created_at, s.updated_at, CASE WHEN ${EMPTY('s', n)} THEN 1 ELSE 0 END AS empty FROM sessions s WHERE s.owner_id=? AND (s.id=? OR NOT (${EMPTY('s', n)})) ORDER BY s.updated_at DESC LIMIT ?`).bind(ownerId, keepId, limit).all<SessionRecord & { empty: number }>())
  return result.results
}

// Another user's session answers "not found", so its existence is not revealed.
export async function assertSessionOwner(db: D1Database, sessionId: string, ownerId: string) {
  const row = await one<{ id: string }>(db.prepare('SELECT id FROM sessions WHERE id=? AND owner_id=?').bind(sessionId, ownerId))
  if (!row) throw new AppError('NOT_FOUND', 'err.session_not_found', 404)
}

export async function deleteSession(db: D1Database, sessionId: string) {
  await getSessionBase(db, sessionId)
  await withNotesFallback(async (n) => { if (n) await run(db.prepare('DELETE FROM user_notes WHERE session_id=?').bind(sessionId)) }) // My notes go with the note
  await run(db.prepare('DELETE FROM card_reviews WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM chat_messages WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM generated_assets WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM brief_jobs WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM briefs WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM sources WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM sessions WHERE id=?').bind(sessionId))
}

export async function getSession(db: D1Database, sessionId: string) {
  const session = await one<SessionRecord>(db.prepare('SELECT * FROM sessions WHERE id=?').bind(sessionId))
  if (!session) throw new AppError('NOT_FOUND', 'err.session_not_found', 404)
  const sources = (await db.prepare('SELECT * FROM sources WHERE session_id=? ORDER BY created_at').bind(sessionId).all<SourceRecord>()).results
  const briefRow = await one<{ content: string; structured_content: string; language: string | null }>(db.prepare('SELECT content,structured_content,language FROM briefs WHERE session_id=?').bind(sessionId))
  const assets = (await db.prepare('SELECT type,content FROM generated_assets WHERE session_id=?').bind(sessionId).all<{ type: string; content: string }>()).results
  const chat = (await db.prepare('SELECT id,role,content,created_at FROM chat_messages WHERE session_id=? ORDER BY created_at').bind(sessionId).all()).results
  return {
    ...session,
    sources: sources.map(publicSource),
    brief: briefRow ? JSON.parse(briefRow.structured_content) : null,
    briefLanguage: briefRow ? (isLang(briefRow.language) ? briefRow.language : DEFAULT_LANG) : null,
    assets: Object.fromEntries(assets.map((a) => [a.type, JSON.parse(a.content)])),
    chat
  }
}

export const publicSource = (source: SourceRecord) => ({
  id: source.id, sessionId: source.session_id, type: source.type, name: source.name,
  originalReference: source.original_reference, status: source.extraction_status,
  metadata: source.metadata ? JSON.parse(source.metadata) : {}, error: source.error_message,
  createdAt: source.created_at, updatedAt: source.updated_at
})

export async function insertSource(db: D1Database, input: { sessionId: string; type: SourceType; name: string; originalReference?: string; objectKey?: string }) {
  const base = await getSessionBase(db, input.sessionId)
  const source: SourceRecord = { id: id(), session_id: input.sessionId, type: input.type, name: input.name.slice(0, 240), original_reference: input.originalReference ?? null, object_key: input.objectKey ?? null, extraction_status: 'pending', extracted_content: null, metadata: '{}', error_message: null, created_at: now(), updated_at: now() }
  await run(db.prepare(`INSERT INTO sources (id,session_id,type,name,original_reference,object_key,extraction_status,extracted_content,metadata,error_message,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(source.id,source.session_id,source.type,source.name,source.original_reference,source.object_key,source.extraction_status,null,'{}',null,source.created_at,source.updated_at))
  if (base.title === 'Untitled session') {
    await run(db.prepare('UPDATE sessions SET title=?, updated_at=? WHERE id=?').bind(input.name.slice(0, 160), now(), input.sessionId))
  } else {
    await run(db.prepare('UPDATE sessions SET updated_at=? WHERE id=?').bind(now(), input.sessionId))
  }
  return source
}

export async function updateSource(db: D1Database, sourceId: string, patch: { status: string; content?: string; metadata?: unknown; error?: string | null }) {
  await run(db.prepare('UPDATE sources SET extraction_status=?, extracted_content=COALESCE(?,extracted_content), metadata=COALESCE(?,metadata), error_message=?, updated_at=? WHERE id=?').bind(patch.status, patch.content ?? null, patch.metadata ? JSON.stringify(patch.metadata) : null, patch.error ?? null, now(), sourceId))
  const source = await one<SourceRecord>(db.prepare('SELECT * FROM sources WHERE id=?').bind(sourceId))
  if (!source) throw new AppError('NOT_FOUND', 'err.source_not_found', 404)
  return source
}

/** A PDF waiting for browser OCR whose tab went away (closed, reloaded) is marked failed after a while. */
export async function failStaleOcr(db: D1Database, sessionId: string, olderThanMs = 15 * 60 * 1000) {
  const cutoff = new Date(Date.now() - olderThanMs).toISOString()
  await run(db.prepare(`UPDATE sources SET extraction_status='failed', error_message='err.pdf_ocr_stopped', updated_at=? WHERE session_id=? AND extraction_status='processing' AND json_extract(metadata,'$.ocrPending') IS NOT NULL AND updated_at<?`).bind(now(), sessionId, cutoff))
}

/** A source with its session's owner check (null when it isn't this user's). */
export async function getOwnedSource(db: D1Database, sourceId: string, ownerId: string) {
  return one<SourceRecord>(db.prepare('SELECT s.* FROM sources s JOIN sessions p ON p.id=s.session_id WHERE s.id=? AND p.owner_id=?').bind(sourceId, ownerId))
}

export async function deleteSource(db: D1Database, sourceId: string, ownerId: string) {
  const source = await one<SourceRecord>(db.prepare('SELECT s.* FROM sources s JOIN sessions p ON p.id=s.session_id WHERE s.id=? AND p.owner_id=?').bind(sourceId, ownerId))
  if (!source) throw new AppError('NOT_FOUND', 'err.source_not_found', 404)
  await run(db.prepare('DELETE FROM sources WHERE id=?').bind(sourceId))
  return source
}

export async function getSourceContent(db: D1Database, sessionId: string) {
  const rows = (await db.prepare("SELECT id,name,type,extracted_content,metadata FROM sources WHERE session_id=? AND extraction_status='completed' ORDER BY created_at").bind(sessionId).all<{ id:string; name:string; type:string; extracted_content:string; metadata:string }>()).results
  if (!rows.length) throw new AppError('CONFLICT', 'err.need_source', 409)
  return rows
}

export async function saveBrief(db: D1Database, sessionId: string, brief: BriefContent, language: Lang = DEFAULT_LANG) {
  const timestamp = now(); const briefId = id(); const text = brief.sections.map((s) => `${s.title}\n${s.items.map((i) => `${i.lead ? i.lead + ' ' : ''}${i.body}`).join('\n')}`).join('\n\n')
  await run(db.prepare(`INSERT INTO briefs (id,session_id,content,structured_content,language,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET content=excluded.content,structured_content=excluded.structured_content,language=excluded.language,updated_at=excluded.updated_at`).bind(briefId,sessionId,text,JSON.stringify(brief),language,timestamp,timestamp))
  await run(db.prepare('DELETE FROM generated_assets WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM card_reviews WHERE session_id=?').bind(sessionId)) // a new brief means new flashcards
  await run(db.prepare("UPDATE sessions SET title=?,status='completed',updated_at=? WHERE id=?").bind(brief.subject.slice(0,160),timestamp,sessionId))
}

export async function getBrief(db: D1Database, sessionId: string) {
  return (await getBriefWithLanguage(db, sessionId)).brief
}
/** The brief plus the language it was written in (generated assets follow it). */
export async function getBriefWithLanguage(db: D1Database, sessionId: string): Promise<{ brief: BriefContent; language: Lang }> {
  const row = await one<{ structured_content: string; language: string | null }>(db.prepare('SELECT structured_content,language FROM briefs WHERE session_id=?').bind(sessionId))
  if (!row) throw new AppError('CONFLICT', 'err.need_brief', 409)
  return { brief: JSON.parse(row.structured_content) as BriefContent, language: isLang(row.language) ? row.language : DEFAULT_LANG }
}

export async function getAsset(db: D1Database, sessionId: string, type: AssetType) {
  const row = await one<{ content: string }>(db.prepare('SELECT content FROM generated_assets WHERE session_id=? AND type=?').bind(sessionId,type))
  return row ? JSON.parse(row.content) : null
}
export async function saveAsset(db: D1Database, sessionId: string, type: AssetType, content: unknown) {
  if (type === 'flashcards') await run(db.prepare('DELETE FROM card_reviews WHERE session_id=?').bind(sessionId)) // a new deck starts its schedule fresh
  const timestamp=now(); await run(db.prepare(`INSERT INTO generated_assets (id,session_id,type,content,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(session_id,type) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at`).bind(id(),sessionId,type,JSON.stringify(content),timestamp,timestamp))
}
export async function addChat(db:D1Database, sessionId:string, role:'user'|'assistant', content:string) {
  const timestamp=now(); const row={id:id(),role,content,created_at:timestamp};
  await run(db.prepare('INSERT INTO chat_messages (id,session_id,role,content,created_at) VALUES (?,?,?,?,?)').bind(row.id,sessionId,role,content,row.created_at));
  if (role === 'user') {
    const s = await one<SessionRecord>(db.prepare('SELECT title FROM sessions WHERE id=?').bind(sessionId))
    if (s && s.title === 'Untitled session') {
      const clean = content.trim().replace(/[\r\n]+/g, ' ').slice(0, 60)
      await run(db.prepare("UPDATE sessions SET title=?, updated_at=? WHERE id=?").bind(clean || 'Untitled session', timestamp, sessionId))
    } else {
      await run(db.prepare("UPDATE sessions SET updated_at=? WHERE id=?").bind(timestamp, sessionId))
    }
  } else {
    await run(db.prepare("UPDATE sessions SET updated_at=? WHERE id=?").bind(timestamp, sessionId))
  }
  return row
}
export async function getChat(db:D1Database, sessionId:string, limit=20) {
  return (await db.prepare('SELECT role,content,created_at FROM chat_messages WHERE session_id=? ORDER BY created_at DESC LIMIT ?').bind(sessionId,limit).all<{role:string;content:string;created_at:string}>()).results.reverse()
}
export async function getSessionBase(db:D1Database,sessionId:string){ const row=await one<SessionRecord>(db.prepare('SELECT * FROM sessions WHERE id=?').bind(sessionId)); if(!row) throw new AppError('NOT_FOUND','err.session_not_found',404); return row }

/* ---- My notes (the student's own writing in a note). Owner-scoped; html is already sanitised by the caller.
   updated_at is the version: a write names the version it was based on (null = none yet) and fails with
   the current copy when another tab saved in between, unless force is set. A blank note deletes the row. */
export interface UserNote { html: string; updatedAt: string | null }
export async function getUserNote(db: D1Database, ownerId: string, sessionId: string): Promise<UserNote> {
  const row = await one<{ content_html: string; updated_at: string }>(db.prepare('SELECT content_html, updated_at FROM user_notes WHERE owner_id=? AND session_id=?').bind(ownerId, sessionId))
  return row ? { html: row.content_html, updatedAt: row.updated_at } : { html: '', updatedAt: null }
}
export async function listUserNoteSessions(db: D1Database, ownerId: string): Promise<string[]> {
  const rows = (await db.prepare('SELECT n.session_id AS id FROM user_notes n JOIN sessions s ON s.id=n.session_id WHERE n.owner_id=? AND s.owner_id=?').bind(ownerId, ownerId).all<{ id: string }>()).results
  return (rows ?? []).map((r) => r.id)
}
const changed = (r: unknown) => Number((r as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0
/** a version strictly after the one it replaces (two saves in the same millisecond still differ) */
const nextStamp = (base: string | null) => {
  const t = Date.now(), b = base ? Date.parse(base) : NaN
  return new Date(Number.isFinite(b) && b >= t ? b + 1 : t).toISOString()
}
export async function putUserNote(db: D1Database, ownerId: string, sessionId: string, html: string, base: string | null, opts: { blank?: boolean; force?: boolean } = {}):
  Promise<{ ok: true; updatedAt: string | null } | { ok: false; current: UserNote }> {
  const conflict = async () => ({ ok: false as const, current: await getUserNote(db, ownerId, sessionId) })
  if (opts.blank) {
    if (opts.force) { await run(db.prepare('DELETE FROM user_notes WHERE owner_id=? AND session_id=?').bind(ownerId, sessionId)); return { ok: true, updatedAt: null } }
    if (base === null) return (await getUserNote(db, ownerId, sessionId)).updatedAt === null ? { ok: true, updatedAt: null } : conflict()
    return changed(await run(db.prepare('DELETE FROM user_notes WHERE owner_id=? AND session_id=? AND updated_at=?').bind(ownerId, sessionId, base))) ? { ok: true, updatedAt: null } : conflict()
  }
  const stamp = nextStamp(base)
  if (opts.force) {
    const prev = (await getUserNote(db, ownerId, sessionId)).updatedAt
    const forced = nextStamp(prev && (!base || prev > base) ? prev : base)
    await run(db.prepare('INSERT INTO user_notes (owner_id, session_id, content_html, updated_at) VALUES (?,?,?,?) ON CONFLICT(owner_id, session_id) DO UPDATE SET content_html=excluded.content_html, updated_at=excluded.updated_at').bind(ownerId, sessionId, html, forced))
    return { ok: true, updatedAt: forced }
  }
  const result = base === null
    ? await run(db.prepare('INSERT INTO user_notes (owner_id, session_id, content_html, updated_at) VALUES (?,?,?,?) ON CONFLICT(owner_id, session_id) DO NOTHING').bind(ownerId, sessionId, html, stamp))
    : await run(db.prepare('UPDATE user_notes SET content_html=?, updated_at=? WHERE owner_id=? AND session_id=? AND updated_at=?').bind(html, stamp, ownerId, sessionId, base))
  return changed(result) ? { ok: true, updatedAt: stamp } : conflict()
}
