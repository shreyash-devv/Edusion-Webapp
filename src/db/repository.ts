import { AppError } from '../lib/errors'
import type { AssetType, BriefContent, SessionRecord, SourceRecord, SourceType } from '../types/models'

const id = () => crypto.randomUUID()
const now = () => new Date().toISOString()

async function one<T>(stmt: D1PreparedStatement): Promise<T | null> {
  try { return (await stmt.first<T>()) ?? null } catch (error) { throw new AppError('DATABASE_ERROR', 'The database operation failed.', 500, true, error) }
}
async function run(stmt: D1PreparedStatement) {
  try { return await stmt.run() } catch (error) { throw new AppError('DATABASE_ERROR', 'The database operation failed.', 500, true, error) }
}

export async function createSession(db: D1Database, title = 'Untitled session') {
  const session: SessionRecord = { id: id(), title: title.trim().slice(0, 160) || 'Untitled session', status: 'pending', created_at: now(), updated_at: now() }
  await run(db.prepare('INSERT INTO sessions (id,title,status,created_at,updated_at) VALUES (?,?,?,?,?)').bind(session.id, session.title, session.status, session.created_at, session.updated_at))
  return session
}

export async function listSessions(db: D1Database, limit = 50): Promise<SessionRecord[]> {
  const result = await db.prepare('SELECT id, title, status, created_at, updated_at FROM sessions ORDER BY updated_at DESC LIMIT ?').bind(limit).all<SessionRecord>()
  return result.results
}

export async function deleteSession(db: D1Database, sessionId: string) {
  await getSessionBase(db, sessionId)
  await run(db.prepare('DELETE FROM chat_messages WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM generated_assets WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM briefs WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM sources WHERE session_id=?').bind(sessionId))
  await run(db.prepare('DELETE FROM sessions WHERE id=?').bind(sessionId))
}

export async function getSession(db: D1Database, sessionId: string) {
  const session = await one<SessionRecord>(db.prepare('SELECT * FROM sessions WHERE id=?').bind(sessionId))
  if (!session) throw new AppError('NOT_FOUND', 'Session not found.', 404)
  const sources = (await db.prepare('SELECT * FROM sources WHERE session_id=? ORDER BY created_at').bind(sessionId).all<SourceRecord>()).results
  const briefRow = await one<{ content: string; structured_content: string }>(db.prepare('SELECT content,structured_content FROM briefs WHERE session_id=?').bind(sessionId))
  const assets = (await db.prepare('SELECT type,content FROM generated_assets WHERE session_id=?').bind(sessionId).all<{ type: string; content: string }>()).results
  const chat = (await db.prepare('SELECT id,role,content,created_at FROM chat_messages WHERE session_id=? ORDER BY created_at').bind(sessionId).all()).results
  return {
    ...session,
    sources: sources.map(publicSource),
    brief: briefRow ? JSON.parse(briefRow.structured_content) : null,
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
  if (!source) throw new AppError('NOT_FOUND', 'Source not found.', 404)
  return source
}

export async function deleteSource(db: D1Database, sourceId: string) {
  const source = await one<SourceRecord>(db.prepare('SELECT * FROM sources WHERE id=?').bind(sourceId))
  if (!source) throw new AppError('NOT_FOUND', 'Source not found.', 404)
  await run(db.prepare('DELETE FROM sources WHERE id=?').bind(sourceId))
  return source
}

export async function getSourceContent(db: D1Database, sessionId: string) {
  const rows = (await db.prepare("SELECT id,name,type,extracted_content,metadata FROM sources WHERE session_id=? AND extraction_status='completed' ORDER BY created_at").bind(sessionId).all<{ id:string; name:string; type:string; extracted_content:string; metadata:string }>()).results
  if (!rows.length) throw new AppError('CONFLICT', 'Add at least one successfully extracted source first.', 409)
  return rows
}

export async function saveBrief(db: D1Database, sessionId: string, brief: BriefContent) {
  const timestamp = now(); const briefId = id(); const text = brief.sections.map((s) => `${s.title}\n${s.items.map((i) => `${i.lead ? i.lead + ' ' : ''}${i.body}`).join('\n')}`).join('\n\n')
  await run(db.prepare(`INSERT INTO briefs (id,session_id,content,structured_content,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET content=excluded.content,structured_content=excluded.structured_content,updated_at=excluded.updated_at`).bind(briefId,sessionId,text,JSON.stringify(brief),timestamp,timestamp))
  await run(db.prepare('DELETE FROM generated_assets WHERE session_id=?').bind(sessionId))
  await run(db.prepare("UPDATE sessions SET title=?,status='completed',updated_at=? WHERE id=?").bind(brief.subject.slice(0,160),timestamp,sessionId))
}

export async function getBrief(db: D1Database, sessionId: string) {
  const row = await one<{ structured_content: string }>(db.prepare('SELECT structured_content FROM briefs WHERE session_id=?').bind(sessionId))
  if (!row) throw new AppError('CONFLICT', 'Create the knowledge brief first.', 409)
  return JSON.parse(row.structured_content) as BriefContent
}

export async function getAsset(db: D1Database, sessionId: string, type: AssetType) {
  const row = await one<{ content: string }>(db.prepare('SELECT content FROM generated_assets WHERE session_id=? AND type=?').bind(sessionId,type))
  return row ? JSON.parse(row.content) : null
}
export async function saveAsset(db: D1Database, sessionId: string, type: AssetType, content: unknown) {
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
export async function getSessionBase(db:D1Database,sessionId:string){ const row=await one<SessionRecord>(db.prepare('SELECT * FROM sessions WHERE id=?').bind(sessionId)); if(!row) throw new AppError('NOT_FOUND','Session not found.',404); return row }
