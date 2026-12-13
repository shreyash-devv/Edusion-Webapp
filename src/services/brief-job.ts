import { AppError, ValidationError, storedErrorKey } from '../lib/errors'
import { getBriefWithLanguage, saveBrief } from '../db/repository'
import type { BriefContent } from '../types/models'
import type { Lang } from '../i18n'
import { AIService, chunkText, type SourceContext } from './ai'
import { LIMITS, planBrief, sourceSignature, type ChunkRef } from './chunking'
import { sessionProfile } from '../lib/learner-store'

/* Step-wise brief generation.
   POST /process (and /process/continue) each do a bounded amount of work: read up to
   CHUNKS_PER_STEP chunks (in parallel), or write the final brief. State lives in D1, so a
   reload, a second tab or a failed step simply continues from the last finished chunk.
   Small sources (the common case, and a 2-hour transcript) finish in the first step. */

export const CHUNKS_PER_STEP = 2
const LEASE_MS = 240_000
const STALE_MS = 24 * 60 * 60 * 1000

export type JobRow = {
  id: string; session_id: string; status: 'running' | 'completed' | 'failed'; mode: 'direct' | 'chunked'; language: string
  source_signature: string; chunks: string; notes: string; note_tokens: number; total_chunks: number; done_chunks: number
  evidence: string | null; regenerate: number; error_key: string | null; failures: number; lease_until: number; created_at: string; updated_at: string
}
export type JobView = { id: string; status: JobRow['status']; mode: JobRow['mode']; phase: 'reading' | 'writing' | 'done'; done: number; total: number; busy?: boolean; errorKey?: string | null }
export type StepResult = { job: JobView; brief?: BriefContent & { sourceCount: number }; briefLanguage?: Lang }

const now = () => new Date().toISOString()
async function exec<T>(work: Promise<T>): Promise<T> {
  try { return await work } catch (error) { throw new AppError('DATABASE_ERROR', 'err.db', 500, true, error) }
}

export const jobView = (job: JobRow, busy = false): JobView => ({
  id: job.id, status: job.status, mode: job.mode,
  phase: job.status === 'completed' ? 'done' : job.done_chunks < job.total_chunks ? 'reading' : 'writing',
  done: job.done_chunks, total: job.total_chunks, ...(busy ? { busy } : {}), errorKey: job.error_key
})

export const getJob = (db: D1Database, id: string) => exec(db.prepare('SELECT * FROM brief_jobs WHERE id=?').bind(id).first<JobRow>())

/** The unfinished job for a session, if any (ignores abandoned ones). */
export async function runningJob(db: D1Database, sessionId: string) {
  const job = await exec(db.prepare("SELECT * FROM brief_jobs WHERE session_id=? AND status='running' ORDER BY created_at DESC LIMIT 1").bind(sessionId).first<JobRow>())
  return job && Date.now() - Date.parse(job.updated_at) < STALE_MS ? job : null
}

/** Notes from the job that produced the current brief, when the sources haven't changed since. */
export async function completedEvidence(db: D1Database, sessionId: string, signature: string) {
  const row = await exec(db.prepare("SELECT evidence FROM brief_jobs WHERE session_id=? AND status='completed' AND source_signature=? AND evidence IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(sessionId, signature).first<{ evidence: string }>())
  return row?.evidence ?? null
}

/** directTokens: the provider's one-call threshold (AIService.directTokens); longer sources become a chunked job. */
export async function startJob(db: D1Database, sessionId: string, lang: Lang, sources: SourceContext[], regenerate: boolean, directTokens = LIMITS.directTokens) {
  const plan = planBrief(sources, { ...LIMITS, directTokens })
  if (plan.mode === 'chunked' && !plan.chunks.length) throw new ValidationError('err.too_long')
  const job: JobRow = {
    id: crypto.randomUUID(), session_id: sessionId, status: 'running', mode: plan.mode, language: lang,
    source_signature: sourceSignature(sources), chunks: JSON.stringify(plan.chunks), notes: JSON.stringify(plan.chunks.map(() => null)),
    note_tokens: plan.noteTokens, total_chunks: plan.chunks.length, done_chunks: 0, evidence: null, regenerate: regenerate ? 1 : 0,
    error_key: null, failures: 0, lease_until: 0, created_at: now(), updated_at: now()
  }
  await exec(db.batch([
    // unfinished jobs are replaced; the last completed one keeps serving evidence until this one finishes
    db.prepare("DELETE FROM brief_jobs WHERE session_id=? AND status!='completed'").bind(sessionId),
    db.prepare(`INSERT INTO brief_jobs (id,session_id,status,mode,language,source_signature,chunks,notes,note_tokens,total_chunks,done_chunks,regenerate,lease_until,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(job.id, sessionId, job.status, job.mode, lang, job.source_signature, job.chunks, job.notes, job.note_tokens, job.total_chunks, 0, job.regenerate, 0, job.created_at, job.updated_at),
    db.prepare("UPDATE sessions SET status='processing',updated_at=? WHERE id=?").bind(job.created_at, sessionId)
  ]))
  return job
}

/** Do one bounded unit of work on the job. */
export async function stepJob(db: D1Database, ai: AIService, job: JobRow, sources: SourceContext[]): Promise<StepResult> {
  const t = Date.now()
  // claim: only one step at a time works on a job (two tabs, a double click, a client retry)
  const claim = await exec(db.prepare("UPDATE brief_jobs SET lease_until=? WHERE id=? AND status='running' AND lease_until<?").bind(t + LEASE_MS, job.id, t).run())
  if (!claim.meta.changes) {
    const current = (await getJob(db, job.id)) ?? job
    return { job: jobView(current, current.status === 'running') }
  }
  job = (await getJob(db, job.id)) ?? job // fresh state now that we hold the lease
  try {
    const result = job.done_chunks < job.total_chunks ? await readChunks(db, ai, job, sources) : await writeBrief(db, ai, job, sources)
    return result
  } catch (error) {
    await exec(db.batch([
      db.prepare('UPDATE brief_jobs SET lease_until=0,failures=failures+1,error_key=?,updated_at=? WHERE id=?').bind(storedErrorKey(error, 'err.ai_failed'), now(), job.id),
      db.prepare("UPDATE sessions SET status='failed',updated_at=? WHERE id=?").bind(now(), job.session_id)
    ])).catch(() => {})
    throw error
  }
}

async function readChunks(db: D1Database, ai: AIService, job: JobRow, sources: SourceContext[]): Promise<StepResult> {
  const chunks = JSON.parse(job.chunks) as ChunkRef[]
  const notes = JSON.parse(job.notes) as Array<string[] | null>
  const pending = notes.map((n, i) => (n === null ? i : -1)).filter((i) => i >= 0).slice(0, CHUNKS_PER_STEP)
  // allSettled: every started call finishes (and is saved) before the lease is released
  const settled = await Promise.allSettled(pending.map(async (i) => {
    const chunkNotes = await ai.chunkNotes(chunkText(sources, chunks[i]), `Part ${i + 1} of ${chunks.length}:`, job.note_tokens)
    await exec(db.prepare("UPDATE brief_jobs SET notes=json_set(notes,?,json(?)),done_chunks=done_chunks+1,updated_at=? WHERE id=? AND json_type(notes,?)='null'")
      .bind(`$[${i}]`, JSON.stringify(chunkNotes), now(), job.id, `$[${i}]`).run())
  }))
  const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (failed) throw failed.reason
  await exec(db.prepare('UPDATE brief_jobs SET lease_until=0,error_key=NULL WHERE id=?').bind(job.id).run())
  const updated = (await getJob(db, job.id)) ?? job
  return { job: jobView(updated) }
}

async function writeBrief(db: D1Database, ai: AIService, job: JobRow, sources: SourceContext[]): Promise<StepResult> {
  const lang = job.language as Lang
  let evidence: string | null = null
  let context: string
  if (job.mode === 'direct') context = ai.formatSources(sources)
  else {
    const notes = JSON.parse(job.notes) as Array<string[] | null>
    evidence = notes.map((n, i) => (n ?? []).map((note) => `[Part ${i + 1}] ${note}`).join('\n')).join('\n')
    context = AIService.evidenceBlock(evidence)
  }
  const previous = job.regenerate ? await getBriefWithLanguage(db, job.session_id).then((b) => b.brief).catch(() => null) : null
  // the note's learner profile (brief setup), read now so a resumed job writes in the latest chosen style
  const profile = await sessionProfile(db, job.session_id)
  const brief = await ai.briefFromContext(context, sources.length, lang, previous, profile)
  await saveBrief(db, job.session_id, brief, lang)
  const finished = now()
  await exec(db.batch([
    db.prepare("UPDATE brief_jobs SET status='completed',evidence=?,lease_until=0,error_key=NULL,updated_at=? WHERE id=?").bind(evidence, finished, job.id),
    db.prepare('DELETE FROM brief_jobs WHERE session_id=? AND id!=?').bind(job.session_id, job.id)
  ]))
  return { job: { ...jobView(job), status: 'completed', phase: 'done', done: job.total_chunks }, brief, briefLanguage: lang }
}
