import { beforeEach, describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { NOTE_MAX_BYTES, noteIsBlank, sanitizeNoteHtml } from '../src/lib/notes-html'
import { notes } from '../src/routes/notes'
import { AUTH_COOKIE, sha256Hex } from '../src/lib/auth'
import { safeError } from '../src/lib/errors'
import { createSession, deleteSession, getUserNote, listSessions, putUserNote, saveAsset, saveBrief } from '../src/db/repository'
import type { AppEnv } from '../src/types/models'
// the browser script, run as-is (no #ws here, so it only sets the pure core on globalThis.EdusionNotesCore)
import source from '../public/static/notes.js?raw'

new Function(source).call(globalThis)
const Core = (globalThis as any).EdusionNotesCore as { sanitize(h: string): string; toMarkdown(h: string): string; toText(h: string): string; words(h: string): number; isBlank(h: string): boolean }

/* -------------------------------------------------------------- sanitiser (server and browser agree) */
const both = (html: string) => {
  const server = sanitizeNoteHtml(html)
  expect(Core.sanitize(html)).toBe(server)
  return server
}
/* every tag in the output is one of ours, with no attribute but data-checked on li; any other "<" is escaped text */
const noDanger = (out: string) => {
  for (const tag of out.match(/<[^>]*>/g) ?? []) expect(tag).toMatch(/^<(\/?(p|h1|h2|strong|em|u|s|ul|ol|li|blockquote|code)|br|li data-checked="(true|false)")>$/)
  expect(out.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/)
}

describe('My notes sanitiser', () => {
  it('keeps the allowed tags', () => {
    const html = '<p>Title</p><h1>T</h1><h2>H</h2><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <code>c</code><br>x</p><ul><li>a</li></ul><ol><li>1</li></ol><blockquote><p>q</p></blockquote>'
    expect(both(html)).toBe(html)
  })
  it('keeps checklist items with a normalised data-checked, nothing else', () => {
    expect(both('<ul><li data-checked="true" class="x" style="color:red">done</li><li data-checked=FALSE>todo</li><li data-checked="maybe">?</li></ul>'))
      .toBe('<ul><li data-checked="true">done</li><li data-checked="false">todo</li><li data-checked="false">?</li></ul>')
  })
  it('strips every attribute from other tags', () => {
    expect(both('<p class="a" style="font:20px Comic Sans" data-checked="true" id="x" onclick="alert(1)">hi</p>')).toBe('<p>hi</p>')
  })
  it('renames b, i, strike, div, h3…h6', () => {
    expect(both('<div><b>a</b><i>b</i><strike>c</strike><del>d</del></div><h3>e</h3><h6>f</h6>')).toBe('<p><strong>a</strong><em>b</em><s>c</s><s>d</s></p><h2>e</h2><h2>f</h2>')
  })
  it('XSS: script, img onerror, svg, iframe, javascript: links and event handlers are gone', () => {
    const attacks = [
      '<img src=x onerror=alert(1)>',
      '<p>a<img src=x onerror="alert(1)">b</p>',
      '<script>alert(1)</script>ok',
      '<svg onload=alert(1)><script>alert(1)</script></svg>',
      '<iframe src="javascript:alert(1)"></iframe>',
      '<a href="javascript:alert(1)">click</a>',
      '<p onmouseover="alert(1)">x</p>',
      '<style>p{background:url(javascript:alert(1))}</style><p>y</p>',
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
      '<<script>alert(1)//<</script>',
      '<img src="x" onerror="alert(1)"',
      '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
      '<template><img src=x onerror=alert(1)></template>',
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>'
    ]
    for (const a of attacks) noDanger(both(a))
    expect(both('<img src=x onerror=alert(1)>')).toBe('')
    expect(both('<a href="javascript:alert(1)">click</a>')).toBe('<p>click</p>')
    expect(both('<script>alert(1)</script>ok')).toBe('<p>ok</p>')
    expect(both('<p>&lt;img&gt; &amp; 5 < 6</p>')).toBe('<p>&lt;img&gt; &amp; 5 &lt; 6</p>')
  })
  it('paste from Word / Google Docs / a website: styles, spans, comments and head go, structure stays', () => {
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>p.MsoNormal{margin:0}</style></head><body><!--StartFragment--><p class="MsoNormal" style="margin:0in"><span style="font-family:Calibri;color:#C00000"><b>Cell</b> biology<o:p></o:p></span></p><p class="MsoListParagraph"><span>Mitosis</span></p><!--EndFragment--></body></html>`
    expect(both(word)).toBe('<p><strong>Cell</strong> biology</p><p>Mitosis</p>')
    const gdocs = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38"><span style="font-size:11pt;font-weight:700">Bold</span></p><ul><li dir="ltr"><p dir="ltr"><span>one</span></p></li></ul></b>'
    const out = both(gdocs)
    noDanger(out)
    expect(out).toContain('<li>one</li>')
    const site = '<div class="post"><h4 style="color:red">Heading</h4><span>text <a href="/x">link</a></span><table><tr><td>a</td><td>b</td></tr></table><button onclick="x()">Buy</button></div>'
    const s = both(site)
    noDanger(s)
    expect(s).toContain('<h2>Heading</h2>')
    expect(s).toContain('link')
    expect(s).not.toContain('Buy')
  })
  it('wraps loose text and closes what is left open', () => {
    expect(both('hello <b>world')).toBe('<p>hello <strong>world</strong></p>')
    expect(both('<li>a<li>b')).toBe('<ul><li>a</li><li>b</li></ul>')
    expect(both('</p></ul>x')).toBe('<p>x</p>')
  })
  it('blank detection', () => {
    expect(noteIsBlank(sanitizeNoteHtml('<p><br></p><p>&nbsp;</p>'))).toBe(true)
    expect(noteIsBlank(sanitizeNoteHtml('<p>a</p>'))).toBe(false)
    expect(Core.isBlank('<p><br></p>')).toBe(true)
  })
  it('stays fast on hostile input', () => {
    const t = Date.now()
    sanitizeNoteHtml('<a "'.repeat(50_000))
    Core.sanitize('<p '.repeat(50_000))
    expect(Date.now() - t).toBeLessThan(1500)
  })
})

/* -------------------------------------------------------------- export */
describe('My notes export', () => {
  const html = '<p>Photosynthesis</p><p>Light <strong>reactions</strong> make <em>ATP</em> and <s>sugar</s> <code>NADPH</code>.</p><h2>Steps</h2><ol><li>Absorb light</li><li>Split water</li></ol><ul><li>Chlorophyll</li><li>Thylakoid<ul><li>grana</li></ul></li></ul><ul><li data-checked="true">Read chapter</li><li data-checked="false">Flashcards</li></ul><blockquote><p>Plants make food.</p><p><em>From Brief</em></p></blockquote>'
  it('converts to Markdown (title as # heading, checklists as task items)', () => {
    expect(Core.toMarkdown(html)).toBe([
      '# Photosynthesis',
      'Light **reactions** make *ATP* and ~~sugar~~ `NADPH`.',
      '## Steps',
      '1. Absorb light\n2. Split water',
      '- Chlorophyll\n- Thylakoid\n    - grana',
      '- [x] Read chapter\n- [ ] Flashcards',
      '> Plants make food.\n>\n> *From Brief*'
    ].join('\n\n') + '\n')
  })
  it('converts to plain text', () => {
    const txt = Core.toText(html)
    expect(txt.startsWith('Photosynthesis\n\nLight reactions make ATP and sugar NADPH.')).toBe(true)
    expect(txt).toContain('• Chlorophyll')
    expect(txt).toContain('[x] Read chapter')
    expect(txt).not.toMatch(/[<>*`]{2}/)
  })
  it('decodes entities and counts words', () => {
    expect(Core.toText('<p>a &amp; b &lt;c&gt;</p>')).toBe('a & b <c>\n')
    expect(Core.words('<p>one two</p><ul><li>three</li></ul>')).toBe(3)
    expect(Core.words('<p>नमस्ते दुनिया</p>')).toBe(2)
    expect(Core.toMarkdown('<p><br></p>')).toBe('')
  })
  it('exports never contain script, even from hostile input', () => {
    expect(Core.toMarkdown('<p>x</p><script>alert(1)</script>')).toBe('# x\n')
  })
})

/* -------------------------------------------------------------- repository + API */
const migrations = import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sqliteModule = 'node:sqlite'
const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as any

function fakeD1() {
  const sql = new DatabaseSync(':memory:')
  Object.keys(migrations).sort().forEach((k) => sql.exec(migrations[k]))
  sql.exec('PRAGMA foreign_keys = ON')
  const prepare = (query: string) => {
    let args: unknown[] = []
    const stmt = {
      bind: (...a: unknown[]) => ((args = a), stmt),
      first: async () => sql.prepare(query).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(query).all(...args) }),
      run: async () => { const r = sql.prepare(query).run(...args); return { meta: { changes: Number(r.changes) } } }
    }
    return stmt
  }
  return { db: { prepare, batch: async (s: any[]) => Promise.all(s.map((x) => x.run())) } as unknown as D1Database, sql }
}

let db: D1Database
let sql: any
const NOW = () => new Date().toISOString()
const addUser = (id: string) => sql.prepare('INSERT INTO users (id,email,name,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)').run(id, id + '@x.test', id, 'h', 's', NOW())
const loginAs = async (id: string) => {
  const token = id.padEnd(64, '0').replace(/[^0-9a-f]/g, 'a').slice(0, 64)
  sql.prepare('INSERT INTO auth_sessions (id,user_id,expires_at,created_at) VALUES (?,?,?,?)').run(await sha256Hex(token), id, new Date(Date.now() + 864e5).toISOString(), NOW())
  return `${AUTH_COOKIE}=${token}`
}
const app = new Hono<AppEnv>()
app.use('*', async (c, next) => { c.set('lang', 'en'); c.set('langFromCookie', false); await next() })
app.route('/api', notes)
app.onError((e, c) => { const s = safeError(e, 'en'); return c.json(s.body, s.status as any) })
const call = (path: string, init: RequestInit & { cookie?: string } = {}) =>
  app.request(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.cookie ? { Cookie: init.cookie } : {}), ...(init.headers || {}) } }, { DB: db } as any)

beforeEach(() => {
  ;({ db, sql } = fakeD1())
  addUser('u1')
  addUser('u2')
})

describe('My notes API', () => {
  it('requires login', async () => {
    const s = await createSession(db, 'u1')
    expect((await call(`/api/sessions/${s.id}/notes`)).status).toBe(401)
    expect((await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', body: JSON.stringify({ html: '<p>x</p>', base: null }) })).status).toBe(401)
    expect((await call('/api/notes')).status).toBe(401)
  })
  it('saves, sanitises and reads back; owner-scoped', async () => {
    const me = await loginAs('u1'), them = await loginAs('u2')
    const s = await createSession(db, 'u1')
    const empty = await (await call(`/api/sessions/${s.id}/notes`, { cookie: me })).json() as any
    expect(empty).toEqual({ html: '', updatedAt: null })
    const put = await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: '<p>Hi<img src=x onerror=alert(1)></p><script>x</script>', base: null }) })
    expect(put.status).toBe(200)
    const saved = await put.json() as any
    expect(saved.html).toBe('<p>Hi</p>')
    expect(saved.updatedAt).toBeTruthy()
    const got = await (await call(`/api/sessions/${s.id}/notes`, { cookie: me })).json() as any
    expect(got).toEqual({ html: '<p>Hi</p>', updatedAt: saved.updatedAt })
    // another account: the note does not exist for them
    expect((await call(`/api/sessions/${s.id}/notes`, { cookie: them })).status).toBe(404)
    expect((await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: them, body: JSON.stringify({ html: '<p>mine</p>', base: null }) })).status).toBe(404)
    expect((await getUserNote(db, 'u1', s.id)).html).toBe('<p>Hi</p>')
    expect(await (await call('/api/notes', { cookie: me })).json()).toEqual({ sessions: [s.id] })
    expect(await (await call('/api/notes', { cookie: them })).json()).toEqual({ sessions: [] })
  })
  it('even a raw stored row is sanitised on the way out', async () => {
    const me = await loginAs('u1')
    const s = await createSession(db, 'u1')
    sql.prepare('INSERT INTO user_notes (owner_id,session_id,content_html,updated_at) VALUES (?,?,?,?)').run('u1', s.id, '<p onclick=x>a</p><img src=x onerror=alert(1)>', NOW())
    expect(((await (await call(`/api/sessions/${s.id}/notes`, { cookie: me })).json()) as any).html).toBe('<p>a</p>')
  })
  it('rejects bad ids and bad bodies', async () => {
    const me = await loginAs('u1')
    const s = await createSession(db, 'u1')
    expect((await call('/api/sessions/not-a-uuid/notes', { cookie: me })).status).toBe(400)
    expect((await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: '{"html":5}' })).status).toBe(400)
    expect((await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: 'nope' })).status).toBe(400)
    expect((await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: 'x', base: null, extra: 1 }) })).status).toBe(400)
  })
  it('size cap: over 200 KB is refused with a friendly message', async () => {
    const me = await loginAs('u1')
    const s = await createSession(db, 'u1')
    const big = '<p>' + 'a'.repeat(NOTE_MAX_BYTES) + '</p>'
    const r = await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: big, base: null }) })
    expect(r.status).toBe(413)
    expect(((await r.json()) as any).error.key).toBe('err.note_too_long')
    const huge = await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: 'a'.repeat(500_000), base: null }) })
    expect(huge.status).toBe(413)
    expect((await getUserNote(db, 'u1', s.id)).updatedAt).toBeNull()
  })
  it('updated_at conflict: a write from a stale tab gets 409 with the current copy; force keeps mine', async () => {
    const me = await loginAs('u1')
    const s = await createSession(db, 'u1')
    const put = (html: string, base: string | null, force?: boolean) => call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html, base, ...(force ? { force } : {}) }) })
    const a = await (await put('<p>tab A</p>', null)).json() as any
    const b = await (await put('<p>tab A again</p>', a.updatedAt)).json() as any
    expect(b.updatedAt > a.updatedAt).toBe(true)
    // tab B still thinks the version is a.updatedAt
    const stale = await put('<p>tab B</p>', a.updatedAt)
    expect(stale.status).toBe(409)
    const body = await stale.json() as any
    expect(body.error.key).toBe('err.note_conflict')
    expect(body.current).toEqual({ html: '<p>tab A again</p>', updatedAt: b.updatedAt })
    // a second "first save" from another tab also conflicts
    expect((await put('<p>new tab</p>', null)).status).toBe(409)
    const forced = await put('<p>tab B wins</p>', a.updatedAt, true)
    expect(forced.status).toBe(200)
    const f = await forced.json() as any
    expect(f.updatedAt > b.updatedAt).toBe(true)
    expect((await getUserNote(db, 'u1', s.id)).html).toBe('<p>tab B wins</p>')
  })
  it('clearing the note deletes the row', async () => {
    const me = await loginAs('u1')
    const s = await createSession(db, 'u1')
    const a = await (await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: '<p>x</p>', base: null }) })).json() as any
    const c = await call(`/api/sessions/${s.id}/notes`, { method: 'PUT', cookie: me, body: JSON.stringify({ html: '<p><br></p>', base: a.updatedAt }) })
    expect(c.status).toBe(200)
    expect(((await c.json()) as any).updatedAt).toBeNull()
    expect(sql.prepare('SELECT COUNT(*) AS n FROM user_notes').get().n).toBe(0)
  })
})

describe('My notes survive regenerating, and go with the note', () => {
  const brief = { subject: 'Cells', summary: 's', sections: [{ title: 'A', items: [{ lead: '', body: 'b' }] }] } as any
  it('a new brief and new tools never clear My notes', async () => {
    const s = await createSession(db, 'u1')
    await putUserNote(db, 'u1', s.id, '<p>My own work</p>', null)
    await saveBrief(db, s.id, brief, 'en')
    await saveAsset(db, s.id, 'flashcards', { flashcards: [] })
    await saveAsset(db, s.id, 'quiz', { questions: [] })
    await saveBrief(db, s.id, brief, 'en') // "Regenerate brief"
    expect((await getUserNote(db, 'u1', s.id)).html).toBe('<p>My own work</p>')
  })
  it('deleting the study note deletes its notes (explicitly and by the foreign key)', async () => {
    const s = await createSession(db, 'u1')
    await putUserNote(db, 'u1', s.id, '<p>x</p>', null)
    await deleteSession(db, s.id)
    expect(sql.prepare('SELECT COUNT(*) AS n FROM user_notes').get().n).toBe(0)
    const t = await createSession(db, 'u1')
    await putUserNote(db, 'u1', t.id, '<p>y</p>', null)
    sql.prepare('DELETE FROM sessions WHERE id=?').run(t.id) // cascade
    expect(sql.prepare('SELECT COUNT(*) AS n FROM user_notes').get().n).toBe(0)
    // and with the account: both foreign keys cascade
    const fks = sql.prepare("SELECT \"table\" AS t, on_delete AS d FROM pragma_foreign_key_list('user_notes')").all()
    expect(fks.map((f: any) => `${f.t}:${f.d}`).sort()).toEqual(['sessions:CASCADE', 'users:CASCADE'])
  })
  it('a note with only My notes counts as content (kept in Recents, not reused as "empty")', async () => {
    const s = await createSession(db, 'u1')
    await putUserNote(db, 'u1', s.id, '<p>first thoughts</p>', null)
    expect((await createSession(db, 'u1')).id).not.toBe(s.id)
    expect((await listSessions(db, 'u1')).map((r) => r.id)).toContain(s.id)
  })
  it('Recents still works before migration 0008 is applied', async () => {
    const s = await createSession(db, 'u1')
    sql.exec('DROP TABLE user_notes')
    await expect(listSessions(db, 'u1', 50, s.id)).resolves.toHaveLength(1)
    expect((await createSession(db, 'u1')).id).toBe(s.id)
    await expect(deleteSession(db, s.id)).resolves.toBeUndefined()
  })
})
