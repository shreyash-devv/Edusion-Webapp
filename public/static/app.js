/* Edusion workspace — persistent API client */
(function(){
'use strict'
const $=(s,r)=> (r||document).querySelector(s), $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const state={
  session:null,
  sessions:[],
  pinned:new Set(JSON.parse(localStorage.getItem('edusion.pinned')||'[]')),
  phase:'zero',
  tab:'brief',
  loading:new Set(),
  fc:0,
  seen:new Set(),
  quiz:0,
  score:0,
  locked:false,
  mapScale:1
};
const ICON={
  pdf:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.4"/><path d="M21 16l-4.6-4.6L7 20"/>',
  youtube:'<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M11 9.4l4 2.6-4 2.6z" fill="currentColor" stroke="none"/>',
  text:'<path d="M4 6h16M4 11h16M4 16h11M4 21h7"/>',
  docx:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'
};
const svg=(kind)=>`<svg class="ws-src__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[kind]||ICON.text}</svg>`;
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function toast(message,kind='ok'){
  const host=$('#toasts'),el=document.createElement('div');
  el.className=`toast toast--${kind}`;
  el.innerHTML=`<span>${esc(message)}</span>`;
  host.append(el);
  setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),300)},4200);
}

async function api(path,options={}){
  const response=await fetch('/api'+path,{
    ...options,
    headers:{
      Accept:'application/json',
      ...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),
      ...(options.headers||{})
    }
  });
  const data=response.status===204?null:await response.json().catch(()=>null);
  if(!response.ok){
    const error=new Error(data?.error?.message||'The request failed.');
    error.status=response.status;
    error.retryable=data?.error?.retryable;
    throw error;
  }
  return data;
}

const sourceStatus={pending:'Queued',processing:'Processing',completed:'Ready',failed:'Failed'};

function renderRail(){
  const sources=state.session?.sources||[];
  $('#ws-sources').innerHTML=sources.map(s=>{
    const meta=s.metadata||{},
          detail=meta.duration||meta.pages&&`${meta.pages} pages`||meta.words&&`${Number(meta.words).toLocaleString()} words`||meta.size&&`${Math.max(1,Math.round(meta.size/1024))} KB`||'';
    return `<article class="ws-src ${s.status==='failed'?'ws-src--error':''}" data-id="${esc(s.id)}">${svg(s.type)}<div class="ws-src__meta"><p class="ws-src__name" title="${esc(s.name)}">${esc(s.name)}</p><p class="ws-src__status"><i class="dot ${s.status==='completed'?'dot--ready':s.status==='processing'?'dot--work':s.status==='failed'?'dot--error':''}"></i>${esc(s.error||sourceStatus[s.status]||s.status)}${!s.error&&detail?' · '+esc(detail):''}</p>${s.status==='processing'?'<div class="ws-src__bar ws-src__bar--indet"><i></i></div>':''}</div><button class="ws-src__x" type="button" data-remove="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">×</button></article>`;
  }).join('');

  const ready=sources.filter(s=>s.status==='completed').length,busy=sources.some(s=>s.status==='pending'||s.status==='processing');
  $('#ws-count').textContent=sources.length;
  $('#ws-rail-empty').style.display=sources.length?'none':'';
  $('#ws-title').textContent=state.session?.title||'Untitled session';
  $('#ws-sub').textContent=sources.length?`${sources.length} source${sources.length===1?'':'s'}${state.session?.brief?' · brief ready':''}`:'No sources yet';
  const btn=$('#ws-gen');
  btn.disabled=!ready||busy||state.phase==='working';
  $('#ws-gen-label').textContent=state.phase==='working'?'Compressing…':state.session?.brief?'Regenerate brief':'Create Knowledge Brief';
  $('#ws-gen-note').textContent=!sources.length?'Add at least one source.':busy?'Waiting for extraction to finish.':!ready?'No readable sources yet.':`${ready} source${ready===1?'':'s'} ready.`;
}

function setPhase(phase){
  state.phase=phase;
  $$('[data-panel-state]').forEach(p=>p.removeAttribute('data-on'));
  const tabs=$$('.ws-tab');
  if(phase==='zero'){
    $('#ws-zero').setAttribute('data-on','');
    tabs.forEach(t=>t.disabled=true);
  }else if(phase==='working'){
    $('#ws-working').setAttribute('data-on','');
    tabs.forEach(t=>t.disabled=true);
  }else{
    tabs.forEach(t=>t.disabled=false);
    showTab(state.tab,false);
  }
  renderRail();
}

function sectionId(s,i){
  return String(s.id||s.title||`section-${i}`).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

function renderBrief(){
  const b=state.session?.brief;
  if(!b)return;
  const sections=b.sections||[];
  $('#brief-host').innerHTML=`<div class="doc-layout"><article class="brief-doc" style="box-shadow:var(--lift-3)"><header class="brief-doc__meta"><strong>Edusion</strong><span class="mono" style="color:var(--ink-4)">Brief · ${state.session.sources.filter(s=>s.status==='completed').length} sources</span></header><h3 class="subject">${esc(b.subject)}</h3><p class="sub">${esc(b.summary)}</p><div class="brief-body">${sections.map((s,i)=>`<section id="${sectionId(s,i)}"><h4>${esc(s.title)}</h4><ul>${(s.items||[]).map(item=>`<li><span>${item.lead?`<strong>${esc(item.lead)}</strong> `:''}${esc(item.body)}</span></li>`).join('')}</ul></section>`).join('')}</div></article><nav class="doc-toc" aria-label="Brief contents"><h4>Contents</h4>${sections.map((s,i)=>`<a href="#${sectionId(s,i)}">${esc(s.title)}</a>`).join('')}</nav></div>`;
}

async function refresh(){
  state.session=await api('/sessions/'+state.session.id);
  renderRail();
  if(state.session.brief){
    renderBrief();
    setPhase('ready');
  }else{
    setPhase(state.session.sources.length?'zero':'zero');
  }
  updateSessionInList(state.session);
}

/* History sidebar management */
async function loadSessionHistory(){
  try{
    const data=await api('/sessions');
    state.sessions=data?.sessions||[];
    renderSessionHistory();
  }catch(e){
    console.error('Failed to load session history',e);
  }
}

function updateSessionInList(session){
  if(!session)return;
  const existing=state.sessions.find(s=>s.id===session.id);
  if(existing){
    existing.title=session.title;
    existing.updated_at=session.updated_at;
  }else{
    state.sessions.unshift({id:session.id,title:session.title,updated_at:session.updated_at});
  }
  renderSessionHistory();
}

function renderSessionHistory(){
  const pinnedHost=$('#ws-history-pinned');
  const recentsHost=$('#ws-history-recents');
  const pinnedSec=$('#ws-pinned-section');
  if(!pinnedHost||!recentsHost)return;

  const currentId=state.session?.id;
  const pinnedList=[];
  const recentsList=[];

  let all=[...state.sessions];
  if(state.session&&!all.some(s=>s.id===state.session.id)){
    all.unshift({id:state.session.id,title:state.session.title||'Untitled session',updated_at:state.session.updated_at});
  }

  all.forEach(s=>{
    if(state.pinned.has(s.id)) pinnedList.push(s);
    else recentsList.push(s);
  });

  if(pinnedList.length===0){
    pinnedSec.style.display='none';
  }else{
    pinnedSec.style.display='';
    pinnedHost.innerHTML=pinnedList.map(s=>renderHistoryItem(s,true,s.id===currentId)).join('');
  }

  if(recentsList.length===0){
    recentsHost.innerHTML='<div class="ws-history__empty">No previous chats</div>';
  }else{
    recentsHost.innerHTML=recentsList.map(s=>renderHistoryItem(s,false,s.id===currentId)).join('');
  }
}

function renderHistoryItem(s,isPinned,isActive){
  const pinSvg=isPinned
    ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M12 17v5"/><path d="M9 9l-1.5 1.5M16.5 16.5L18 18"/></svg>'
    : '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.89A2 2 0 0 1 15 10.77V6a3 3 0 0 0-6 0v4.77a2 2 0 0 1-1.11 1.79l-1.78.89A2 2 0 0 0 5 15.24z"/></svg>';
  const trashSvg='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  const folderIcon=isPinned?'<span class="ws-history-item__icon" aria-hidden="true">📁</span>':'';

  return `<div class="ws-history-item ${isActive?'is-active':''}" data-session-id="${esc(s.id)}" role="button" tabindex="0">
    ${folderIcon}
    <span class="ws-history-item__title" title="${esc(s.title||'Untitled session')}">${esc(s.title||'Untitled session')}</span>
    <div class="ws-history-item__actions">
      <button type="button" class="ws-history-item__btn" data-action="${isPinned?'unpin':'pin'}" title="${isPinned?'Unpin':'Pin to top'}" aria-label="${isPinned?'Unpin':'Pin'}">${pinSvg}</button>
      <button type="button" class="ws-history-item__btn ws-history-item__btn--delete" data-action="delete" title="Delete chat" aria-label="Delete chat">${trashSvg}</button>
    </div>
  </div>`;
}

async function switchSession(id){
  if(state.session?.id===id){
    closeMobileSidebar();
    return;
  }
  $('#ws-sub').textContent='Loading session…';
  try{
    const session=await api('/sessions/'+id);
    state.session=session;
    localStorage.setItem('edusion.session',id);
    state.fc=0;
    state.seen.clear();
    state.quiz=0;
    state.score=0;
    state.locked=false;
    state.mapScale=1;
    state.loading.clear();

    renderRail();
    if(state.session.brief){
      renderBrief();
      setPhase('ready');
      showTab(state.tab||'brief',false);
    }else{
      $('#brief-host').innerHTML='';
      $('#flash-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate flashcards.</p></div>';
      $('#quiz-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a quiz.</p></div>';
      $('#report-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a report.</p></div>';
      $('#map-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a mind map.</p></div>';
      setPhase(state.session.sources?.length?'zero':'zero');
    }
    renderChat();
    renderSessionHistory();
    closeMobileSidebar();
    toast(`Loaded "${state.session.title}"`);
  }catch(e){
    toast(e.message,'err');
    $('#ws-sub').textContent='Error loading session';
  }
}

function togglePin(id){
  if(state.pinned.has(id)){
    state.pinned.delete(id);
    toast('Unpinned');
  }else{
    state.pinned.add(id);
    toast('Pinned to top');
  }
  localStorage.setItem('edusion.pinned',JSON.stringify(Array.from(state.pinned)));
  renderSessionHistory();
}

async function deleteSessionItem(id){
  const item=state.sessions.find(s=>s.id===id)||(state.session?.id===id?state.session:null);
  const name=item?.title||'this session';
  if(!confirm(`Delete "${name}" and all its sources?`))return;

  try{
    await api('/sessions/'+id,{method:'DELETE'});
    state.pinned.delete(id);
    localStorage.setItem('edusion.pinned',JSON.stringify(Array.from(state.pinned)));
    state.sessions=state.sessions.filter(s=>s.id!==id);

    if(state.session?.id===id){
      const next=state.sessions[0];
      if(next){
        await switchSession(next.id);
      }else{
        await createNewNote();
      }
    }else{
      renderSessionHistory();
    }
    toast('Chat deleted');
  }catch(e){
    toast(e.message,'err');
  }
}

function toggleSidebar(){
  const body=$('#ws-body');
  if(!body)return;
  if(window.innerWidth<=900){
    body.classList.toggle('sidebar-open');
  }else{
    body.classList.toggle('sidebar-collapsed');
    localStorage.setItem('edusion.sidebarCollapsed',String(body.classList.contains('sidebar-collapsed')));
  }
}

function closeMobileSidebar(){
  const body=$('#ws-body');
  if(body&&window.innerWidth<=900){
    body.classList.remove('sidebar-open');
  }
}

async function ensureSession(){
  const saved=localStorage.getItem('edusion.session');
  if(saved){
    try{
      state.session=await api('/sessions/'+saved);
      return;
    }catch{
      localStorage.removeItem('edusion.session');
    }
  }
  state.session={...(await api('/sessions',{method:'POST',body:'{}'})),sources:[],assets:{},chat:[],brief:null};
  localStorage.setItem('edusion.session',state.session.id);
}

async function createNewNote(){
  const buttons=[$('#ws-new-note'),$('#ws-history-new-btn')].filter(Boolean);
  buttons.forEach(b=>b.disabled=true);
  try{
    const session=await api('/sessions',{method:'POST',body:'{}'});
    state.session={...session,sources:[],assets:{},chat:[],brief:null};
    state.tab='brief';
    state.fc=0;
    state.seen.clear();
    state.quiz=0;
    state.score=0;
    state.locked=false;
    state.mapScale=1;
    localStorage.setItem('edusion.session',session.id);
    $('#brief-host').innerHTML='';
    $('#flash-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate flashcards.</p></div>';
    $('#quiz-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a quiz.</p></div>';
    $('#report-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a report.</p></div>';
    $('#map-host').innerHTML='<div class="ws-zero"><p>Open this tab to generate a mind map.</p></div>';
    $('#ch-log').innerHTML='';
    setPhase('zero');
    toast('New note ready — add your sources.');
    state.sessions.unshift({id:session.id,title:session.title,updated_at:session.updated_at});
    renderSessionHistory();
    closeMobileSidebar();
  }catch(e){
    toast(e.message,'err');
  }finally{
    buttons.forEach(b=>b.disabled=false);
  }
}

async function addUpload(file){
  const temp={id:'temp-'+crypto.randomUUID(),type:kind(file.name),name:file.name,status:'processing',metadata:{size:file.size}};
  state.session.sources.push(temp);
  renderRail();
  const form=new FormData();
  form.append('sessionId',state.session.id);
  form.append('file',file);
  try{
    await api('/sources/upload',{method:'POST',body:form});
    toast(`${file.name} extracted`);
  }catch(e){
    toast(e.message,'err');
  }finally{
    await refresh();
  }
}

const kind=name=>/\.pdf$/i.test(name)?'pdf':/\.(png|jpe?g|webp)$/i.test(name)?'image':/\.docx$/i.test(name)?'docx':'text';

async function addText(){
  const input=$('#ws-paste'),text=input.value.trim();
  if(text.length<40){
    toast('Paste at least a paragraph (40 characters).','warn');
    input.focus();
    return;
  }
  setBusy('#ws-paste-add',true);
  try{
    await api('/sources/text',{method:'POST',body:JSON.stringify({sessionId:state.session.id,text})});
    input.value='';
    toast('Pasted text added');
    await refresh();
  }catch(e){
    toast(e.message,'err');
  }finally{
    setBusy('#ws-paste-add',false);
  }
}

async function addYoutube(){
  const input=$('#ws-yt'),err=$('#ws-yt-err'),url=input.value.trim();
  err.textContent='';
  setBusy('#ws-yt-add',true);
  const temp={id:'temp-'+crypto.randomUUID(),type:'youtube',name:'YouTube video',status:'processing',metadata:{}};
  state.session.sources.push(temp);
  renderRail();
  try{
    await api('/sources/youtube',{method:'POST',body:JSON.stringify({sessionId:state.session.id,url})});
    input.value='';
    toast('Transcript extracted');
  }catch(e){
    err.textContent=e.message;
    toast(e.message,'err');
  }finally{
    setBusy('#ws-yt-add',false);
    await refresh();
  }
}

function setBusy(selector,on){
  const el=$(selector);
  if(el)el.disabled=on;
}

async function generateBrief(){
  setPhase('working');
  $('#ws-working-title').textContent='Creating knowledge brief';
  $('#ws-log').textContent='Grounding the brief in every extracted source…';
  try{
    const data=await api(`/sessions/${state.session.id}/process`,{method:'POST',body:'{}'});
    state.session.brief=data.brief;
    state.session.title=data.brief.subject;
    state.session.assets={};
    renderBrief();
    setPhase('ready');
    showTab('brief',false);
    updateSessionInList(state.session);
    toast('Knowledge brief ready');
  }catch(e){
    setPhase(state.session.brief?'ready':'zero');
    toast(e.message,'err');
  }
}

async function ensureAsset(type,force=false){
  if(!force&&state.session.assets?.[type])return state.session.assets[type];
  if(state.loading.has(type))return null;
  state.loading.add(type);
  const hosts={flashcards:'#flash-host',quiz:'#quiz-host',report:'#report-host',mindmap:'#map-host'};
  if(hosts[type])$(hosts[type]).innerHTML='<div class="ws-working"><p>'+(force?'Regenerating':'Generating')+' from full source context + brief…</p><div class="track"></div></div>';
  try{
    const data=await api(`/sessions/${state.session.id}/${type}${force?'?regenerate=true':''}`,{method:'POST',body:'{}'});
    state.session.assets=state.session.assets||{};
    state.session.assets[type]=data[type];
    return data[type];
  }catch(e){
    toast(e.message,'err');
    if(hosts[type])$(hosts[type]).innerHTML=`<div class="ws-zero"><p>${esc(e.message)}</p><button class="ghost-btn" data-retry="${type}">Retry</button></div>`;
    return null;
  }finally{
    state.loading.delete(type);
  }
}

async function regenerateAsset(type){
  const asset=await ensureAsset(type,true);
  if(!asset)return;
  if(type==='flashcards'){
    state.fc=0;
    state.seen.clear();
    renderFlash(asset);
  }else if(type==='quiz'){
    state.quiz=0;
    state.score=0;
    renderQuiz(asset);
  }else if(type==='report')renderReport(asset);
  else if(type==='mindmap'){
    state.mapScale=1;
    renderMap(asset);
  }
  toast(`${type==='mindmap'?'Mind map':type[0].toUpperCase()+type.slice(1)} regenerated`);
}

async function showTab(id,load=true){
  state.tab=id;
  $$('[data-panel-state="ready"]').forEach(p=>p.removeAttribute('data-on'));
  $(`#panel-${id}`)?.setAttribute('data-on','');
  $$('.ws-tab').forEach(t=>t.setAttribute('aria-selected',String(t.dataset.tab===id)));
  if(!load)return;
  if(id==='flash'){const cards=await ensureAsset('flashcards');if(cards)renderFlash(cards)}
  if(id==='quiz'){const quiz=await ensureAsset('quiz');if(quiz)renderQuiz(quiz)}
  if(id==='report'){const report=await ensureAsset('report');if(report)renderReport(report)}
  if(id==='map'){const map=await ensureAsset('mindmap');if(map)renderMap(map)}
  if(id==='chat')renderChat();
}

function renderFlash(cards){
  state.fc=Math.min(state.fc,cards.length-1);
  const c=cards[state.fc];
  $('#flash-host').innerHTML=`<div class="asset-head"><div class="fc-meta"><span>Card ${state.fc+1} / ${cards.length}</span><span>${state.seen.size} reviewed</span></div><button class="regen-btn" type="button" data-regenerate="flashcards">↻ Regenerate flashcards</button></div><div class="fc-progress"><i style="width:${Math.round((state.fc+1)/cards.length*100)}%"></i></div><div class="fc-stage"><button class="fc-card" id="fc-live" type="button" data-flipped="false" aria-pressed="false"><span class="fc-face"><p>${esc(c.question)}</p><span class="fc-face__foot"><span>Click or press space to reveal</span></span></span><span class="fc-face fc-face--back"><p>${esc(c.answer)}</p><span class="fc-face__foot"><span>${esc(c.source)}</span></span></span></button></div><div class="fc-nav"><button class="ghost-btn" data-fc="prev" ${state.fc===0?'disabled':''}>Previous</button><button class="ghost-btn" data-fc="next">Next <span>→</span></button></div>`;
}

function renderQuiz(questions){
  if(state.quiz>=questions.length){
    $('#quiz-host').innerHTML=`<div class="asset-head asset-head--end"><div><p class="doc-kick">Knowledge check</p><h3>Quiz complete</h3></div><button class="regen-btn" type="button" data-regenerate="quiz">↻ Generate a new quiz</button></div><div class="qz-done on"><p>${state.score} of ${questions.length} correct.</p><button class="ghost-btn" data-quiz-restart>Run it again</button></div>`;
    return;
  }
  const q=questions[state.quiz];
  state.locked=false;
  $('#quiz-host').innerHTML=`<div class="asset-head"><div class="fc-meta"><span>Question ${state.quiz+1} / ${questions.length}</span><span class="qz-score">${state.score} correct</span></div><button class="regen-btn" type="button" data-regenerate="quiz">↻ Regenerate quiz</button></div><article class="qz-card"><h3>${esc(q.question)}</h3><div class="qz-opts">${q.choices.map((o,i)=>`<button class="qz-opt" type="button" data-answer="${i}"><i>${String.fromCharCode(65+i)}</i><span>${esc(o)}</span></button>`).join('')}</div><p class="qz-fb" id="qz-live-fb"></p><div class="qz-foot"><span class="qz-score" id="qz-live-hint">Pick one answer</span><button class="btn btn--sm" id="qz-live-next" disabled>${state.quiz===questions.length-1?'See result':'Next question'} <span>→</span></button></div></article>`;
}

function renderReport(r){
  $('#report-host').innerHTML=`<div class="asset-head"><span class="mono asset-label">Report · long form</span><button class="regen-btn" type="button" data-regenerate="report">↻ Regenerate report</button></div><article class="rp-doc"><header><div><p class="doc-kick">Report · long form</p><h2>${esc(r.title)}</h2></div><strong>Edusion</strong></header><div class="rp-body">${r.sections.map((s,i)=>`<section><h3>${i+1} · ${esc(s.heading)}</h3>${s.paragraphs.map(p=>`<p>${esc(p)}</p>`).join('')}${s.bullets?.length?`<ul>${s.bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul>`:''}</section>`).join('')}</div></article>`;
}

function renderMap(m){
  const raw=m.nodes||[],root=raw.find(n=>!n.parentId)||{id:'root',label:m.root,parentId:null};
  const ids=new Set(raw.map(n=>n.id));
  const nodes=[root,...raw.filter(n=>n.id!==root.id&&n.parentId&&ids.has(n.parentId))];
  const children=new Map();
  nodes.forEach(n=>children.set(n.id,[]));
  nodes.slice(1).forEach(n=>children.get(n.parentId)?.push(n));
  const positions=new Map(),depths=new Map([[root.id,0]]);
  let leaf=0;
  const row=72,col=245,nodeW=180,nodeH=54,pad=42;

  const frameEl=$('#mm-frame');
  const frameW=frameEl?.clientWidth||0;
  const frameH=frameEl?.clientHeight||0;

  const countLeaves=(node,trail=new Set())=>{
    if(trail.has(node.id))return 1;
    const next=new Set(trail).add(node.id),kids=children.get(node.id)||[];
    if(!kids.length)return 1;
    return kids.reduce((acc,k)=>acc+countLeaves(k,next),0);
  };
  const getMaxDepth=(node,d=0,trail=new Set())=>{
    if(trail.has(node.id))return d;
    const next=new Set(trail).add(node.id),kids=children.get(node.id)||[];
    if(!kids.length)return d;
    return Math.max(...kids.map(k=>getMaxDepth(k,d+1,next)));
  };
  const maxDepth=getMaxDepth(root);
  const totalLeaves=countLeaves(root);
  const contentWidth=pad*2+(maxDepth+1)*col;
  const contentHeight=totalLeaves*row+pad*2;
  const width=Math.max(contentWidth,frameW>100?frameW-30:960);
  const height=Math.max(contentHeight,frameH>100?frameH-30:560);
  const startX=width>contentWidth?Math.max(pad,(width-contentWidth)/5):pad;
  const startY=height>contentHeight?Math.max(pad,(height-contentHeight)/3):pad;

  const place=(node,depth=0,trail=new Set())=>{
    if(trail.has(node.id))return leaf++*row+startY;
    const next=new Set(trail).add(node.id),kids=children.get(node.id)||[];
    depths.set(node.id,depth);
    let y;
    if(!kids.length)y=leaf++*row+startY;
    else{
      const ys=kids.map(k=>place(k,depth+1,next));
      y=(Math.min(...ys)+Math.max(...ys))/2;
    }
    positions.set(node.id,{x:startX+depth*col,y});
    return y;
  };
  place(root);
  const ordered=nodes.filter(n=>positions.has(n.id));
  const edges=ordered.filter(n=>n.parentId&&positions.has(n.parentId)).map(n=>{
    const a=positions.get(n.parentId),b=positions.get(n.id),mid=(a.x+nodeW+b.x)/2;
    return `<path class="map-edge" data-from="${esc(n.parentId)}" data-to="${esc(n.id)}" d="M ${a.x+nodeW} ${a.y+nodeH/2} C ${mid} ${a.y+nodeH/2}, ${mid} ${b.y+nodeH/2}, ${b.x} ${b.y+nodeH/2}"/>`;
  }).join('');
  const groups=ordered.map(n=>{
    const p=positions.get(n.id),rel=n.relationship?`<span>${esc(n.relationship)}</span>`:'';
    return `<foreignObject x="${p.x}" y="${p.y}" width="${nodeW}" height="${nodeH}"><button xmlns="http://www.w3.org/1999/xhtml" class="map-card ${n.id===root.id?'map-card--root':''}" type="button" data-node="${esc(n.id)}"><strong>${esc(n.label)}</strong>${rel}</button></foreignObject>`;
  }).join('');
  $('#map-host').innerHTML=`<div class="mm-bar"><div><span class="mono">Mind map · ${ordered.length} nodes</span><p class="mm-legend">Hover or focus a node to trace its branch.</p></div><div class="mm-actions"><button type="button" data-map-zoom="out" aria-label="Zoom out">−</button><button type="button" data-map-zoom="reset">Fit</button><button type="button" data-map-zoom="in" aria-label="Zoom in">+</button><button class="regen-btn" type="button" data-regenerate="mindmap">↻ Regenerate map</button></div></div><div class="mm-frame thin-scroll" id="mm-frame"><div class="mm-canvas" id="mm-canvas" style="width:${width}px;height:${height}px;transform:scale(${state.mapScale})"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" id="ws-map">${edges}${groups}</svg></div></div>`;
  $$('.map-card',$('#map-host')).forEach(n=>{
    const connected=new Set([n.dataset.node]);
    let changed=true;
    while(changed){
      changed=false;
      $$('.map-edge',$('#map-host')).forEach(e=>{
        if(connected.has(e.dataset.to)&&!connected.has(e.dataset.from)){
          connected.add(e.dataset.from);
          changed=true;
        }
      });
    }
    const toggle=on=>{
      $$('.map-edge',$('#map-host')).forEach(e=>e.classList.toggle('hot',on&&connected.has(e.dataset.to)));
      $$('.map-card',$('#map-host')).forEach(x=>x.classList.toggle('dim',on&&!connected.has(x.dataset.node)));
    };
    n.onmouseenter=()=>toggle(true);
    n.onmouseleave=()=>toggle(false);
    n.onfocus=()=>toggle(true);
    n.onblur=()=>toggle(false);
  });
  applyMapScale();
}

function applyMapScale(){
  const canvas=$('#mm-canvas');
  if(!canvas)return;
  canvas.style.transform=`scale(${state.mapScale})`;
  canvas.parentElement?.style.setProperty('--map-scale',String(state.mapScale));
}

function chatMessage(role,content,citations=[]){
  const el=document.createElement('div');
  el.className=`ch-msg ch-msg--${role==='user'?'me':'ai'}`;
  const paragraphs=String(content||'').split(/\n\n+/).filter(Boolean);
  if(!paragraphs.length)paragraphs.push('');
  paragraphs.forEach(t=>{
    const p=document.createElement('p');
    p.textContent=t;
    el.append(p);
  });
  if(citations&&citations.length){
    const cites=document.createElement('div');
    cites.className='ch-cites';
    citations.forEach(c=>{
      const span=document.createElement('span');
      span.className='src-tag';
      span.textContent=c;
      cites.append(span);
    });
    el.append(cites);
  }
  const log=$('#ch-log');
  log.append(el);
  log.scrollTop=log.scrollHeight;
}

function renderChat(){
  const log=$('#ch-log');
  log.innerHTML='';
  (state.session.chat||[]).forEach(m=>{
    if(m.role==='assistant'){
      try{
        const x=JSON.parse(m.content);
        chatMessage('assistant',x.answer,x.citations);
      }catch{
        chatMessage('assistant',m.content);
      }
    }else{
      chatMessage('user',m.content);
    }
  });
}

async function ask(question){
  if(!question.trim())return;
  chatMessage('user',question);

  if(!state.session.title||state.session.title==='Untitled session'){
    state.session.title=question.trim().slice(0,50);
    $('#ws-title').textContent=state.session.title;
    updateSessionInList(state.session);
  }

  const typing=document.createElement('div');
  typing.className='ch-typing';
  typing.innerHTML='<i></i><i></i><i></i>';
  $('#ch-log').append(typing);
  try{
    const data=await api(`/sessions/${state.session.id}/chat`,{method:'POST',body:JSON.stringify({message:question})});
    typing.remove();
    chatMessage('assistant',data.assistant.content,data.assistant.citations);
    state.session.chat=state.session.chat||[];
    state.session.chat.push(data.user,{...data.assistant,content:JSON.stringify({answer:data.assistant.content,citations:data.assistant.citations})});
    updateSessionInList(state.session);
  }catch(e){
    typing.remove();
    const box=document.createElement('div');
    box.className='ch-msg ch-msg--ai';
    box.innerHTML=`<p>${esc(e.message)}</p><button class="ghost-btn" data-chat-retry="${esc(question)}">Retry</button>`;
    $('#ch-log').append(box);
  }
}

function wire(){
  $$('[data-seg]').forEach(b=>b.onclick=()=>{
    $$('[data-seg]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));
    $$('.seg-panel').forEach(p=>p.toggleAttribute('data-on',p.dataset.panel===b.dataset.seg));
  });

  const input=$('#ws-file');
  $('#ws-pick').onclick=$('#ws-zero-pick').onclick=()=>input.click();
  input.onchange=async()=>{
    for(const f of Array.from(input.files||[]))await addUpload(f);
    input.value='';
  };

  $('#ws-paste-add').onclick=addText;
  $('#ws-yt-add').onclick=addYoutube;
  $('#ws-yt').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addYoutube()}};

  $('#ws-new-note').onclick=createNewNote;
  const historyNewBtn=$('#ws-history-new-btn');
  if(historyNewBtn) historyNewBtn.onclick=createNewNote;

  const sidebarToggle=$('#ws-sidebar-toggle');
  if(sidebarToggle) sidebarToggle.onclick=toggleSidebar;

  const backdrop=$('#ws-history-backdrop');
  if(backdrop) backdrop.onclick=closeMobileSidebar;

  const historySidebar=$('#ws-history');
  if(historySidebar){
    historySidebar.onclick=e=>{
      const actionBtn=e.target.closest('[data-action]');
      const item=e.target.closest('[data-session-id]');
      if(actionBtn&&item){
        e.stopPropagation();
        const sid=item.dataset.sessionId;
        const action=actionBtn.dataset.action;
        if(action==='pin'||action==='unpin'){
          togglePin(sid);
        }else if(action==='delete'){
          deleteSessionItem(sid);
        }
        return;
      }
      if(item){
        switchSession(item.dataset.sessionId);
      }
    };
  }

  $('#ws-gen').onclick=generateBrief;
  $$('.ws-tab').forEach(t=>t.onclick=()=>!t.disabled&&showTab(t.dataset.tab));

  $('#ws-sources').onclick=async e=>{
    const b=e.target.closest('[data-remove]');
    if(!b)return;
    try{
      await api('/sources/'+b.dataset.remove,{method:'DELETE'});
      await refresh();
      toast('Source removed');
    }catch(x){
      toast(x.message,'err');
    }
  };

  const drop=$('#ws-bigdrop');
  ['dragenter','dragover'].forEach(ev=>drop?.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('is-over')}));
  ['dragleave','drop'].forEach(ev=>drop?.addEventListener(ev,()=>drop.classList.remove('is-over')));
  if(drop) drop.ondrop=async e=>{
    e.preventDefault();
    for(const f of Array.from(e.dataTransfer.files||[]))await addUpload(f);
  };

  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>e.preventDefault());

  document.addEventListener('click',async e=>{
    const regenerate=e.target.closest('[data-regenerate]');
    if(regenerate){
      regenerate.disabled=true;
      await regenerateAsset(regenerate.dataset.regenerate);
      return;
    }
    const zoom=e.target.closest('[data-map-zoom]');
    if(zoom){
      state.mapScale=zoom.dataset.mapZoom==='reset'?1:Math.max(.55,Math.min(1.6,state.mapScale+(zoom.dataset.mapZoom==='in'?.15:-.15)));
      applyMapScale();
      return;
    }
    const fc=e.target.closest('[data-fc]');
    if(fc){
      const cards=state.session.assets.flashcards;
      state.fc=Math.max(0,Math.min(cards.length-1,state.fc+(fc.dataset.fc==='next'?1:-1)));
      renderFlash(cards);
    }
    const card=e.target.closest('#fc-live');
    if(card){
      const flip=card.dataset.flipped!=='true';
      card.dataset.flipped=String(flip);
      card.setAttribute('aria-pressed',String(flip));
      if(flip){
        state.seen.add(state.fc);
        const meta=$('.fc-meta span:last-child',$('#flash-host'));
        if(meta)meta.textContent=state.seen.size+' reviewed';
      }
    }
    const ans=e.target.closest('[data-answer]');
    if(ans&&!state.locked){
      state.locked=true;
      const q=state.session.assets.quiz[state.quiz],i=Number(ans.dataset.answer),opts=$$('[data-answer]');
      opts.forEach(o=>o.disabled=true);
      ans.dataset.state=i===q.correctIndex?'right':'wrong';
      if(i!==q.correctIndex)opts[q.correctIndex].dataset.state='right';
      if(i===q.correctIndex)state.score++;
      $('#qz-live-fb').textContent=(i===q.correctIndex?'Correct. ':'')+q.explanation;
      $('#qz-live-fb').classList.add('on');
      $('#qz-live-hint').textContent=i===q.correctIndex?'Correct':'Not quite';
      $('#qz-live-next').disabled=false;
    }
    if(e.target.closest('#qz-live-next')){
      state.quiz++;
      renderQuiz(state.session.assets.quiz);
    }
    if(e.target.closest('[data-quiz-restart]')){
      state.quiz=0;
      state.score=0;
      renderQuiz(state.session.assets.quiz);
    }
    const retry=e.target.closest('[data-retry]');
    if(retry){
      delete state.session.assets[retry.dataset.retry];
      showTab(({flashcards:'flash',mindmap:'map'})[retry.dataset.retry]||retry.dataset.retry);
    }
    const cr=e.target.closest('[data-chat-retry]');
    if(cr){
      cr.closest('.ch-msg').remove();
      ask(cr.dataset.chatRetry);
    }
  });

  $('#ch-form').onsubmit=e=>{
    e.preventDefault();
    const input=$('#ch-input'),v=input.value;
    input.value='';
    ask(v);
  };
  $('#ch-sug').onclick=e=>{
    const b=e.target.closest('[data-q]');
    if(b)ask(b.dataset.q);
  };

  window.addEventListener('keydown', e=>{
    if(state.tab==='flash'&&state.session?.assets?.flashcards?.length){
      if(e.target.matches('input, textarea, [contenteditable]')) return;
      if(e.code==='Space'){
        e.preventDefault();
        const card=$('#fc-live');
        if(card) card.click();
      }else if(e.code==='ArrowRight'){
        e.preventDefault();
        const nextBtn=$('[data-fc="next"]');
        if(nextBtn&&!nextBtn.disabled) nextBtn.click();
      }else if(e.code==='ArrowLeft'){
        e.preventDefault();
        const prevBtn=$('[data-fc="prev"]');
        if(prevBtn&&!prevBtn.disabled) prevBtn.click();
      }
    }
  });

  let resizeTimer;
  window.addEventListener('resize', ()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{
      if(state.tab==='map'&&state.session?.assets?.mindmap){
        renderMap(state.session.assets.mindmap);
      }
    }, 150);
  });
}

async function boot(){
  wire();
  if(localStorage.getItem('edusion.sidebarCollapsed')==='true'&&window.innerWidth>900){
    $('#ws-body')?.classList.add('sidebar-collapsed');
  }
  try{
    await ensureSession();
    renderRail();
    if(state.session.brief){
      renderBrief();
      setPhase('ready');
    }else{
      setPhase('zero');
    }
    loadSessionHistory();
  }catch(e){
    toast(e.message,'err');
    $('#ws-sub').textContent='Workspace unavailable';
  }
}
boot();
})();
