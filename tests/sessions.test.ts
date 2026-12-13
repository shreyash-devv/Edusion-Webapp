import { beforeEach, describe, expect, it } from 'vitest'
import { addChat, createSession, insertSource, listSessions } from '../src/db/repository'

/* A real SQLite (Node's built-in node:sqlite) behind a tiny D1-shaped adapter, with every migration applied,
   so the empty-note SQL runs exactly as written. */
const migrations = import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sqliteModule = 'node:sqlite'
const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as any

function fakeD1() {
  const sql = new DatabaseSync(':memory:')
  Object.keys(migrations).sort().forEach((k) => sql.exec(migrations[k]))
  sql.exec('PRAGMA foreign_keys = OFF')
  const prepare = (query: string) => {
    let args: unknown[] = []
    const stmt = {
      bind: (...a: unknown[]) => ((args = a), stmt),
      first: async () => sql.prepare(query).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(query).all(...args) }),
      run: async () => (sql.prepare(query).run(...args), { meta: {} })
    }
    return stmt
  }
  return { db: { prepare } as unknown as D1Database, sql }
}

let db: D1Database
let sql: any
beforeEach(() => {
  ;({ db, sql } = fakeD1())
})

describe('new note reuses the empty note', () => {
  it('a second New note opens the same empty note instead of making another', async () => {
    const a = await createSession(db, 'u1')
    const b = await createSession(db, 'u1')
    expect(b.id).toBe(a.id)
    expect(sql.prepare('SELECT COUNT(*) AS n FROM sessions WHERE owner_id=?').get('u1').n).toBe(1)
  })
  it('a note with content is never reused; a fresh one is made', async () => {
    const a = await createSession(db, 'u1')
    await insertSource(db, { sessionId: a.id, type: 'text', name: 'Notes' })
    const b = await createSession(db, 'u1')
    expect(b.id).not.toBe(a.id)
    const c = await createSession(db, 'u1')
    expect(c.id).toBe(b.id)
  })
  it('a chat message also counts as content', async () => {
    const a = await createSession(db, 'u1')
    await addChat(db, a.id, 'user', 'hello')
    expect((await createSession(db, 'u1')).id).not.toBe(a.id)
  })
  it('is owner-scoped: another person never gets my empty note', async () => {
    const mine = await createSession(db, 'u1')
    const theirs = await createSession(db, 'u2')
    expect(theirs.id).not.toBe(mine.id)
  })
})

describe('Recents excludes empty notes', () => {
  it('lists notes with content, plus the open one even while empty', async () => {
    const full = await createSession(db, 'u1')
    await insertSource(db, { sessionId: full.id, type: 'text', name: 'Notes' })
    const empty = await createSession(db, 'u1')
    expect((await listSessions(db, 'u1')).map((s) => s.id)).toEqual([full.id])
    const withOpen = await listSessions(db, 'u1', 50, empty.id)
    expect(withOpen.map((s) => s.id).sort()).toEqual([full.id, empty.id].sort())
    expect(withOpen.find((s) => s.id === empty.id)?.empty).toBe(1)
    expect(withOpen.find((s) => s.id === full.id)?.empty).toBe(0)
  })
  it('keep= never reveals another person\'s note', async () => {
    const theirs = await createSession(db, 'u2')
    expect(await listSessions(db, 'u1', 50, theirs.id)).toEqual([])
  })
})
