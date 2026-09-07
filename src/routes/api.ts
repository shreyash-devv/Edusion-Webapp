import { Hono } from 'hono'
import type { Bindings, AssetType } from '../types/models'
import { addChat, createSession, deleteSession, deleteSource, getAsset, getBrief, getChat, getSession, getSourceContent, insertSource, listSessions, publicSource, saveAsset, saveBrief, updateSource } from '../db/repository'
import { chatInput, idParam, sessionInput, textSourceInput, youtubeSourceInput } from '../validation/schemas'
import { ValidationError } from '../lib/errors'
import { MistralOcrProvider } from '../providers/mistral-ocr'
import { YouTubeTranscriptProvider } from '../providers/youtube-transcript'
import { extractUpload, validateUpload } from '../services/extraction'
import { MistralAIService } from '../services/ai'

export const api = new Hono<{ Bindings: Bindings }>()
const parse = <T>(schema: { safeParse(v:unknown): {success:true;data:T}|{success:false;error:{flatten():unknown}} }, value: unknown): T => { const result=schema.safeParse(value); if(!result.success) throw new ValidationError('The request is invalid.',result.error.flatten()); return result.data }
const ai = (env:Bindings) => new MistralAIService(env.MISTRAL_API_KEY,env.MISTRAL_MODEL)

api.get('/sessions', async (c) => c.json({ sessions: await listSessions(c.env.DB) }))
api.post('/sessions', async (c) => { const input=parse(sessionInput,await c.req.json().catch(()=>({}))); return c.json(await createSession(c.env.DB,input.title),201) })
api.get('/sessions/:id', async (c) => c.json(await getSession(c.env.DB,parse(idParam,c.req.param('id')))))
api.patch('/sessions/:id', async (c) => {
  const sessionId = parse(idParam, c.req.param('id'))
  const body = await c.req.json().catch(() => ({})) as { title?: string }
  if (typeof body.title === 'string' && body.title.trim()) {
    await c.env.DB.prepare('UPDATE sessions SET title=?, updated_at=? WHERE id=?').bind(body.title.trim().slice(0, 160), new Date().toISOString(), sessionId).run()
  }
  return c.json({ success: true })
})
api.delete('/sessions/:id', async (c) => {
  const sessionId = parse(idParam, c.req.param('id'))
  await deleteSession(c.env.DB, sessionId)
  return c.body(null, 204)
})

api.post('/sources/text', async (c) => {
  const input=parse(textSourceInput,await c.req.json()); const source=await insertSource(c.env.DB,{sessionId:input.sessionId,type:'text',name:input.name||'Pasted text'})
  const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:input.text,metadata:{words:input.text.split(/\s+/).length,characters:input.text.length,extraction:'plain-text'}})
  return c.json({source:publicSource(completed)},201)
})

api.post('/sources/youtube', async (c) => {
  const input=parse(youtubeSourceInput,await c.req.json()); const source=await insertSource(c.env.DB,{sessionId:input.sessionId,type:'youtube',name:'YouTube video',originalReference:input.url}); await updateSource(c.env.DB,source.id,{status:'processing'})
  try { const result=await new YouTubeTranscriptProvider(c.env.YOUTUBE_TRANSCRIPT_API_KEY).extract(input.url); const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:result.content,metadata:result.metadata}); await c.env.DB.prepare('UPDATE sources SET name=? WHERE id=?').bind(result.name,source.id).run(); return c.json({source:{...publicSource(completed),name:result.name}},201) }
  catch(error){ await updateSource(c.env.DB,source.id,{status:'failed',error:error instanceof Error?error.message:'Transcript extraction failed.'}); throw error }
})

api.post('/sources/upload', async (c) => {
  const length=Number(c.req.header('content-length')||0); const max=Number(c.env.MAX_UPLOAD_BYTES||10*1024*1024); if(length>max+1024*64) throw new ValidationError(`Files must be ${Math.floor(max/1024/1024)} MB or smaller.`)
  const form=await c.req.formData(); const sessionId=parse(idParam,String(form.get('sessionId')||'')); const file=form.get('file'); if(!(file instanceof File)) throw new ValidationError('Select a file to upload.')
  const type=validateUpload(file,max); const bytes=new Uint8Array(await file.arrayBuffer()); const objectKey=`sessions/${sessionId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`
  const source=await insertSource(c.env.DB,{sessionId,type,name:file.name,objectKey}); await updateSource(c.env.DB,source.id,{status:'processing'}); await c.env.UPLOADS.put(objectKey,bytes,{httpMetadata:{contentType:file.type},customMetadata:{sessionId,sourceId:source.id}})
  try { const result=await extractUpload(file,bytes,type,new MistralOcrProvider(c.env.MISTRAL_API_KEY,c.env.MISTRAL_OCR_MODEL)); const completed=await updateSource(c.env.DB,source.id,{status:'completed',content:result.content,metadata:{...result.metadata,size:file.size,mime:file.type}}); return c.json({source:publicSource(completed)},201) }
  catch(error){ await updateSource(c.env.DB,source.id,{status:'failed',error:error instanceof Error?error.message:'Extraction failed.'}); throw error }
})

api.delete('/sources/:id',async(c)=>{const source=await deleteSource(c.env.DB,parse(idParam,c.req.param('id'))); if(source.object_key) await c.env.UPLOADS.delete(source.object_key); return c.body(null,204)})

api.post('/sessions/:id/process',async(c)=>{ const sessionId=parse(idParam,c.req.param('id')); const sources=await getSourceContent(c.env.DB,sessionId); await c.env.DB.prepare("UPDATE sessions SET status='processing',updated_at=? WHERE id=?").bind(new Date().toISOString(),sessionId).run(); try{const brief=await ai(c.env).brief(sources); await saveBrief(c.env.DB,sessionId,brief); return c.json({brief})}catch(error){await c.env.DB.prepare("UPDATE sessions SET status='failed',updated_at=? WHERE id=?").bind(new Date().toISOString(),sessionId).run();throw error}})
api.post('/sessions/:id/generate',async(c)=>{ const sessionId=parse(idParam,c.req.param('id')); const sources=await getSourceContent(c.env.DB,sessionId); const brief=await ai(c.env).brief(sources); await saveBrief(c.env.DB,sessionId,brief); return c.json({brief}) })

const generators: Record<AssetType,(service:MistralAIService,sources:Awaited<ReturnType<typeof getSourceContent>>,brief:Awaited<ReturnType<typeof getBrief>>)=>Promise<unknown>>={
  flashcards:(s,x,b)=>s.flashcards(x,b), quiz:(s,x,b)=>s.quiz(x,b), report:(s,x,b)=>s.report(x,b), mindmap:(s,x,b)=>s.mindmap(x,b)
}
for(const type of Object.keys(generators) as AssetType[]){api.post(`/sessions/:id/${type}` as '/sessions/:id/flashcards',async(c)=>{const sessionId=parse(idParam,c.req.param('id')); const force=c.req.query('regenerate')==='true'; if(!force){const cached=await getAsset(c.env.DB,sessionId,type);if(cached)return c.json({[type]:cached,cached:true})} const [sources,brief]=await Promise.all([getSourceContent(c.env.DB,sessionId),getBrief(c.env.DB,sessionId)]);const asset=await generators[type](ai(c.env),sources,brief);await saveAsset(c.env.DB,sessionId,type,asset);return c.json({[type]:asset,cached:false})})}

api.get('/sessions/:id/chat',async(c)=>{const sessionId=parse(idParam,c.req.param('id'));await getBrief(c.env.DB,sessionId);return c.json({messages:await getChat(c.env.DB,sessionId,100)})})
api.post('/sessions/:id/chat',async(c)=>{const sessionId=parse(idParam,c.req.param('id'));const {message}=parse(chatInput,await c.req.json());const [sources,brief,history]=await Promise.all([getSourceContent(c.env.DB,sessionId),getBrief(c.env.DB,sessionId),getChat(c.env.DB,sessionId,20)]);const user=await addChat(c.env.DB,sessionId,'user',message);const result=await ai(c.env).chat(sources,brief,history,message);const assistant=await addChat(c.env.DB,sessionId,'assistant',JSON.stringify(result));return c.json({user,assistant:{...assistant,content:result.answer,citations:result.citations}})})
