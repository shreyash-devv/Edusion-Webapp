import { Hono, type Context } from 'hono'
import type { AppEnv, Bindings, AssetType } from '../types/models'
import { addChat, assertSessionOwner, createSession, deleteSession, deleteSource, failStaleOcr, getAsset, getOwnedSource, getBrief, getBriefWithLanguage, getChat, getSession, getSourceContent, insertSource, listSessions, publicSource, saveAsset, saveBrief, updateSource } from '../db/repository'
import { chatInput, idParam, ocrPagesInput, sessionInput, textSourceInput, youtubeSourceInput } from '../validation/schemas'
import { AppError, ValidationError, errKey, storedErrorKey } from '../lib/errors'
import { YouTubeTranscriptProvider } from '../providers/youtube-transcript'
import { DEFAULT_MAX_OCR_PAGES, extractUpload, validateUpload } from '../services/extraction'
import { ocrModelUsable, rememberNoOcrQuota } from '../services/ocr-quota'
import { mergePages } from '../services/pdf-text'
import { AIService } from '../services/ai'
import { createProvider } from '../ai'
import { completedEvidence, getJob, jobView, runningJob, startJob, stepJob } from '../services/brief-job'
import { sourceSignature } from '../services/chunking'
import { requireUser } from '../lib/auth'
import { hitRateLimit } from '../lib/security'
import type { Lang } from '../i18n'
import { sessionProfile } from '../lib/learner-store'
import type { LearnerProfile } from '../lib/learner-profile'

export const api = new Hono<AppEnv>()
api.use('/sessions', requireUser)
api.use('/sessions/*', requireUser)
api.use('/sources/*', requireUser)
const parse = <T>(schema: { safeParse(v:unknown): {success:true;data:T}|{success:false;error:{flatten():unknown;issues:Array<{message:string}>}} }, value: unknown): T => { const result=schema.safeParse(value); if(!result.success) throw new ValidationError(errKey(result.error.issues[0]?.message),result.error.flatten()); return result.data }
const ai = (env:Bindings) => new AIService(createProvider(env))
const limitAi = (c:Context<AppEnv>) => hitRateLimit(c.env.DB, 'ai', c.get('user').id, 30, 'err.rate_limited')
// Parses a session id and confirms it belongs to the logged-in user.
const owned = async (c:Context<AppEnv>, raw:unknown) => { const sessionId=parse(idParam,raw); await assertSessionOwner(c.env.DB,sessionId,c.get('user').id); return sessionId }

api.get('/sessions', async (c) => c.json({ sessions: await listSessions(c.env.DB,c.get('user').id,50,(c.req.query('keep')||'').slice(0,64)) }))
api.post('/sessions', async (c) => { const input=parse(sessionInput,await c.req.json().catch(()=>({}))); return c.json(await createSession(c.env.DB,c.get('user').id,input.title),201) })
api.get('/sessions/:id', async (c) => {
  const sessionId = await owned(c, c.req.param('id'))
  await failStaleOcr(c.env.DB, sessionId)
  const [session, job] = await Promise.all([getSession(c.env.DB, sessionId), runningJob(c.env.DB, sessionId)])
  // an unfinished brief job lets the page resume it after a reload
  return c.json({ ...session, briefJob: job ? jobView(job) : null })
})
api.patch('/sessions/:id', async (c) => {
  const sessionId = await owned(c, c.req.param('id'))
  const body = await c.req.json().catch(() => ({})) as { title?: string }
  if (typeof body.title === 'string' && body.title.trim()) {
    await c.env.DB.prepare('UPDATE sessions SET title=?, updated_at=? WHERE id=?').bind(body.title.trim().slice(0, 160), new Date().toISOString(), sessionId).run()
  }
  return c.json({ success: true })
})
api.delete('/sessions/:id', async (c) => {
  const sessionId = await owned(c, c.req.param('id'))
  await deleteSession(c.env.DB, sessionId)
  return c.body(null, 204)
})

api.post('/sources/text', async (c) => {
  const input=parse(textSourceInput,await c.req.json()); await owned(c,input.sessionId); const source=await insertSource(c.env.DB,{sessionId:input.sessionId,type:'text',name:input.name||'Pasted text'})
  const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:input.text,metadata:{words:input.text.split(/\s+/).length,characters:input.text.length,extraction:'plain-text'}})
  return c.json({source:publicSource(completed)},201)
})

api.post('/sources/youtube', async (c) => {
  const input=parse(youtubeSourceInput,await c.req.json()); await owned(c,input.sessionId); await limitAi(c); const source=await insertSource(c.env.DB,{sessionId:input.sessionId,type:'youtube',name:'YouTube video',originalReference:input.url}); await updateSource(c.env.DB,source.id,{status:'processing'})
  try { const result=await new YouTubeTranscriptProvider(c.env.YOUTUBE_TRANSCRIPT_API_KEY).extract(input.url); const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:result.content,metadata:result.metadata}); await c.env.DB.prepare('UPDATE sources SET name=? WHERE id=?').bind(result.name,source.id).run(); return c.json({source:{...publicSource(completed),name:result.name}},201) }
  catch(error){ await updateSource(c.env.DB,source.id,{status:'failed',error:storedErrorKey(error,'err.transcript_failed')}); throw error }
})

const maxOcrPages = (env: Bindings) => Math.max(1, Math.min(200, Number(env.PDF_OCR_MAX_PAGES) || DEFAULT_MAX_OCR_PAGES))

/* Upload: the original goes to R2, then text is extracted. A PDF with scanned pages that the server
   can't OCR (no OCR quota) answers 202 with `ocr: { pages, pageCount, langs }`; the browser then reads
   those pages (tesseract.js) and sends the text to POST /sources/:id/ocr to finish the source. */
api.post('/sources/upload', async (c) => {
  const length=Number(c.req.header('content-length')||0); const max=Number(c.env.MAX_UPLOAD_BYTES||10*1024*1024); if(length>max+1024*64) throw new ValidationError('err.file_too_big',undefined,{mb:Math.floor(max/1024/1024)})
  const form=await c.req.formData(); const sessionId=await owned(c,String(form.get('sessionId')||'')); const file=form.get('file'); if(!(file instanceof File)) throw new ValidationError('err.select_file')
  const type=validateUpload(file,max); const bytes=new Uint8Array(await file.arrayBuffer()); if(bytes.byteLength>max) throw new ValidationError('err.file_too_big',undefined,{mb:Math.floor(max/1024/1024)}); await limitAi(c); const objectKey=`sessions/${sessionId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`
  const source=await insertSource(c.env.DB,{sessionId,type,name:file.name,objectKey}); await updateSource(c.env.DB,source.id,{status:'processing'}); await c.env.UPLOADS.put(objectKey,bytes,{httpMetadata:{contentType:file.type},customMetadata:{sessionId,sourceId:source.id}})
  try {
    const started=Date.now()
    const result=await extractUpload(file,bytes,type,createProvider(c.env),{ useOcrModel: await ocrModelUsable(c.env), maxOcrPages: maxOcrPages(c.env), uiLang: c.get('lang') })
    if(result.ocrNoQuota) await rememberNoOcrQuota(c.env)
    const metadata={...result.metadata,size:file.size,mime:file.type,serverMs:Date.now()-started}
    if(result.pendingOcr){
      const pending=await updateSource(c.env.DB,source.id,{status:'processing',content:result.content,metadata})
      return c.json({source:publicSource(pending),ocr:result.pendingOcr},202)
    }
    const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:result.content,metadata}); return c.json({source:publicSource(completed)},201)
  }
  catch(error){ await updateSource(c.env.DB,source.id,{status:'failed',error:storedErrorKey(error,'err.extraction_failed')}); throw error }
})

/** A PDF source of this user that is waiting for browser OCR, with its pending page numbers. */
const pendingOcrSource = async (c: Context<AppEnv>) => {
  const source = await getOwnedSource(c.env.DB, parse(idParam, c.req.param('id')), c.get('user').id)
  if (!source) throw new AppError('NOT_FOUND', 'err.source_not_found', 404)
  const metadata = JSON.parse(source.metadata || '{}') as Record<string, unknown>
  const pending = Array.isArray(metadata.ocrPending) ? (metadata.ocrPending as number[]) : []
  if (source.extraction_status !== 'processing' || !pending.length) throw new AppError('CONFLICT', 'err.ocr_not_pending', 409)
  return { source, metadata, pending }
}

// the browser's OCR text for the scanned pages; completes (or fails) the source
api.post('/sources/:id/ocr', async (c) => {
  const { source, metadata, pending } = await pendingOcrSource(c)
  const input = parse(ocrPagesInput, await c.req.json().catch(() => ({})))
  const wanted = new Set(pending)
  // tesseract writes some Devanagari half-forms as virama + ZWJ; the plain virama form is what people type and search
  const pages = input.pages.filter((p) => wanted.has(p.page)).map((p) => ({ page: p.page, text: p.text.normalize('NFC').replace(/्‍/g, '्').replace(/\n{3,}/g, '\n\n').trim() }))
  const content = mergePages(source.extracted_content || '', pages)
  const { ocrPending: _done, ...rest } = metadata
  const read = pages.filter((p) => p.text).map((p) => p.page)
  const unreadable = pending.filter((p) => !read.includes(p))
  if (!content) {
    const key = input.failed ? 'err.pdf_ocr_failed' : 'err.no_text'
    await updateSource(c.env.DB, source.id, { status: 'failed', metadata: { ...rest, unreadablePages: unreadable }, error: key })
    throw new AppError('EXTRACTION_FAILED', key, 422)
  }
  const engine = input.engine === 'vision' ? 'vision' : input.engine === 'mixed' ? 'ocr-mixed' : 'browser-ocr'
  const completed = await updateSource(c.env.DB, source.id, { status: 'completed', content, metadata: {
    ...rest, extraction: read.length ? `pdf-text+${engine}` : 'pdf-text', ocrPages: read.length, unreadablePages: unreadable, characters: content.length
  } })
  return c.json({ source: publicSource(completed) })
})

// fallback reader for one scanned page (a JPEG/PNG the browser rendered) when browser OCR can't read it
api.post('/sources/:id/ocr/page', async (c) => {
  const { pending } = await pendingOcrSource(c)
  const form = await c.req.formData()
  const page = Number(form.get('page')); const image = form.get('image')
  if (!pending.includes(page) || !(image instanceof File)) throw new ValidationError('err.invalid_request')
  if (image.size > 4 * 1024 * 1024) throw new ValidationError('err.file_too_big', undefined, { mb: 4 })
  const bytes = new Uint8Array(await image.arrayBuffer())
  const mime = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : ''
  if (!mime) throw new ValidationError('err.image_bad')
  await limitAi(c)
  const result = await createProvider(c.env).ocr(bytes, mime, { useOcrModel: await ocrModelUsable(c.env) })
  if (result.metadata.ocrNoQuota) await rememberNoOcrQuota(c.env)
  return c.json({ page, text: result.content })
})

api.delete('/sources/:id',async(c)=>{const source=await deleteSource(c.env.DB,parse(idParam,c.req.param('id')),c.get('user').id); if(source.object_key) await c.env.UPLOADS.delete(source.object_key); return c.body(null,204)})

/* Brief generation is a resumable job (services/brief-job.ts). Each call does one bounded step and
   returns { job } (more to do: call /process/continue) or { job, brief, briefLanguage } (done).
   Both endpoints resume an unfinished job for the same sources and language, else start a new one. */
const briefStep = async (c: Context<AppEnv>) => {
  const sessionId = await owned(c, c.req.param('id'))
  await limitAi(c)
  const sources = await getSourceContent(c.env.DB, sessionId)
  const lang = c.get('lang')
  const service = ai(c.env)
  let job = await runningJob(c.env.DB, sessionId)
  if (!job || job.source_signature !== sourceSignature(sources) || job.language !== lang) {
    const hasBrief = !!(await c.env.DB.prepare('SELECT 1 AS x FROM briefs WHERE session_id=?').bind(sessionId).first())
    job = await startJob(c.env.DB, sessionId, lang, sources, hasBrief, service.directTokens)
  }
  return c.json(await stepJob(c.env.DB, service, job, sources))
}
api.post('/sessions/:id/process', briefStep)
api.post('/sessions/:id/process/continue', briefStep)
api.post('/sessions/:id/generate', briefStep)
api.get('/sessions/:id/process', async (c) => {
  const sessionId = await owned(c, c.req.param('id'))
  const job = await runningJob(c.env.DB, sessionId)
  return c.json({ job: job ? jobView(job) : null })
})

// generated assets are written in the brief's language, so a session's materials always match each other
// `previous` (regenerate only) is the version the student already has; the new one must differ from it
// `profile` is the note's learner profile from the brief setup (the mind map ignores it)
const generators: Record<AssetType,(service:AIService,context:string,brief:Awaited<ReturnType<typeof getBrief>>,lang:Lang,previous?:unknown,profile?:LearnerProfile|null)=>Promise<unknown>>={
  flashcards:(s,x,b,l,p,f)=>s.flashcards(x,b,l,p,f), quiz:(s,x,b,l,p,f)=>s.quiz(x,b,l,p,f), report:(s,x,b,l,p,f)=>s.report(x,b,l,p,f), mindmap:(s,x,b,l,p)=>s.mindmap(x,b,l,p)
}
for(const type of Object.keys(generators) as AssetType[]){api.post(`/sessions/:id/${type}` as '/sessions/:id/flashcards',async(c)=>{
  const sessionId=await owned(c,c.req.param('id')); const force=c.req.query('regenerate')==='true'
  const cached=await getAsset(c.env.DB,sessionId,type)
  if(!force&&cached)return c.json({[type]:cached,cached:true})
  await limitAi(c)
  const [sources,{brief,language},profile]=await Promise.all([getSourceContent(c.env.DB,sessionId),getBriefWithLanguage(c.env.DB,sessionId),sessionProfile(c.env.DB,sessionId)])
  const service=ai(c.env)
  // long sources: reuse the notes the brief job already made instead of re-reading everything per asset
  const context=service.assetContext(sources,await completedEvidence(c.env.DB,sessionId,sourceSignature(sources)))
  const asset=await generators[type](service,context,brief,language,force?cached:undefined,profile)
  await saveAsset(c.env.DB,sessionId,type,asset)
  return c.json({[type]:asset,cached:false,regenerated:force})
})}

api.get('/sessions/:id/chat',async(c)=>{const sessionId=await owned(c,c.req.param('id'));await getBrief(c.env.DB,sessionId);return c.json({messages:await getChat(c.env.DB,sessionId,100)})})
api.post('/sessions/:id/chat',async(c)=>{const sessionId=await owned(c,c.req.param('id'));const {message}=parse(chatInput,await c.req.json());await limitAi(c);const [sources,brief,history,profile]=await Promise.all([getSourceContent(c.env.DB,sessionId),getBrief(c.env.DB,sessionId),getChat(c.env.DB,sessionId,20),sessionProfile(c.env.DB,sessionId)]);const user=await addChat(c.env.DB,sessionId,'user',message);const result=await ai(c.env).chat(sources,brief,history,message,c.get('lang'),profile);const assistant=await addChat(c.env.DB,sessionId,'assistant',JSON.stringify(result));return c.json({user,assistant:{...assistant,content:result.answer,citations:result.citations}})})
