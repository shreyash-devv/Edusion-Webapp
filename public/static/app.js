/* Edusion workspace: persistent API client */
(function(){
'use strict'
/* the ?v= of this script, reused for modules loaded later so a deploy never mixes old and new files */
const ASSET_V=(document.currentScript&&new URL(document.currentScript.src,location.href).search)||'';
const $=(s,r)=> (r||document).querySelector(s), $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/* motion.js: springs, sheets, view transitions (falls back to plain show/hide without it) */
const MO=window.EdusionMotion||{reduced,lite:()=>true,present(){},dismiss(a,b,done){done&&done()},viewTransition(u){u()},sheet(){},ease:()=>'ease-out',probe(){}};
const phone=()=>matchMedia('(max-width: 599px)').matches;
const state={
  session:null,
  sessions:[],
  pinned:new Set(JSON.parse(localStorage.getItem('edusion.pinned')||'[]')),
  phase:'zero',
  tab:'brief',
  loading:new Set(),
  qz:null, // quiz run (renderQuiz)
  fx:null, // flashcard deck + run (renderFlash)
  mapScale:1,
  mapView:'map',
  ocr:{} // sourceId -> {text,n,total}: progress of reading a PDF's scanned pages in this tab
};
/* icons: Lucide symbols from the page's sprite (src/brand.tsx <Sprite/>), one set everywhere */
const ic=(name,size=18,cls='')=>`<svg class="ic${cls?' '+cls:''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
/* Fluent Emoji 3D, self-hosted (/static/emoji, MIT): decoration only, so empty alt and aria-hidden.
   Same helper as <Emo/> in src/workspace.tsx; add a picture by dropping its .webp in that folder. */
const emo=(name,size=20,cls='')=>`<img class="emo${cls?' '+cls:''}" src="/static/emoji/${name}.webp" width="${size}" height="${size}" alt="" aria-hidden="true" decoding="async" draggable="false">`;
const SRC_EMO={pdf:'closed-book',docx:'blue-book',text:'memo',image:'picture',youtube:'play'};
const svg=(kind)=>`<span class="ws-src__badge ws-src__badge--${SRC_EMO[kind]?kind:'text'}">${emo(SRC_EMO[kind]||'memo',22,'ws-src__emo')}</span>`;
/* ── study tools registry: src/tools.ts, sent as the JSON block #ws-tools-data (screen order, translated).
   Every switcher draws from it: the Study tools panel and its rail, the phone Tools view, the tool sheet,
   the switcher pill, the "made" list and the "writing…" spinners.
   Adding a tool = an entry in src/tools.ts + its render function in TOOL_RENDER (above showTab) + its i18n keys. */
const TOOLS=(()=>{try{return JSON.parse(document.getElementById('ws-tools-data')?.textContent||'[]')}catch{return[]}})();
const TOOL=Object.fromEntries(TOOLS.map(t=>[t.id,t]));
const TOOL_BY_ASSET=Object.fromEntries(TOOLS.filter(t=>t.asset).map(t=>[t.asset,t]));
/* this browser only, never required: private windows and blocked storage just fall back to defaults */
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
/* first render only: list items rise in with a small stagger (never on later re-renders) */
const staggered=new Set();
function stagger(host,key,sel){
  if(!host||staggered.has(key))return;
  staggered.add(key);
  if(MO.reduced()||MO.lite())return;
  const items=(sel?$$(sel,host):Array.from(host.children)).slice(0,10);
  if(!items.length)return;
  items.forEach((el,i)=>{el.style.setProperty('--i',String(i));el.classList.add('rise')});
  setTimeout(()=>items.forEach(el=>el.classList.remove('rise')),900);
}
/* a segmented control's sliding pill (source picker, study views); springs to the selected item */
function moveInd(list,instant){
  const ind=list&&list.querySelector('.seg__ind');
  const on=list&&list.querySelector('[aria-selected="true"]');
  if(!ind||!on||!on.offsetWidth){if(ind)ind.style.opacity='0';return}
  if(instant||MO.reduced())ind.style.transition='none';
  ind.style.opacity='';
  ind.style.width=on.offsetWidth+'px';
  ind.style.height=on.offsetHeight+'px';
  ind.style.transform=`translate(${on.offsetLeft}px,${on.offsetTop}px)`;
  list.classList.add('has-ind');
  if(instant||MO.reduced()){ind.offsetWidth;ind.style.transition=''}
}
/* translations: window.EdusionI18n (i18n.js) reads the page's JSON data block */
const I18N=window.EdusionI18n||{t:k=>k,has:()=>false,num:n=>String(n),lang:'en',names:{}};
const T=I18N.t;
const UNTITLED='Untitled session'; // the server's default title; shown translated
/* names the server gives by default (stored in English) are shown in the interface language */
const DEFAULT_NAMES={'Pasted text':'app.pasted_text','YouTube video':'app.yt_video'};
const nameOf=n=>DEFAULT_NAMES[n]?T(DEFAULT_NAMES[n]):n;
const titleOf=s=>!s||!s.title||s.title===UNTITLED?T('app.untitled'):nameOf(MD.plain(s.title));
/* a source's stored error is a dictionary key (err.*) for new failures, plain text for older ones */
const errText=v=>I18N.has(v)?T(v):v;
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* AI-written text: md.js (loaded first) escapes it, then formats its **bold**, `code` and lists. ALL model output goes
   through MD: .html (blocks), .inline (spans only: inside <p>/<button>/<h3>), .plain (labels, tooltips, announcements). */
const MD=window.EdusionMD||{html:v=>esc(v),inline:v=>esc(v),plain:v=>String(v??'')};
/* a title's closing phrase (after ": ", or a spaced em/en dash shown as ": ") in the serif accent, like the landing page:
   "CRISPR delivery: <i>why editing works</i>" */
const accentTail=v=>{const s=String(v??''),m=/^(.{3,}?)(:\s+|\s[—–]\s)(.{3,})$/.exec(s);return m?`${MD.inline(m[1])}: <span class="serif-accent">${MD.inline(m[3])}</span>`:MD.inline(s)};
/* "Listen" buttons: a11y.js reads the matching content aloud (hidden by CSS when the browser has no speech) */
const listenBtn=(what,label)=>`<button class="listen-btn" type="button" data-listen="${what}" aria-label="${esc(label)}">${ic('volume-2',15)}<span>${esc(T('app.listen'))}</span></button>`;
/* regenerate: icon + a short label (the label stays: it names the action for everyone) */
const regenBtn=(type,label)=>`<button class="regen-btn" type="button" data-regenerate="${type}" data-tip="${esc(label)}" data-tip-align="end">${ic('rotate-cw',14)}<span>${esc(label)}</span></button>`;
/* ONE toolbar for every study tool, sitting ABOVE the tool's card. Left: the tool's meta (counts, progress,
   the XP/streak pill). Right, always in this order: tool-specific controls (sound, view toggle, zoom), Listen, Regenerate. */
const toolBar=(meta,{acts='',listen='',regen='',cls='',actsCls=''}={})=>`<div class="asset-head tool-bar${cls?' '+cls:''}"><div class="tool-bar__meta">${meta}</div><div class="asset-acts tool-bar__acts${actsCls?' '+actsCls:''}">${acts}${listen}${regen}</div></div>`;
const briefRegenBtn=()=>`<button class="regen-btn" type="button" data-regen-brief data-tip="${esc(T('app.regen_brief'))}" data-tip-align="end">${ic('rotate-cw',14)}<span>${esc(T('app.regen_brief'))}</span></button>`;

function toast(message,kind='ok'){
  const host=$('#toasts'),el=document.createElement('div');
  el.className=`toast toast--${kind}`;
  if(kind==='err')el.setAttribute('role','alert');
  el.innerHTML=`${kind==='info'?emo('bulb',18,'toast__ic'):ic(kind==='err'?'circle-alert':kind==='warn'?'triangle-alert':'circle-check',18,'toast__ic')}<span>${esc(message)}</span>`;
  host.append(el);
  setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),MO.reduced()?0:300)},kind==='ok'?4200:8000);
}
/* screen-reader status line (#ws-status); cleared first so a repeated message is read again */
let statusTimer;
function announce(message){
  const el=$('#ws-status');
  if(!el)return;
  el.textContent='';
  clearTimeout(statusTimer);
  statusTimer=setTimeout(()=>{el.textContent=message},60);
}
/* per generated asset (flashcards, quiz, …): its name in messages, its content host and its empty state */
const ASSET_LABEL=Object.fromEntries(TOOLS.filter(t=>t.asset).map(t=>[t.asset,t.assetLabel||t.label]));
const assetHost=type=>TOOL_BY_ASSET[type]&&$(`#${TOOL_BY_ASSET[type].id}-host`);
const zeroHTML=type=>{const t=TOOL_BY_ASSET[type]||{};return `<div class="ws-zero ws-empty">${ic(t.zeroIcon||'inbox',44,'ws-empty__ic')}<p>${esc(t.zeroText||'')}</p></div>`};

async function api(path,options={}){
  let response;
  try{
    response=await fetch('/api'+path,{
      ...options,
      headers:{
        Accept:'application/json',
        ...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),
        ...(options.headers||{})
      }
    });
  }catch{
    // offline / network failure: the browser's own message is English-only
    throw new Error(T('err.generic'));
  }
  const data=response.status===204?null:await response.json().catch(()=>null);
  if(response.status===401){
    location.href='/login?next=/app';
    return new Promise(()=>{});
  }
  if(!response.ok){
    const error=new Error(data?.error?.message||T('err.request_failed'));
    error.status=response.status;
    error.retryable=data?.error?.retryable;
    throw error;
  }
  return data;
}

const sourceStatus={pending:T('app.st_pending'),processing:T('app.st_processing'),completed:T('app.st_completed'),failed:T('app.st_failed')};

function renderRail(){
  const sources=state.session?.sources||[];
  $('#ws-sources').innerHTML=sources.map(s=>{
    const meta=s.metadata||{},
          detail=meta.duration||meta.pages&&T('app.pages',{count:Number(meta.pages)})||meta.words&&T('app.words',{count:Number(meta.words)})||meta.size&&T('app.kb',{count:Math.max(1,Math.round(meta.size/1024))})||'';
    const ocr=s.status==='processing'&&state.ocr[s.id];
    const status=ocr?ocr.text:s.error?errText(s.error):sourceStatus[s.status]||s.status;
    /* scanned PDF pages being read here: a real progress bar (the status line names the page) */
    const bar=ocr&&ocr.total?`<div class="ws-src__bar" role="progressbar" aria-label="${esc(nameOf(s.name))}" aria-valuemin="0" aria-valuemax="${ocr.total}" aria-valuenow="${ocr.n}"><i style="width:${Math.round(100*ocr.n/ocr.total)}%"></i></div>`:s.status==='processing'?'<div class="ws-src__bar ws-src__bar--indet"><i></i></div>':'';
    /* ready: a small tick; working: a pulsing dot; failed: the alert icon (the words say it too) */
    const mark=s.status==='completed'?ic('check',13,'ws-src__tick'):s.status==='failed'?ic('circle-alert',13,'ws-src__alert'):`<i class="dot ${s.status==='processing'?'dot--work':''}"></i>`;
    return `<article class="ws-src ${s.status==='failed'?'ws-src--error':''} ws-src--${esc(s.status)}" data-id="${esc(s.id)}" title="${esc(nameOf(s.name))}">${svg(s.type)}<div class="ws-src__meta"><p class="ws-src__name">${esc(nameOf(s.name))}</p><p class="ws-src__status">${mark}<span>${esc(status)}${!s.error&&!ocr&&detail?' · '+esc(detail):''}</span></p>${bar}</div><button class="ws-src__x" type="button" data-remove="${esc(s.id)}" aria-label="${esc(T('app.remove_x',{name:nameOf(s.name)}))}">${ic('x',14)}</button></article>`;
  }).join('');
  if(sources.length&&state.session)stagger($('#ws-sources'),'src:'+state.session.id);

  const ready=sources.filter(s=>s.status==='completed').length,busy=sources.some(s=>s.status==='pending'||s.status==='processing');
  $('#ws-count').textContent=I18N.num(sources.length);
  $('#ws-rail-empty').style.display=sources.length?'none':'';
  $('#ws-title').textContent=titleOf(state.session);
  $('#ws-h1').textContent=T('app.ws_h1_title',{title:titleOf(state.session)});
  $('#ws-sub').textContent=sources.length?`${T('app.sources_count',{count:sources.length})}${state.session?.brief?' · '+T('app.brief_ready_sub'):''}`:T('app.no_sources');
  // phones: the same title, large, at the top of the page (visual copy; the h1 is for screen readers)
  $('#ws-ltitle-t').textContent=titleOf(state.session);
  $('#ws-ltitle-s').textContent=$('#ws-sub').textContent;
  const greetSub=$('#ws-greet-sub');if(greetSub)greetSub.textContent=$('#ws-sub').textContent;
  const btn=$('#ws-gen');
  btn.disabled=!ready||busy||state.phase==='working';
  const label=state.phase==='working'?T('app.compressing'):state.session?.brief?T('app.regen_brief'):T('app.make_brief');
  const note=!sources.length?T('app.need_source'):busy?T('app.waiting_extract'):!ready?T('app.no_readable'):T('app.ready_count',{count:ready});
  $('#ws-gen-label').textContent=label;
  btn.dataset.tip=label; // the folded rail shows only the sparkle: its tooltip names it
  btn.classList.toggle('is-regen',!!state.session?.brief);
  $('#ws-gen-note').textContent=note;
  $('#ws-mseg-n').textContent=I18N.num(sources.length);
  /* empty session: the line under the greeting follows the sources; phones also get the brief button there */
  const lead=$('#ws-zero-lead');if(lead)lead.textContent=sources.length?note:T('app.src_empty_p');
  const cta=$('#ws-zero-cta');
  if(cta){cta.hidden=!sources.length;$('#ws-zero-gen').disabled=btn.disabled;$('#ws-zero-gen-label').textContent=label}
  window.EdusionSetup?.sync(); // the "Brief style" pill above both buttons (setup.js)
  renderTools();
}

/* ── Study tools panel: tiles (the active one marked), a hint until a brief exists, and what has been made */
function renderTools(){
  const ready=state.phase==='ready',s=state.session;
  $$('.ws-tile').forEach(t=>{
    t.classList.toggle('is-locked',!ready&&!t.classList.contains('is-soon'));
    if(ready&&t.dataset.tool===state.tab)t.setAttribute('aria-current','true');else t.removeAttribute('aria-current');
  });
  /* a tool that is being written: a small ring and "Writing…" on its tile (each tool on its own) */
  const busy=new Set([...genRuns.keys()].filter(genOn).map(k=>GEN_TILE[k]));
  if(state.chatBusy)busy.add('chat');
  $$('.ws-tile').forEach(t=>{
    const on=busy.has(t.dataset.tool);
    let tag=t.querySelector('.ws-tile__gen');
    if(on&&!tag){tag=document.createElement('span');tag.className='ws-tile__gen';tag.innerHTML=`<i class="ws-tile__ring" aria-hidden="true"></i><span>${esc(T('app.gen_tile'))}</span>`;t.append(tag)}
    else if(!on&&tag)tag.remove();
    t.classList.toggle('is-gen',on);
  });
  const hint=$('#ws-tools-hint');
  const writing=[...genRuns.keys()].filter(k=>k!=='brief'&&genOn(k));
  if(hint){
    hint.hidden=ready&&!writing.length;
    hint.textContent=state.phase==='working'?T('app.tools_working'):writing.length===1?T('app.gen_tools_one',{tool:ASSET_LABEL[writing[0]]||writing[0]}):writing.length>1?T('app.gen_tools_many',{n:writing.length}):T('app.tools_hint');
    hint.classList.toggle('is-gen',ready&&writing.length>0);
  }
  /* what has been made, in registry order: one line per tool that has something to show */
  const items=TOOLS.map(t=>[t,madeMeta(t,s)]).filter(([,meta])=>meta);
  const list=$('#ws-made-list');
  if(list)list.innerHTML=items.map(([t,meta])=>`<li><button type="button" class="ws-made__item" data-tool="${esc(t.id)}"${ready&&state.tab===t.id?' aria-current="true"':''}>${emo(t.emoji,24,'ws-made__emo')}<span class="ws-made__t">${esc(t.label)}</span><span class="ws-made__m">${esc(meta)}</span></button></li>`).join('');
  const empty=$('#ws-made-empty');if(empty)empty.hidden=items.length>0;
  syncSwitch();
  syncAsk();
}
/* the "made" line for a tool, or '' when it has nothing yet */
function madeMeta(t,s){
  if(!s)return '';
  if(t.id==='brief')return s.brief?(MD.plain(s.brief.subject)||T('app.st_completed')):'';
  if(t.id==='chat')return s.chat?.length?T('app.made_messages',{count:s.chat.length}):'';
  const v=t.asset&&s.assets?.[t.asset];
  if(!v||(Array.isArray(v)&&!v.length))return '';
  return t.asset==='flashcards'?T('app.made_cards',{count:v.length}):t.asset==='quiz'?T('app.made_questions',{count:v.length}):T('app.st_completed');
}
/* phones, Learn: the pill names the tool on screen (it opens the tool sheet) */
function syncSwitch(){
  const t=TOOL[state.tab]||TOOLS[0],btn=$('#ws-switch-btn');
  if(!t||!btn)return;
  $('#ws-switch-l').textContent=t.label;
  const e=$('#ws-switch-emo');if(e)e.src=`/static/emoji/${t.emoji}.webp`;
  btn.setAttribute('aria-label',T('app.tool_switch',{tool:t.label}));
}
/* "Ask about the sources" bar under the main column: once a brief exists, on every tool but Chat (which has its own) */
function syncAsk(){
  const form=$('#ws-ask');
  if(!form)return;
  const n=(state.session?.sources||[]).length;
  form.hidden=!(state.phase==='ready'&&state.tab!=='chat');
  wsEl()?.classList.toggle('has-ask',!form.hidden); // phones pin it to the bottom: content gets room under it
  $('#ws-ask-n').textContent=T('app.sources_count',{count:n});
  $('#ws-ask-input').disabled=!n;
  form.querySelector('button').disabled=!n;
}

/* generated assets are written in the brief's language */
const assetLang=()=>esc(state.session?.briefLanguage||I18N.lang);
function resetAssetHosts(){
  Object.keys(TOOL_BY_ASSET).forEach(type=>{const h=assetHost(type);if(h)h.innerHTML=zeroHTML(type)});
}

function setPhase(phase){
  state.phase=phase;
  const root=$('#ws');if(root)root.dataset.phase=phase;
  $$('[data-panel-state]').forEach(p=>p.removeAttribute('data-on'));
  if(phase==='zero'){
    $('#ws-zero').setAttribute('data-on','');
  }else if(phase==='working'){
    $('#ws-working').setAttribute('data-on','');
  }else{
    showTab(state.tab,false);
  }
  if(phase!=='ready'&&toolSheetOpen())closeToolSheet(false,true);
  renderRail();
}

function sectionId(s,i){
  return String(s.id||s.title||`section-${i}`).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}

function renderBrief(){
  const b=state.session?.brief;
  if(!b)return;
  const sections=b.sections||[];
  /* the brief's own language: content gets lang="…" so screen readers and read-aloud pronounce it right */
  const bl=state.session.briefLanguage||'en',mismatch=bl!==I18N.lang;
  const notice=mismatch?`<div class="brief-lang" role="note"><span>${esc(T('app.brief_lang',{language:T('lang.'+bl)}))}</span> <button class="ghost-btn brief-lang__btn" type="button" data-regen-brief><span>${esc(T('app.regen_in',{language:'\u0001'})).replace('\u0001',`<span lang="${esc(I18N.lang)}">${esc(I18N.names[I18N.lang]||I18N.lang)}</span>`)}</span></button></div>`:'';
  $('#brief-host').innerHTML=`<div class="doc-layout">${toolBar(`<span class="tool-bar__count">${esc(T('app.brief_meta',{count:state.session.sources.filter(s=>s.status==='completed').length}))}</span>`,{listen:listenBtn('brief',T('app.listen_brief')),regen:briefRegenBtn(),cls:'doc-bar'})}<article class="brief-doc" style="box-shadow:var(--lift-3)" lang="${esc(bl)}"><p class="doc-kick brief-doc__kick" lang="${esc(I18N.lang)}">${esc(T('app.brief_kick'))}</p>${notice?`<div lang="${esc(I18N.lang)}">${notice}</div>`:''}<h2 class="subject" id="brief-h" tabindex="-1">${accentTail(b.subject)}</h2><p class="sub">${MD.inline(b.summary)}</p><div class="brief-body">${sections.map((s,i)=>`<section id="${sectionId(s,i)}"><h3>${MD.inline(s.title)}</h3><ul>${(s.items||[]).map(item=>`<li><div class="li-body">${item.lead?`<strong>${MD.inline(item.lead)}</strong> `:''}${MD.html(item.body,{inlineFirst:true})}</div></li>`).join('')}</ul></section>`).join('')}</div></article><nav class="doc-toc" aria-label="${esc(T('app.brief_toc'))}"><h3>${esc(T('app.contents'))}</h3>${sections.map((s,i)=>`<a href="#${sectionId(s,i)}" lang="${esc(bl)}">${esc(MD.plain(s.title))}</a>`).join('')}</nav></div>`;
  stagger($('#brief-host'),'brief:'+state.session.id+':'+(b.subject||''),'.brief-body > section');
  window.EdusionSetup?.briefNote($('#brief-host'),state.session); // "Written like a teacher, for exam prep. Change style"
}

async function refresh(){
  state.session=await api('/sessions/'+state.session.id);
  renderRail();
  if(state.briefRunning===state.session.id){updateSessionInList(state.session);return}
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
    /* the server leaves out empty notes, except the one open now (?keep=) */
    const keep=state.session?.id;
    const data=await api('/sessions'+(keep?'?keep='+encodeURIComponent(keep):''));
    state.sessions=data?.sessions||[];
    renderSessionHistory();
  }catch(e){
    console.error('Failed to load session history',e);
  }
}

/* a full note (from /sessions/:id) says whether anything was ever added to it */
const isEmptyNote=s=>!!s&&Array.isArray(s.sources)&&!s.sources.length&&!s.brief&&!s.briefJob&&!(s.chat&&s.chat.length)&&!Object.keys(s.assets||{}).length;
function updateSessionInList(session){
  if(!session)return;
  const existing=state.sessions.find(s=>s.id===session.id);
  const empty=Array.isArray(session.sources)?isEmptyNote(session):undefined;
  if(existing){
    existing.title=session.title;
    existing.updated_at=session.updated_at;
    if(empty!==undefined)existing.empty=empty;
  }else{
    state.sessions.unshift({id:session.id,title:session.title,updated_at:session.updated_at,empty:!!empty});
  }
  renderSessionHistory();
}

function renderSessionHistory(){
  /* My notes (notes.js) follows the open note; runs on every switch, new note and boot */
  if(window.__edusionNoteId!==(state.session?.id||null)){window.__edusionNoteId=state.session?.id||null;document.dispatchEvent(new CustomEvent('edusion:session',{detail:{id:window.__edusionNoteId}}))}
  const pinnedHost=$('#ws-history-pinned');
  const recentsHost=$('#ws-history-recents');
  const pinnedSec=$('#ws-pinned-section');
  if(!pinnedHost||!recentsHost)return;

  const currentId=state.session?.id;
  const pinnedList=[];
  const recentsList=[];

  /* empty notes stay out of Recents, except the one open now */
  let all=state.sessions.filter(s=>!s.empty||s.id===currentId);
  if(state.session&&!all.some(s=>s.id===state.session.id)){
    all.unshift({id:state.session.id,title:state.session.title||UNTITLED,updated_at:state.session.updated_at});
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
    recentsHost.innerHTML=`<p class="ws-history__empty">${esc(T('app.no_notes'))}</p>`;
  }else{
    recentsHost.innerHTML=recentsList.map(s=>renderHistoryItem(s,false,s.id===currentId)).join('');
  }
  if(all.length)stagger($('#ws-history-scroll'),'history','.ws-history-item');
  filterHistory();
  renderResume();
}

/* sidebar search: filters Pinned + Recents by title, client side */
function filterHistory(){
  const input=$('#ws-search-input'),empty=$('#ws-search-empty');
  const q=(input&&!$('#ws-search').hidden?input.value:'').trim().toLowerCase();
  let shown=0;
  $$('#ws-history .ws-history-item').forEach(row=>{
    const t=(row.querySelector('[data-open]')?.textContent||'').toLowerCase();
    const hit=!q||t.includes(q);
    row.hidden=!hit;
    if(hit)shown++;
  });
  [$('#ws-pinned-section'),$('#ws-recents-section')].forEach(sec=>{
    if(!sec)return;
    sec.hidden=!!q&&!sec.querySelector('.ws-history-item:not([hidden])');
  });
  const recentsEmpty=$('#ws-history-recents .ws-history__empty');
  if(recentsEmpty)recentsEmpty.hidden=!!q;
  if(empty)empty.hidden=!q||shown>0;
  return shown;
}
let searchTimer;
/* the search field always shows (one control, no separate icon); "open" just focuses it, Escape clears it */
function openSearch(){
  const input=$('#ws-search-input');
  if(input)input.focus();
}
function closeSearch(){
  const input=$('#ws-search-input');
  if(!input||!input.value)return;
  input.value='';
  filterHistory();
}

/* account menu: popover above the avatar; a bottom sheet on phones (CSS) */
/* opened from the sidebar avatar (#ws-account-btn) or the collapsed rail's avatar (#ws-strip-account) */
let accountOpener=null;
function accountOpen(){const m=$('#ws-account');return !!m&&!m.hidden&&!m.dataset.closing}
const menuClosing=()=>!!$('#ws-account')?.dataset.closing;
function placeAccount(){
  const menu=$('#ws-account'),btn=accountOpener;
  if(!menu||!btn)return;
  const r=btn.getBoundingClientRect();
  if(btn.id==='ws-strip-account'){
    /* rail: to the right of the avatar, bottom-aligned with it */
    menu.style.left=Math.min(r.right+8,innerWidth-menu.offsetWidth-8)+'px';
    menu.style.bottom=Math.max(8,innerHeight-r.bottom)+'px';
  }else{
    menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.bottom=Math.max(8,innerHeight-r.top+8)+'px';
  }
  menu.style.top='auto';
}
function openAccount(focusLast,from){
  const menu=$('#ws-account'),btn=from||$('#ws-account-btn');
  if(!menu||!btn)return;
  accountOpener=btn;
  delete menu.dataset.closing;
  menu.inert=false;
  menu.hidden=false;
  $('#ws-account-scrim').hidden=false;
  btn.setAttribute('aria-expanded','true');
  placeAccount();
  MO.present(menu,$('#ws-account-scrim'));
  const items=menuItems();
  (focusLast?items[items.length-1]:items[0])?.focus();
}
/* instant: already off screen (dragged closed); otherwise it springs away */
function closeAccount(focusBtn,instant){
  const menu=$('#ws-account'),btn=accountOpener||$('#ws-account-btn'),scrim=$('#ws-account-scrim');
  if(!menu||menu.hidden||menu.dataset.closing)return;
  btn?.setAttribute('aria-expanded','false');
  // focus goes back at once; the sheet finishes its exit animation without taking input
  if(focusBtn)btn?.focus();
  const done=()=>{delete menu.dataset.closing;toggleLangList(false);menu.hidden=true;scrim.hidden=true;menu.style.transform=''};
  if(instant){done();return}
  menu.dataset.closing='1';
  MO.dismiss(menu,scrim,done);
}
/* menu items that are showing (the language list adds its options while open) */
const menuItems=()=>$$('#ws-account [role^="menuitem"]').filter(el=>el.getClientRects().length);
function toggleLangList(open,focus){
  const item=$('#ws-lang-item'),list=$('#ws-lang-list');
  if(!item||!list)return;
  list.hidden=!open;
  item.setAttribute('aria-expanded',String(open));
  if(open&&placeAccount)placeAccount();
  if(open&&focus)(list.querySelector('[aria-current="true"]')||list.querySelector('button'))?.focus();
}
function accountKeys(e){
  const items=menuItems();
  const inLang=!!document.activeElement?.closest?.('#ws-lang-list');
  if(menuClosing())return;
  if(e.key==='ArrowRight'&&document.activeElement?.id==='ws-lang-item'){e.preventDefault();toggleLangList(true,true);return}
  if(e.key==='ArrowLeft'&&inLang){e.preventDefault();toggleLangList(false);$('#ws-lang-item')?.focus();return}
  const i=items.indexOf(document.activeElement);
  const go=n=>{e.preventDefault();items[(n+items.length)%items.length]?.focus()};
  if(e.key==='ArrowDown')go(i+1);
  else if(e.key==='ArrowUp')go(i<0?items.length-1:i-1);
  else if(e.key==='Home')go(0);
  else if(e.key==='End')go(items.length-1);
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeAccount(true)}
  /* Tab leaves the menu from the avatar, so focus moves on to its neighbours */
  else if(e.key==='Tab')closeAccount(true);
  else if(e.key===' '&&document.activeElement?.tagName==='A'){e.preventDefault();document.activeElement.click()}
}

/* empty session page: up to three of the user's other notes to go back to (the list is the user's own, from /api/sessions) */
function renderResume(){
  const box=$('#ws-resume'),list=$('#ws-resume-list');
  if(!box||!list)return;
  const currentId=state.session?.id;
  const items=state.sessions
    .filter(s=>s.id!==currentId&&!s.empty&&!(s.title===UNTITLED&&(!s.status||s.status==='pending')))
    .slice()
    .sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')))
    .slice(0,3);
  box.hidden=!items.length;
  list.innerHTML=items.map(s=>`<li><button type="button" class="ws-resume__item" data-resume="${esc(s.id)}">${ic('file-text',17,'ws-resume__ic')}<span class="ws-resume__t">${esc(titleOf(s))}</span><span class="ws-resume__when">${esc(I18N.ago?I18N.ago(s.updated_at):'')}</span>${ic('chevron-right',16,'ws-resume__chev')}</button></li>`).join('');
}

function renderHistoryItem(s,isPinned,isActive){
  const pinSvg=ic(isPinned?'pin-off':'pin',15);
  const trashSvg=ic('trash',15);

  const title=esc(titleOf(s)),raw=titleOf(s);
  /* the title is the real button (Enter/Space work); the row stays clickable for the mouse */
  return `<div class="ws-history-item ${isActive?'is-active':''}" data-session-id="${esc(s.id)}">
    <button type="button" class="ws-history-item__title" data-open title="${title}"${isActive?' aria-current="true"':''}>${title}</button>
    <div class="ws-history-item__actions">
      <button type="button" class="ws-history-item__btn" data-action="${isPinned?'unpin':'pin'}" data-tip="${esc(T(isPinned?'app.unpin':'app.pin'))}" data-tip-align="end" aria-label="${esc(T(isPinned?'app.unpin_x':'app.pin_x',{title:raw}))}">${pinSvg}</button>
      <button type="button" class="ws-history-item__btn ws-history-item__btn--delete" data-action="delete" data-tip="${esc(T('app.delete'))}" data-tip-align="end" aria-label="${esc(T('app.delete_x',{title:raw}))}">${trashSvg}</button>
    </div>
  </div>`;
}

async function switchSession(id){
  if(state.session?.id===id){
    closeMobileSidebar();
    return;
  }
  $('#ws-sub').textContent=T('app.loading_session');
  try{
    const session=await api('/sessions/'+id);
    state.session=session;
    localStorage.setItem('edusion.session',id);
    state.qz=null;
    state.fx=null;
    syncRunning();
    state.mapScale=1;
    state.loading.clear();
    genStopAll();

    renderRail();
    resetAssetHosts(); // the last note's cards, quiz… never show here
    if(state.session.brief){
      renderBrief();
      setPhase('ready');
    }else{
      $('#brief-host').innerHTML='';
      setPhase('zero');
    }
    restoreView();
    if(state.session.briefJob)generateBrief(true);
    renderChat();
    renderSessionHistory();
    closeMobileSidebar();
    if(lostFocus())focusHistory(id);
    toast(T('app.loaded',{title:titleOf(state.session)}));
  }catch(e){
    toast(e.message,'err');
    $('#ws-sub').textContent=T('app.error_loading');
  }
}

function togglePin(id){
  if(state.pinned.has(id)){
    state.pinned.delete(id);
    toast(T('app.unpinned'));
  }else{
    state.pinned.add(id);
    toast(T('app.pinned_top'));
  }
  localStorage.setItem('edusion.pinned',JSON.stringify(Array.from(state.pinned)));
  renderSessionHistory();
  if(lostFocus())focusHistory(id,'[data-action]');
}
/* re-rendering the list drops keyboard focus to <body>; put it back on the same row */
const lostFocus=()=>!document.activeElement||document.activeElement===document.body;
function focusHistory(id,sel='[data-open]'){
  const row=$$('#ws-history [data-session-id]').find(r=>r.dataset.sessionId===id);
  (row?.querySelector(sel)||$('#ws-history [data-open]')||$('#ws-history-new-btn'))?.focus();
}

async function deleteSessionItem(id){
  const item=state.sessions.find(s=>s.id===id)||(state.session?.id===id?state.session:null);
  const name=item?titleOf(item):T('app.this_session');
  if(!confirm(T('app.confirm_delete',{name})))return;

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
    if(lostFocus())focusHistory(state.session?.id);
    toast(T('app.deleted'));
  }catch(e){
    toast(e.message,'err');
  }
}

function toggleSidebar(){
  const body=$('#ws-body');
  if(!body)return;
  if(accountOpen())closeAccount(false);
  if(window.innerWidth<=900){
    body.classList.toggle('sidebar-open');
  }else{
    const fromToggle=document.activeElement?.id==='ws-sidebar-toggle';
    body.classList.toggle('sidebar-collapsed');
    localStorage.setItem('edusion.sidebarCollapsed',String(body.classList.contains('sidebar-collapsed')));
    syncSidebar();
    const before=paneStates();
    if(window.EdusionLayout?.apply()){syncPanes();fadePanes(before)} // more or less room for the side panels
    /* the top-bar toggle hides while the rail shows (and comes back when it closes): keep focus on a visible control */
    const strip=$('#ws-strip-expand'),toggle=$('#ws-sidebar-toggle');
    if(body.classList.contains('sidebar-collapsed')){if(fromToggle&&strip?.getClientRects().length)strip.focus()}
    else if(document.activeElement?.closest?.('#ws-strip')||document.activeElement===document.body)toggle?.focus();
    return;
  }
  syncSidebar();
  if(window.innerWidth<=900&&body.classList.contains('sidebar-open'))$('#ws-history button')?.focus();
}

/* the notes drawer (narrow windows): swipe it left to close; the dim follows the finger */
function drawerSwipe(side,dim){
  if(!side)return;
  let x0=0,y0=0,t0=0,dx=0,on=false,drag=false;
  const open=()=>window.innerWidth<=900&&$('#ws-body')?.classList.contains('sidebar-open');
  side.addEventListener('touchstart',e=>{
    on=open()&&e.touches.length===1;drag=false;dx=0;
    if(on){x0=e.touches[0].clientX;y0=e.touches[0].clientY;t0=e.timeStamp}
  },{passive:true});
  side.addEventListener('touchmove',e=>{
    if(!on)return;
    const mx=e.touches[0].clientX-x0,my=e.touches[0].clientY-y0;
    if(!drag){
      if(Math.abs(mx)<8&&Math.abs(my)<8)return;
      if(Math.abs(my)>Math.abs(mx)||mx>0){on=false;return} // a scroll, or a pull the wrong way
      drag=true;side.style.transition='none';
    }
    dx=Math.min(0,mx);
    side.style.transform=`translate3d(${dx}px,0,0)`;
    if(dim)dim.style.opacity=String(1+dx/side.offsetWidth);
  },{passive:true});
  const end=e=>{
    if(!on||!drag){on=false;return}
    on=drag=false;
    const v=dx/Math.max(1,e.timeStamp-t0); // px per ms, negative = leftwards
    side.style.transition='';side.style.transform='';
    if(dim)dim.style.opacity='';
    if(dx<-side.offsetWidth*0.3||v<-0.45)closeMobileSidebar();
  };
  side.addEventListener('touchend',end);
  side.addEventListener('touchcancel',end);
}

function closeMobileSidebar(){
  const body=$('#ws-body');
  if(body&&window.innerWidth<=900&&body.classList.contains('sidebar-open')){
    const inside=$('#ws-history').contains(document.activeElement);
    body.classList.remove('sidebar-open');
    syncSidebar();
    if(inside)$('#ws-sidebar-toggle')?.focus();
  }
}

/* a hidden sidebar must not be reachable with Tab; an open mobile drawer acts like a dialog */
function syncSidebar(){
  const body=$('#ws-body'),side=$('#ws-history'),toggle=$('#ws-sidebar-toggle');
  if(!body||!side)return;
  const mobile=window.innerWidth<=900,open=mobile?body.classList.contains('sidebar-open'):!body.classList.contains('sidebar-collapsed');
  side.inert=!open;
  toggle?.setAttribute('aria-expanded',String(open));
  toggle?.setAttribute('data-tip',T(open?'app.close_sidebar':'app.open_sidebar'));
  $('#ws-strip-expand')?.setAttribute('aria-expanded',String(open));
  if(!open&&accountOpen()&&accountOpener?.id==='ws-account-btn')closeAccount(false);
  [$('.ws-top'),$('#ws-mseg'),$('#ws-src-pane'),$('.ws-main'),$('#ws-tools-pane')].forEach(el=>{if(el)el.inert=mobile&&open});
}

/* ── side panels (Sources, Study tools): open, or folded to an icon rail (ws-layout.js picks the layout).
   desk: side by side, the choice is remembered; tablet: rails that open over the page; phone: not used */
const wsEl=()=>$('#ws');
const paneLayout=()=>wsEl()?.dataset.layout||'desk';
const paneOpen=which=>wsEl()?.dataset[which]==='open';
const PANES={src:['#ws-src-toggle','#ws-src-pane'],tools:['#ws-tools-toggle','#ws-tools-pane']};
/* a side panel that just changed between open and rail: CSS springs its width; the contents, which switch
   layout at once, fade back in as it settles (so labels never pop or squash mid-motion) */
const paneStates=()=>{const ws=wsEl();return ws?{src:ws.dataset.src,tools:ws.dataset.tools}:{}};
function fadePanes(before){
  const ws=wsEl();
  if(!ws||window.EdusionMotion?.reduced?.()||!document.documentElement.animate)return;
  Object.keys(PANES).forEach(k=>{
    if(before[k]===ws.dataset[k])return;
    const card=$(PANES[k][1]+' .ws-pane__card');
    card&&[...card.children].forEach(el=>el.animate([{opacity:0},{opacity:1}],{duration:170,delay:110,easing:'linear',fill:'backwards'}));
  });
}
function setPane(which,open,focusInside){
  const ws=wsEl(),L=paneLayout();
  if(!ws||L==='phone')return;
  const before=paneStates();
  if(open&&L==='tablet')ws.dataset[which==='src'?'tools':'src']='rail'; // one overlay at a time
  ws.dataset[which]=open?'open':'rail'; // CSS springs the width (and skips it under reduced motion)
  if(L==='desk'){
    store.set('edusion.pane.'+which,open?'1':'0');
    if(open)window.EdusionLayout?.fit(which); // not enough room for both: the other one folds (not remembered)
  }
  syncPanes();
  fadePanes(before);
  if(open&&focusInside&&L==='tablet')$(PANES[which][1]+' .ws-pane__main button:not(:disabled)')?.focus();
}
function syncPanes(){
  const ws=wsEl();
  if(!ws)return;
  Object.entries(PANES).forEach(([k,[toggle]])=>{
    const open=ws.dataset[k]==='open',btn=$(toggle);
    if(!btn)return;
    const label=btn.dataset[open?'openLabel':'closedLabel'];
    btn.setAttribute('aria-expanded',String(open));
    btn.setAttribute('aria-label',label);
    btn.dataset.tip=label;
  });
  const overlay=paneLayout()==='tablet'&&(paneOpen('src')||paneOpen('tools'));
  const scrim=$('#ws-pane-scrim');
  if(scrim)scrim.hidden=!overlay;
  ws.classList.toggle('has-overlay',overlay);
}
/* phones: Sources | Learn | Tools */
const MVIEWS=['sources','learn','tools'];
function setMview(view){
  const ws=wsEl();
  if(!ws||!MVIEWS.includes(view))return;
  const changed=ws.dataset.mview!==view;
  ws.dataset.mview=view;
  $$('[data-view]').forEach(b=>{const on=b.dataset.view===view;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
  moveInd($('.ws-mseg__seg'));
  if(changed&&paneLayout()==='phone')window.scrollTo({top:0,behavior:'instant'});
  if(changed)saveView();
}
/* the last view (phones) and tool, per note, in this browser only */
const viewKey=()=>state.session?.id&&'edusion.view.'+state.session.id;
function saveView(){
  const k=viewKey();
  if(k&&state.viewFor===state.session.id)store.set(k,JSON.stringify({v:wsEl()?.dataset.mview||'learn',t:state.tab}));
}
/* back on a note: its last view, and its last tool when that opens without generating anything */
function restoreView(){
  let saved=null;
  try{saved=JSON.parse(store.get(viewKey())||'null')}catch{}
  state.viewFor=state.session?.id; // from here on, changes are saved for this note
  const t=TOOL[saved?.t],s=state.session;
  const can=t&&t.badge!=='soon'&&state.phase==='ready'&&(!t.asset||!!madeMeta(t,s));
  const tab=can?t.id:'brief';
  if(state.phase==='ready'){
    showTab(tab,false); // no slide: this is where the note was left
    const render=tab!=='brief'&&TOOL_RENDER[tab];
    if(render)render(t?.asset?s.assets[t.asset]:undefined);
  }else state.tab='brief';
  setMview(saved&&MVIEWS.includes(saved.v)?saved.v:'learn');
}
/* a study tool tile (or a "made" row): open it once a brief exists; before that, explain or start the brief.
   Phones show it in Learn (from the Tools view or the tool sheet) */
function openTool(id){
  const tool=TOOL[id];
  if(!tool)return;
  if(tool.badge==='soon'){toast(T('app.tool_soon',{tool:tool.label}),'info');return}
  const phoneLearn=()=>{if(paneLayout()==='phone')setMview('learn')};
  if(state.phase==='ready'){
    phoneLearn();
    showTab(id);
    if(paneLayout()==='tablet'&&paneOpen('tools'))setPane('tools',false);
    return;
  }
  if(state.phase==='working'){toast(T('app.tools_working'),'info');return}
  const src=state.session?.sources||[],ready=src.filter(s=>s.status==='completed').length,busy=src.some(s=>s.status==='pending'||s.status==='processing');
  if(!src.length){toast(T('app.tools_locked'),'info');return}
  if(busy){toast(T('app.waiting_extract'),'info');return}
  if(!ready){toast(T('app.no_readable'),'warn');return}
  state.afterBrief=id;
  phoneLearn(); // the brief's progress shows in Learn
  regenBriefSafely().then(started=>{if(started)toast(T('app.tools_starting'),'info')});
}

/* ── a small confirm dialog (same sheet styles as Add sources): Cancel has focus, Esc / scrim cancel.
   askConfirm({title, body, note, ok}) resolves true only when the person picks the action. */
function askConfirm({title,body,note='',ok}){
  return new Promise(resolve=>{
    const opener=document.activeElement;
    const scrim=document.createElement('div'),box=document.createElement('div');
    scrim.className='ws-sheet-scrim';
    box.className='ws-addsheet st-confirm';
    box.setAttribute('role','alertdialog');
    box.setAttribute('aria-modal','true');
    box.setAttribute('aria-labelledby','st-confirm-h');
    box.setAttribute('aria-describedby','st-confirm-b');
    box.innerHTML=`<h2 class="st-confirm__h" id="st-confirm-h">${esc(title)}</h2><div id="st-confirm-b"><p class="st-confirm__b">${esc(body)}</p>${note?`<p class="st-confirm__note">${esc(note)}</p>`:''}</div><div class="st-confirm__acts"><button class="ghost-btn" type="button" data-c="no">${esc(T('app.cancel'))}</button><button class="btn btn--sm" type="button" data-c="yes">${esc(ok)}</button></div>`;
    document.body.append(scrim,box);
    let done=false;
    const close=yes=>{
      if(done)return;done=true;
      MO.dismiss(box,scrim,()=>{box.remove();scrim.remove()});
      if(opener&&document.contains(opener))opener.focus();
      resolve(yes);
    };
    box.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(b)close(b.dataset.c==='yes')});
    scrim.onclick=()=>close(false);
    box.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(false);return}
      if(e.key!=='Tab')return;
      const items=$$('button',box),first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    });
    $('[data-c="no"]',box).focus({preventScroll:true});
    MO.present(box,scrim);
  });
}
/* the brief setup (setup.js): what the brief is for and how to write it. Saved per note and as the account's
   defaults; with "Don't ask me again" it is skipped unless `force` (Regenerate, the Brief style pill, Change style).
   Resolves false when the person closes it: no brief is started. */
async function briefSetup(force){
  const s=state.session,SU=window.EdusionSetup;
  if(!SU)return true;
  const sources=(s.sources||[]).filter(x=>x.status==='completed').map(x=>nameOf(x.name));
  const profile=await SU.open({sessionId:s.id,sources,current:s.learner_profile,force});
  if(!profile)return false;
  s.learner_profile=JSON.stringify(profile);
  return true;
}
/* the brief: making a new one clears the note's tools and card progress, so ask first (only if there is something to lose).
   Then the setup (prefilled with this note's choices) so a new brief can be written in a different style. */
async function regenBriefSafely(force){
  const s=state.session;
  if(!s||state.briefRunning===s.id)return false;
  if(s.brief){
    const hasTools=Object.values(s.assets||{}).some(Boolean);
    const cards=(state.fx?.rows)||(await ST.Stats.cards(s.id));
    if(hasTools||cards.length){
      const yes=await askConfirm({title:T('app.cf_brief_h'),body:T('app.cf_brief_b'),note:cards.length?T('app.cf_brief_note'):'',ok:T('app.cf_brief_ok')});
      if(!yes||state.session!==s){state.afterBrief=null;return false}
    }
  }
  if(!(await briefSetup(force===true||!!s.brief))||state.session!==s){state.afterBrief=null;return false}
  generateBrief();
  return true;
}
/* flashcards: a new deck drops the saved due / mastered levels of the old one */
async function regenFlashSafely(){
  const s=state.session;
  const cards=(state.fx?.rows)||(await ST.Stats.cards(s.id));
  if(cards.length&&!(await askConfirm({title:T('app.cf_flash_h'),body:T('app.cf_flash_b'),note:T('app.cf_flash_note'),ok:T('app.cf_flash_ok')})))return false;
  return state.session===s;
}

/* ── phones, Learn: the tool sheet (the same tiles as the Tools view). Focus stays inside; Esc closes */
let toolSheetOpener=null;
function toolSheetOpen(){const s=$('#ws-toolsheet');return !!s&&!s.hidden&&!s.dataset.closing}
function openToolSheet(from){
  const sheet=$('#ws-toolsheet'),scrim=$('#ws-toolsheet-scrim');
  if(!sheet||toolSheetOpen())return;
  if(accountOpen())closeAccount(false);
  toolSheetOpener=from||document.activeElement;
  delete sheet.dataset.closing;
  sheet.inert=false;
  sheet.hidden=false;
  scrim.hidden=false;
  $('#ws-switch-btn')?.setAttribute('aria-expanded','true');
  renderTools();
  ($('.ws-tile[aria-current="true"]',sheet)||$('.ws-tile',sheet))?.focus({preventScroll:true});
  MO.present(sheet,scrim);
}
function closeToolSheet(focusBack=true,instant){
  const sheet=$('#ws-toolsheet'),scrim=$('#ws-toolsheet-scrim');
  if(!sheet||sheet.hidden||sheet.dataset.closing)return;
  $('#ws-switch-btn')?.setAttribute('aria-expanded','false');
  if(focusBack){
    const back=toolSheetOpener&&document.contains(toolSheetOpener)&&toolSheetOpener.getClientRects().length?toolSheetOpener:$('#ws-switch-btn');
    if(back?.getClientRects().length)back.focus();
  }
  const done=()=>{delete sheet.dataset.closing;sheet.hidden=true;scrim.hidden=true;sheet.style.transform=''};
  if(instant){done();return}
  sheet.dataset.closing='1';
  MO.dismiss(sheet,scrim,done);
}
function toolSheetKeys(e){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeToolSheet(true);return}
  if(e.key!=='Tab')return;
  const sheet=$('#ws-toolsheet'),items=$$('#ws-toolsheet button').filter(el=>!el.disabled&&el.getClientRects().length);
  if(!items.length)return;
  const first=items[0],last=items[items.length-1],at=document.activeElement;
  if(e.shiftKey&&(at===first||!sheet.contains(at))){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&(at===last||!sheet.contains(at))){e.preventDefault();first.focus()}
}
function wireToolSheet(){
  const sheet=$('#ws-toolsheet');
  if(!sheet)return;
  $('#ws-switch-btn').onclick=e=>toolSheetOpen()?closeToolSheet(true):openToolSheet(e.currentTarget);
  $('#ws-toolsheet-close').onclick=()=>closeToolSheet(true);
  $('#ws-toolsheet-scrim').onclick=()=>closeToolSheet(true);
  sheet.addEventListener('keydown',toolSheetKeys);
  sheet.addEventListener('click',e=>{
    const b=e.target.closest('[data-tool]');
    if(!b)return;
    if(TOOL[b.dataset.tool]?.badge==='soon'){openTool(b.dataset.tool);return}
    closeToolSheet(true);
    openTool(b.dataset.tool);
  });
  MO.sheet(sheet,{
    enabled:()=>phone()&&toolSheetOpen(),
    scroller:()=>sheet,
    handle:'.sheet-grab, .ws-addsheet__head',
    scrim:$('#ws-toolsheet-scrim'),
    close:()=>closeToolSheet(true,true)
  });
}

/* ── add sources: a dialog with three big choices (a bottom sheet on phones). Focus stays inside; Esc closes */
let addOpener=null;
function addOpen(){const s=$('#ws-add');return !!s&&!s.hidden&&!s.dataset.closing}
function openAdd(step='pick',from){
  const sheet=$('#ws-add'),scrim=$('#ws-add-scrim');
  if(!sheet)return;
  if(accountOpen())closeAccount(false);
  if(addOpen()){addStep(step);return}
  addOpener=from||document.activeElement;
  delete sheet.dataset.closing;
  sheet.inert=false;
  sheet.hidden=false;
  scrim.hidden=false;
  $('#ws-add-open')?.setAttribute('aria-expanded','true');
  addStep(step);
  MO.present(sheet,scrim);
}
function addStep(step,back){
  const sheet=$('#ws-add');
  if(!sheet)return;
  const was=sheet.dataset.step;
  $$('.ws-addsheet__step',sheet).forEach(s=>s.hidden=s.dataset.step!==step);
  $('#ws-add-back').hidden=step==='pick';
  const h=$('#ws-add-h'),opt=step==='pick'?null:$(`.ws-opt[data-opt="${step}"]`,sheet);
  h.textContent=opt?.dataset.title||h.dataset.default;
  sheet.dataset.step=step;
  const target=step==='paste'?$('#ws-paste'):step==='yt'?$('#ws-yt'):(back&&was&&$(`.ws-opt[data-opt="${was}"]`,sheet))||$('.ws-opt',sheet);
  target?.focus({preventScroll:true});
}
function closeAdd(focusBack=true,instant){
  const sheet=$('#ws-add'),scrim=$('#ws-add-scrim');
  if(!sheet||sheet.hidden||sheet.dataset.closing)return;
  $('#ws-add-open')?.setAttribute('aria-expanded','false');
  if(focusBack){
    const back=addOpener&&document.contains(addOpener)&&addOpener.getClientRects().length?addOpener:$('#ws-add-open');
    if(back?.getClientRects().length)back.focus();
  }
  const done=()=>{delete sheet.dataset.closing;sheet.hidden=true;scrim.hidden=true;sheet.style.transform=''};
  if(instant){done();return}
  sheet.dataset.closing='1';
  MO.dismiss(sheet,scrim,done);
}
function addKeys(e){
  if(e.key==='Escape'){
    e.preventDefault();e.stopPropagation();
    closeAdd(true);
    return;
  }
  if(e.key!=='Tab')return;
  const items=$$('#ws-add button, #ws-add input:not([type="file"]), #ws-add textarea').filter(el=>!el.disabled&&el.getClientRects().length);
  if(!items.length)return;
  const first=items[0],last=items[items.length-1],at=document.activeElement;
  if(e.shiftKey&&(at===first||!$('#ws-add').contains(at))){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&(at===last||!$('#ws-add').contains(at))){e.preventDefault();first.focus()}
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
  // a reply cut off by leaving the page has no id: never remember "undefined" as the open note
  if(state.session.id)localStorage.setItem('edusion.session',state.session.id);
}

async function createNewNote(){
  const buttons=[$('#ws-new-note'),$('#ws-history-new-btn'),$('#ws-strip-new')].filter(Boolean);
  buttons.forEach(b=>b.disabled=true);
  try{
    const session=await api('/sessions',{method:'POST',body:'{}'});
    state.session={...session,sources:[],assets:{},chat:[],brief:null};
    state.tab='brief';
    state.qz=null;
    state.fx=null;
    syncRunning();
    state.mapScale=1;
    localStorage.setItem('edusion.session',session.id);
    genStopAll();
    $('#brief-host').innerHTML='';
    resetAssetHosts();
    $('#ch-log').innerHTML='';
    state.viewFor=session.id;
    setPhase('zero');
    setMview('learn');
    toast(T('app.new_ready'));
    /* the server may hand back the empty note this person already had (it never makes a second one) */
    state.sessions=state.sessions.filter(s=>s.id!==session.id);
    state.sessions.unshift({id:session.id,title:session.title,updated_at:session.updated_at,empty:true});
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
    const data=await api('/sources/upload',{method:'POST',body:form});
    // 202 + ocr: the PDF has scanned pages for this browser to read
    if(data?.ocr){
      const i=state.session.sources.indexOf(temp);
      if(i>=0)state.session.sources[i]=data.source;
      await readScannedPages(data.source,file,data.ocr);
    }else toast(T('app.extracted',{name:file.name}));
  }catch(e){
    toast(e.message,'err');
  }finally{
    await refresh();
  }
}

/* Scanned PDF pages: OCR here with tesseract.js (pdf-ocr.js). Pages it reads badly that look like
   Latin script, or every page when the engine can't start, go one by one to the server's vision
   model (rate limit: 30 a minute). Blurred Devanagari is not sent: in tests the vision model
   invented text for it, so such a page is reported as unreadable instead. */
async function readScannedPages(source,file,ocr){
  const id=source.id;
  const progress=(text,n,total)=>{state.ocr[id]={text,n,total};renderRail()};
  let lastSaid=0;
  const say=(m,force)=>{const now=Date.now();if(force||now-lastSaid>5000){lastSaid=now;announce(m)}};
  progress(T('app.ocr_preparing'),0,ocr.pages.length);
  say(T('app.ocr_keep_open',{name:file.name}),true);
  let mod=null,results=[],engineFailed=false;
  try{
    mod=await import('/static/pdf-ocr.js'+ASSET_V);
    ({results}=await mod.ocrPages(file,ocr.pages,ocr.langs,({n,total})=>{const m=T('app.ocr_page',{n,total});progress(m,n-1,total);say(m,n===1)}));
  }catch(e){
    console.warn('browser OCR unavailable',e);
    engineFailed=true;
  }
  const low=mod?mod.LOW_CONFIDENCE:45;
  const byPage=new Map(results.map(r=>[r.page,r]));
  const vision=engineFailed?ocr.pages.slice():results.filter(r=>r.confidence<low&&r.text.length>=20&&mod.scriptOf(r.text)==='latin').map(r=>r.page);
  let usedVision=false;
  if(vision.length){
    try{
      mod=mod||await import('/static/pdf-ocr.js'+ASSET_V);
      const doc=await mod.openPdf(file);
      for(let i=0;i<vision.length;i++){
        const page=vision[i],m=T('app.ocr_page',{n:i+1,total:vision.length});
        progress(m,i,vision.length);say(m,i===0);
        const form=new FormData();
        form.append('page',String(page));
        form.append('image',await mod.pageJpeg(doc,page),'page.jpg');
        const started=Date.now();
        try{
          const r=await api(`/sources/${encodeURIComponent(id)}/ocr/page`,{method:'POST',body:form});
          if(r?.text){byPage.set(page,{page,text:r.text,confidence:100});usedVision=true}
        }catch(e){
          if(e.status===503||e.status===401||e.status===404||e.status===409)break; // no plan, signed out, source gone
        }
        if(i<vision.length-1)await sleep(Math.max(0,2100-(Date.now()-started)));
      }
      mod.closePdf(doc);
    }catch(e){console.warn('vision fallback failed',e)}
  }
  const pages=[...byPage.values()].filter(r=>r.text&&r.confidence>=low).map(r=>({page:r.page,text:r.text}));
  const unclear=[...byPage.values()].filter(r=>r.text.length>=20&&r.confidence<low).map(r=>r.page);
  progress(T('app.ocr_saving'),ocr.pages.length,ocr.pages.length);
  try{
    await api(`/sources/${encodeURIComponent(id)}/ocr`,{method:'POST',body:JSON.stringify({
      pages,unreadable:ocr.pages.filter(p=>!pages.some(x=>x.page===p)),
      engine:usedVision?(engineFailed?'vision':'mixed'):'tesseract',failed:engineFailed&&!pages.length
    })});
    toast(T('app.extracted',{name:file.name}));
    announce(T('app.extracted',{name:file.name}));
    if(unclear.length)toast(T('app.ocr_unclear',{pages:unclear.map(n=>I18N.num(n)).join(', ')}),'warn');
  }finally{
    delete state.ocr[id];
  }
}

const kind=name=>/\.pdf$/i.test(name)?'pdf':/\.(png|jpe?g|webp)$/i.test(name)?'image':/\.docx$/i.test(name)?'docx':'text';

async function addText(){
  const input=$('#ws-paste'),text=input.value.trim();
  if(text.length<40){
    toast(T('app.paste_min'),'warn');
    input.focus();
    return false;
  }
  setBusy('#ws-paste-add',true);
  let ok=false;
  try{
    await api('/sources/text',{method:'POST',body:JSON.stringify({sessionId:state.session.id,text})});
    input.value='';
    toast(T('app.text_added'));
    ok=true;
    await refresh();
  }catch(e){
    toast(e.message,'err');
  }finally{
    setBusy('#ws-paste-add',false);
    if(!ok&&lostFocus())input.focus();
  }
  return ok;
}

async function addYoutube(){
  const input=$('#ws-yt'),err=$('#ws-yt-err'),url=input.value.trim();
  err.textContent='';
  input.removeAttribute('aria-invalid');
  setBusy('#ws-yt-add',true);
  const temp={id:'temp-'+crypto.randomUUID(),type:'youtube',name:T('app.yt_video'),status:'processing',metadata:{}};
  state.session.sources.push(temp);
  renderRail();
  let failed=false;
  try{
    await api('/sources/youtube',{method:'POST',body:JSON.stringify({sessionId:state.session.id,url})});
    input.value='';
    toast(T('app.transcript_ok'));
  }catch(e){
    failed=true;
    err.textContent=e.message;
    input.setAttribute('aria-invalid','true');
    toast(e.message,'err');
  }finally{
    setBusy('#ws-yt-add',false);
    await refresh();
    if(failed&&lostFocus())input.focus();
  }
  return !failed;
}

function setBusy(selector,on){
  const el=$(selector);
  if(el)el.disabled=on;
}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Bounded client retry for a busy/unavailable AI service: at most 2 more tries (~4 s, then ~10 s,
   jittered). The server already retried briefly; after this the error shows with a Retry button. */
async function withBusyRetry(fn,onWait){
  for(let attempt=0;;attempt++){
    try{return await fn()}
    catch(e){
      if(attempt>=2||!e.retryable||![429,502,503,504].includes(e.status))throw e;
      const ms=Math.round([4000,10000][attempt]*(0.8+Math.random()*0.4));
      onWait?.(Math.ceil(ms/1000));
      await sleep(ms);
    }
  }
}

/* ── Generation progress: a calm "thinking" card for every AI generation (brief, flashcards, quiz,
   report, mind map). Tool emoji + title, the Edusion mark with a shimmering "Thinking · 12s", a step
   list per tool, a preview skeleton shaped like the result and a rotating study tip.
   Real signals drive it where they exist (the brief job's parts, the source names). Otherwise steps
   advance on a schedule that slows down, and the LAST step only completes when the result arrives.
   No percentages. Screen readers hear step changes and completion through #ws-status (announce),
   never the timer. Each tool has its own run, so several can generate at once. */
const GEN={
  brief:{emo:'open-book',h:'app.gen_brief_h',steps:['app.gen_b1','app.gen_b2','app.gen_b3','app.gen_b4','app.gen_b5','app.gen_b6'],dwell:[5,6,7,9,12]},
  flashcards:{emo:'card-index',h:'app.gen_flash_h',steps:['app.gen_f1','app.gen_f2','app.gen_f3','app.gen_f4'],dwell:[4,6,9]},
  quiz:{emo:'target',h:'app.gen_quiz_h',steps:['app.gen_q1','app.gen_q2','app.gen_q3','app.gen_q4'],dwell:[4,6,9]},
  report:{emo:'bookmark-tabs',h:'app.gen_report_h',steps:['app.gen_r1','app.gen_r2','app.gen_r3','app.gen_r4'],dwell:[4,7,10]},
  mindmap:{emo:'brain',h:'app.gen_map_h',steps:['app.gen_m1','app.gen_m2','app.gen_m3','app.gen_m4'],dwell:[4,6,9]}
};
const GEN_TIPS=6,GEN_SLOW_S=25;
/* study tool tile id for each generated thing */
const GEN_TILE={brief:'brief',...Object.fromEntries(TOOLS.filter(t=>t.asset).map(t=>[t.asset,t.id]))};
/* preview skeletons, shaped like the result (decoration only) */
const genLines=(n,cls='')=>Array.from({length:n},(_,i)=>`<i class="gsk-l${cls}" style="--i:${i}"></i>`).join('');
const GEN_SK={
  brief:`<div class="gsk gsk--brief"><i class="gsk-l gsk-h" style="--i:0"></i>${genLines(2)}<i class="gsk-l gsk-sub" style="--i:3"></i>${genLines(2)}</div>`,
  flashcards:'<div class="gsk gsk--flash"><i class="gsk-card" style="--i:0"></i><i class="gsk-card" style="--i:1"></i><i class="gsk-card" style="--i:2"><b></b><b></b></i></div>',
  quiz:`<div class="gsk gsk--quiz"><i class="gsk-l gsk-h" style="--i:0"></i>${[1,2,3,4].map(i=>`<i class="gsk-pill" style="--i:${i}"><b></b></i>`).join('')}</div>`,
  report:`<div class="gsk gsk--report">${[0,1,2].map(i=>`<i class="gsk-sec" style="--i:${i}"><b class="gsk-h"></b><b></b><b></b></i>`).join('')}</div>`,
  mindmap:(()=>{
    const ends=[[34,20],[24,60],[34,100],[206,20],[216,60],[206,100]];
    const paths=ends.map(([x,y],i)=>`<path pathLength="100" style="--i:${i}" d="M120 60 C ${x<120?95:145} 60, ${x<120?x+30:x-30} ${y}, ${x} ${y}"/>`).join('');
    const dots=ends.map(([x,y],i)=>`<rect class="gsk-node" style="--i:${i}" x="${x-(x<120?22:0)}" y="${y-7}" width="22" height="14" rx="7"/>`).join('');
    return `<svg class="gsk gsk--map" viewBox="0 0 240 120" aria-hidden="true" focusable="false"><g class="gsk-edges">${paths}</g>${dots}<rect class="gsk-root" x="94" y="48" width="52" height="24" rx="12"/></svg>`;
  })()
};
const genMark=()=>$('#gen-mark')?.innerHTML||'';
const genTime=s=>s<60?T('app.gen_secs',{n:s}):T('app.gen_mins',{m:Math.floor(s/60),s:String(s%60).padStart(2,'0')});
/* long file names: keep the start and the extension ("Rosabella_Mechani…ok.pdf") */
const midTrim=(v,max=34)=>{const s=String(v||'');return s.length<=max?s:s.slice(0,max-11)+'…'+s.slice(-10)};
/* a source's size in words people use: pages, duration, words or kB */
function srcDetail(s){
  const meta=s.metadata||{};
  return meta.duration||meta.pages&&T('app.pages',{count:Number(meta.pages)})||meta.words&&T('app.words',{count:Number(meta.words)})||meta.size&&T('app.kb',{count:Math.max(1,Math.round(meta.size/1024))})||'';
}
const srcLine=s=>{const d=srcDetail(s);return midTrim(nameOf(s.name))+(d?' · '+d:'')};
const genRuns=new Map(); // kind -> run
const genOn=kind=>{const r=genRuns.get(kind);return !!r&&r.state==='run'};

function genStart(kind,host,{count=1}={}){
  genRuns.get(kind)?.stop();
  const g=GEN[kind],n=g.steps.length,labels=g.steps.map(k=>T(k,{count}));
  const tip0=Math.floor(Math.random()*GEN_TIPS);
  host.innerHTML=`<div class="gen" data-kind="${kind}" data-state="run">`+
    `<div class="gen__top"><span class="gen__emo">${emo(g.emo,30)}</span><div class="gen__hd">`+
      `<h3 class="gen__h" tabindex="-1"${kind==='brief'?' id="ws-working-title"':''}>${esc(T(g.h))}</h3>`+
      `<p class="gen__status"><span class="gen__mark">${genMark()}</span><span class="gen__label">${esc(T('app.gen_thinking'))}</span><span class="gen__time" aria-hidden="true"></span></p>`+
    `</div></div>`+
    `<ol class="gen__steps">${labels.map(l=>`<li class="gen-step" data-s="todo"><span class="gen-step__ic" aria-hidden="true"></span><span class="gen-step__b"><span class="gen-step__t">${esc(l)}</span><span class="gen-step__d"></span></span></li>`).join('')}</ol>`+
    `<p class="gen__slow" hidden></p>`+
    `<div class="gen__fail" hidden></div>`+
    `<div class="gen__pv" aria-hidden="true">${GEN_SK[kind]||GEN_SK.brief}</div>`+
    `<p class="gen__tip"><span class="gen__tip-k">${emo('bulb',16)}${esc(T('app.gen_tip_label'))}</span><span class="gen__tip-t">${esc(T('app.gen_tip_'+(tip0+1)))}</span></p>`+
  `</div>`;
  const el=host.firstElementChild,items=$$('.gen-step',el),timeEl=$('.gen__time',el),slow=$('.gen__slow',el);
  const run={kind,el,host,state:'run',i:-1,cap:n-1,t0:Date.now(),timers:new Set(),names:null,nameAt:0,note:''};
  const later=(fn,ms)=>{const t=setTimeout(()=>{run.timers.delete(t);fn()},ms);run.timers.add(t);return t};
  const secs=()=>Math.max(0,Math.round((Date.now()-run.t0)/1000));
  const visible=()=>!!el.isConnected&&el.offsetParent!==null;
  let dwellT=0,tip=tip0;
  const setDetail=(i,text)=>{const d=items[i]&&$('.gen-step__d',items[i]);if(d&&d.textContent!==text)d.textContent=text||''};
  run.go=(i,detail)=>{
    if(run.state!=='run')return;
    i=Math.min(Math.max(i,0),n-1);
    if(i>run.i){
      items.forEach((li,k)=>{
        const s=k<i?'done':k===i?'active':'todo';
        if(li.dataset.s!==s)li.dataset.s=s;
        if(k===i)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');
        if(k<i&&k>run.i-1&&k===0&&run.names)setDetail(0,run.names.length>1?T("app.sources_count",{count:run.names.length}):run.names[0]);
        else if(k<i&&k!==0)setDetail(k,"");
      });
      run.i=i;
      if(visible()&&!run.quiet)announce(T('app.gen_step_sr',{n:i+1,total:n,step:labels[i]}));
      schedule();
    }
    if(detail!==undefined)setDetail(run.i,detail);
  };
  /* no real signal: the next step after a dwell that grows (±15%); never past the cap or into the last step's completion */
  function schedule(){
    clearTimeout(dwellT);run.timers.delete(dwellT);
    if(run.i>=run.cap||run.i>=n-1)return;
    const base=g.dwell[Math.min(run.i,g.dwell.length-1)]*1000;
    dwellT=later(()=>run.go(run.i+1),base*(0.85+Math.random()*0.3));
  }
  run.setCap=c=>{run.cap=Math.min(Math.max(c,run.i),n-1);schedule()};
  /* the reading step names each source in turn (real names, real page counts) */
  run.cycle=list=>{
    run.names=list&&list.length?list:null;run.nameAt=0;
    if(run.names&&run.i===0)setDetail(0,run.names[0]);
  };
  run.say=text=>{run.note=text||'';slow.textContent=run.note||T('app.gen_slow');slow.hidden=!run.note&&secs()<GEN_SLOW_S};
  const tick=()=>{
    if(run.state!=='run')return;
    const s=secs();
    timeEl.textContent=' · '+genTime(s);
    if(s>=GEN_SLOW_S&&slow.hidden){slow.textContent=run.note||T('app.gen_slow');slow.hidden=false}
    if(run.names&&run.i===0&&s>0&&s%3===0){run.nameAt=(run.nameAt+1)%run.names.length;setDetail(0,run.names[run.nameAt])}
    if(s>0&&s%6===0&&!reduced()){
      const t=$('.gen__tip-t',el);tip=(tip+1)%GEN_TIPS;
      t.classList.add('is-out');
      later(()=>{t.textContent=T('app.gen_tip_'+(tip+1));t.classList.remove('is-out')},320);
    }
    later(tick,1000-((Date.now()-run.t0)%1000));
  };
  run.stop=()=>{
    run.timers.forEach(clearTimeout);run.timers.clear();
    if(run.state==='run')run.state='stopped';
    if(genRuns.get(kind)===run){genRuns.delete(kind);renderTools()}
  };
  /* the real result is here: tick the rest (a quick cascade), "Done in 34s", then fade out */
  run.finish=(message)=>new Promise(resolve=>{
    if(run.state!=='run'){resolve();return}
    const s=secs();
    run.timers.forEach(clearTimeout);run.timers.clear();
    run.state='done';el.dataset.state='done';
    if(genRuns.get(kind)===run)genRuns.delete(kind);
    renderTools();
    const calm=reduced(),start=Math.max(run.i,0);
    items.forEach((li,k)=>{
      li.removeAttribute('aria-current');
      if(li.dataset.s==='done')return;
      if(calm)li.dataset.s='done';else setTimeout(()=>{li.dataset.s='done'},(k-start)*110);
    });
    $('.gen__label',el).textContent=T('app.gen_done',{time:genTime(Math.max(1,s))});
    timeEl.textContent='';slow.hidden=true;
    announce([message,T('app.gen_done',{time:genTime(Math.max(1,s))})].filter(Boolean).join(' '));
    const hold=calm?450:(n-start)*110+650;
    setTimeout(()=>{
      if(calm){resolve();return}
      el.classList.add('is-out');
      setTimeout(resolve,200);
    },hold);
  });
  /* failure: keep the steps as they were (the one that stopped is marked), show the message and actions */
  run.fail=(message,actions)=>{
    const s=secs();
    run.timers.forEach(clearTimeout);run.timers.clear();
    run.state='failed';el.dataset.state='failed';
    if(genRuns.get(kind)===run)genRuns.delete(kind);
    const cur=items[Math.max(run.i,0)];if(cur){cur.dataset.s='fail';cur.removeAttribute('aria-current')}
    $('.gen__label',el).textContent=T('app.gen_stopped',{time:genTime(Math.max(1,s))});
    timeEl.textContent='';slow.hidden=true;
    const box=$('.gen__fail',el);
    box.innerHTML=`<p class="gen__fail-msg">${ic('circle-alert',18)}<span>${esc(message)}</span></p>${actions||''}`;
    box.hidden=false;
    renderTools();
  };
  genRuns.set(kind,run);
  run.quiet=true;run.go(0);run.quiet=false;
  tick();
  renderTools();
  return run;
}
/* the result just replaced the card: let it fade in (a cross-fade with the card's fade-out) */
function genReveal(host){
  if(!host||reduced())return;
  host.classList.remove('gen-reveal');host.offsetWidth;host.classList.add('gen-reveal');
  setTimeout(()=>host.classList.remove('gen-reveal'),600);
}
function genStopAll(){
  [...genRuns.values()].forEach(r=>r.stop());
  Object.keys(TOOL_BY_ASSET).forEach(type=>{const h=assetHost(type);if(h&&h.querySelector('.gen'))h.innerHTML=zeroHTML(type)});
}

/* brief job progress (real signal): reading the parts of a long source, then writing */
function briefProgress(job){
  const run=genRuns.get('brief');
  if(!run||!job)return;
  if(job.phase==='reading'&&job.total>0){
    run.cycle(null);
    run.setCap(run.i); // the parts are the progress now; no timed steps while reading
    run.go(Math.max(run.i,0),T('app.gen_part',{n:Math.min(job.done+1,job.total),total:job.total}));
  }else if(job.phase==='writing'){
    run.setCap(GEN.brief.steps.length-1);
    run.go(Math.max(run.i,3));
  }
}

function showBriefFailure(message){
  const panel=$('#ws-working'),run=genRuns.get('brief');
  panel.setAttribute('aria-busy','false');
  const actions=`<p class="gen__note">${esc(T('app.progress_kept'))}</p><div class="gen__acts"><button class="btn btn--sm" type="button" id="ws-fail-retry">${ic('rotate-cw',15)}<span>${esc(T('app.retry'))}</span></button><button class="ghost-btn" type="button" id="ws-fail-back">${esc(T('app.back'))}</button></div>`;
  if(run){
    run.fail(message,actions);
    const h=$('#ws-working-title');if(h)h.textContent=T('app.brief_failed_h');
  }
  $('#ws-fail-retry')?.focus();
  announce(`${T('app.brief_failed_h')}. ${message}`);
}

/* The brief is a server-side job: each request does one bounded step (reads up to 2 parts of a long
   source, or writes the brief). `resume` = continue a job that was already running (page reload). */
async function generateBrief(resume=false){
  const sid=state.session.id;
  if(state.briefRunning===sid)return;
  const hadFocus=document.activeElement===$('#ws-gen')||document.activeElement===$('#ws-fail-retry');
  state.briefRunning=sid;
  setPhase('working');
  $('#ws-working').setAttribute('aria-busy','true');
  const ready=(state.session.sources||[]).filter(s=>s.status==='completed');
  const run=genStart('brief',$('#ws-gen-host'),{count:Math.max(1,ready.length)});
  window.EdusionSetup?.decorate(run.el,state.session.learner_profile); // "Writing it like a teacher, exam-focused"
  run.cycle(ready.map(srcLine));
  // the button disables itself while working; keep keyboard focus somewhere sensible
  if(hadFocus)$('#ws-working-title').focus();
  announce(T(resume===true?'app.resuming_brief':'app.creating_announce'));
  const step=path=>withBusyRetry(()=>api(path,{method:'POST',body:'{}'}),seconds=>{
    if(state.session?.id!==sid)return;
    const m=T('app.ai_busy_retry',{seconds});
    run.say(m);
    announce(m);
  });
  try{
    if(resume===true&&state.session.briefJob)briefProgress(state.session.briefJob);
    let data=await step(`/sessions/${sid}/process`);
    // hard caps so this can never spin: each step reads 2 parts, so parts/2 + 6 steps is plenty
    let steps=0,waits=0;
    while(!data.brief){
      if(state.session?.id!==sid){run.stop();return} // switched session: the job resumes when they come back
      const job=data.job||{};
      briefProgress(job);
      if(job.busy){
        // another tab or an earlier request is working on this job right now
        if(++waits>60)throw new Error(T('err.generic'));
        await sleep(4000);
      }else if(++steps>Math.ceil((job.total||0)/2)+6)throw new Error(T('err.generic'));
      data=await step(`/sessions/${sid}/process/continue`);
    }
    if(state.session?.id!==sid){run.stop();return}
    briefProgress(data.job);
    await run.finish();
    if(state.session?.id!==sid)return;
    state.session.briefJob=null;
    state.session.brief=data.brief;
    state.session.briefLanguage=data.briefLanguage||I18N.lang;
    state.session.title=data.brief.subject;
    state.session.assets={};
    renderBrief();
    setPhase('ready');
    showTab('brief',false);
    genReveal($('#brief-host'));
    updateSessionInList(state.session);
    toast(T('app.brief_ready'));
    if(hadFocus||lostFocus())$('#brief-h')?.focus();
    /* the brief was started from another study tool's tile: open that tool now */
    const next=state.afterBrief;state.afterBrief=null;
    if(next&&next!=='brief')showTab(next);
  }catch(e){
    state.afterBrief=null;
    if(state.session?.id!==sid){run.stop();return}
    showBriefFailure(e.message);
  }finally{
    if(state.briefRunning===sid)state.briefRunning=null;
  }
}

function leaveBriefFailure(){
  setPhase(state.session.brief?'ready':'zero');
  if(lostFocus())$('#ws-gen').disabled?$('#ws-sources-h').focus():$('#ws-gen').focus();
}

async function ensureAsset(type,force=false){
  if(!force&&state.session.assets?.[type])return state.session.assets[type];
  if(state.loading.has(type))return null;
  state.loading.add(type);
  const sid=state.session.id;
  const host=assetHost(type);
  const run=host?genStart(type,host):null;
  host?.setAttribute('aria-busy','true');
  announce(T(force?'app.regenerating_x':'app.generating_x',{asset:ASSET_LABEL[type]||type}));
  try{
    const data=await withBusyRetry(()=>api(`/sessions/${sid}/${type}${force?'?regenerate=true':''}`,{method:'POST',body:'{}'}),seconds=>{
      const m=T('app.ai_busy_retry',{seconds});
      run?.say(m);
      announce(m);
    });
    if(state.session?.id!==sid){run?.stop();return null} // switched notes meanwhile: this result belongs to the other one
    state.session.assets=state.session.assets||{};
    state.session.assets[type]=data[type];
    const ready=T('app.x_ready',{asset:ASSET_LABEL[type]||type});
    if(run)await run.finish(ready);else announce(ready);
    if(state.session?.id!==sid)return null;
    genReveal(host);
    return data[type];
  }catch(e){
    if(state.session?.id!==sid){run?.stop();return null}
    toast(e.message,'err');
    const retry=`<div class="gen__acts"><button class="btn btn--sm" type="button" data-retry="${type}">${ic('rotate-cw',15)}<span>${esc(T('app.retry'))}</span></button></div>`;
    if(run&&run.el.isConnected)run.fail(e.message,retry);
    else if(host)host.innerHTML=`<div class="ws-zero"><p>${esc(e.message)}</p><button class="ghost-btn" type="button" data-retry="${type}">${esc(T('app.retry'))}</button></div>`;
    return null;
  }finally{
    state.loading.delete(type);
    host?.removeAttribute('aria-busy');
    renderTools();
  }
}

async function regenerateAsset(type){
  const asset=await ensureAsset(type,true);
  if(!asset){if(lostFocus())$(`[data-retry="${type}"]`)?.focus();return}
  if(type==='flashcards'){
    state.fx=null;
    renderFlash(asset);
  }else if(type==='quiz'){
    state.qz=null;
    renderQuiz(asset);
  }else if(type==='report')renderReport(asset);
  else if(type==='mindmap'){
    state.mapScale=1;
    renderMap(asset);
  }
  toast(T('app.x_regenerated',{asset:ASSET_LABEL[type]||type}));
  if(lostFocus())$(`[data-regenerate="${type}"]`)?.focus();
}

/* how each tool draws its content once loaded (brief: renderBrief, when the brief arrives).
   A tool with an asset gets it here (generated on first open); one without is called with nothing. */
const TOOL_RENDER={flash:renderFlash,quiz:renderQuiz,report:renderReport,map:renderMap,chat:()=>renderChat()};
const TAB_ORDER=TOOLS.map(t=>t.id);
async function showTab(id,load=true){
  if(!TOOL[id]||TOOL[id].badge==='soon')id='brief';
  const prev=state.tab,dir=TAB_ORDER.indexOf(id)>TAB_ORDER.indexOf(prev)?'fwd':'back';
  const was=$('[data-panel-state="ready"][data-on]');
  const swap=()=>{
    state.tab=id;
    syncRunning();
    // inside a View Transition the panel must not also run its CSS entrance (it would replay afterwards)
    const vt=document.documentElement.classList.contains('vt-run');
    $$('[data-panel-state="ready"]').forEach(p=>{p.removeAttribute('data-on');p.style.animation=vt?'none':''});
    $(`#panel-${id}`)?.setAttribute('data-on','');
    $('.ws-panels').dataset.dir=load?dir:'';
    saveView();
    renderTools();
  };
  // a real switch between two study views slides with the direction of travel (View Transitions, else CSS)
  if(load&&was&&prev!==id&&state.phase==='ready'){
    const t=MO.viewTransition(swap,dir);
    if(t)await t.updateCallbackDone.catch(()=>{});
  }else swap();
  if(!load)return;
  const tool=TOOL[id],render=TOOL_RENDER[id];
  if(tool.asset){const data=await ensureAsset(tool.asset);if(data&&render)render(data)}
  else if(render)render();
}

/* ── Quiz and Flashcards: a lesson flow with rewards. The rules and the shared pieces (sounds, haptics,
   celebration, XP/streak pill, score ring, results screen) live in study.js (window.EdusionStudy). */
const ST=window.EdusionStudy;
let statsAsked=false;
function ensureStats(){if(!statsAsked){statsAsked=true;ST.Stats.load()}}
const countMeta=(text,id)=>`<span class="tool-bar__count"${id?` id="${id}"`:''}>${esc(text)}</span>`;
/* the 🔥 "3 in a row!" chip; pops when the combo grows */

/* "+12 XP" floating next to the counter */
function xpFloat(host,gain,combo){
  const meta=$('.tool-bar__meta',host);
  if(!meta||!gain)return;
  const t=`+${I18N.num(gain)} XP`+(combo>=ST.FLASH_COMBO?` · ${T('app.combo',{n:combo})}`:'');
  meta.insertAdjacentHTML('beforeend',`<span class="st-gain" aria-hidden="true">${esc(t)}</span>`);
  const el=meta.lastElementChild;
  setTimeout(()=>el.remove(),1600);
}
/* while a quiz or a flashcard run is on screen, the "Ask about the sources" bar steps aside */
function syncRunning(){
  const on=(state.tab==='quiz'&&state.qz&&!state.qz.done)||(state.tab==='flash'&&state.fx?.phase==='run');
  document.documentElement.classList.toggle('st-running',!!on);
}
/* the new card / question slides in on a spring (nothing under reduced motion) */
function enter(el,from=40){
  if(!el||MO.reduced()||!el.animate)return;
  el.animate([{transform:`translate3d(${from}px,0,0)`,opacity:0},{transform:'none',opacity:1}],{duration:480,easing:MO.ease('spring')});
}
/* record a finished run: XP + daily streak (the results screen fills in the streak line when it lands) */
async function saveRun(kind,payload){
  try{await ST.Stats.finish({kind,sessionId:state.session.id,...payload});ST.paintStreak();return true}
  catch{$$('[data-st-streak]').forEach(p=>{p.textContent=T('app.save_failed')});return false}
}

/* ---- quiz */
const PRAISE_N=6;
function newQuiz(questions,shuffled){
  const n=questions.length,idx=[...Array(n).keys()];
  state.qz={src:questions,run:ST.quizRun(n,shuffled?ST.shuffle(idx):null),
    perm:questions.map(q=>{const o=q.choices.map((_,i)=>i);return shuffled?ST.shuffle(o):o}),
    phase:'answer',sel:null,picked:{},fixed:{},done:false,saved:false,seconds:0};
}
function renderQuiz(questions){
  ensureStats();
  if(!state.qz||state.qz.src!==questions)newQuiz(questions,false);
  const z=state.qz;
  if(z.done){renderQuizResults();syncRunning();return}
  const run=z.run,it=ST.quizItem(run),q=questions[it.q],al=assetLang(),n=run.n;
  const answered=Object.keys(run.first).length;
  const label=it.retry?T('app.second_try'):T('app.question_n',{n:answered+1,total:n});
  const tb=toolBar(`${countMeta(label,'qz-count')}${ST.pill()}`,{acts:ST.muteBtn(),listen:listenBtn('quiz',T('app.listen_quiz')),regen:regenBtn('quiz',T('app.regen_quiz'))});
  const opts=z.perm[it.q].map((oi,pos)=>`<button class="qz-opt" type="button" role="radio" aria-checked="false" tabindex="${pos===0?0:-1}" data-answer="${oi}" aria-keyshortcuts="${pos+1} ${String.fromCharCode(65+pos)}"><i aria-hidden="true">${String.fromCharCode(65+pos)}</i><span class="qz-opt__t" lang="${al}">${MD.inline(q.choices[oi])}</span></button>`).join('');
  $('#quiz-host').innerHTML=`${tb}${ST.progress(run.pos/run.queue.length*100,T('app.progress_sr',{done:answered,total:n}),'quiz')}<article class="qz-card">${it.retry&&ST.quizRetryStarts(run)?`<p class="st-retry">${esc(T('app.retry_intro'))}</p>`:''}<h3 id="qz-h" tabindex="-1"${q.question.length>90?' class="is-long"':''}><span class="sr-only">${esc(it.retry?T('app.second_try')+':':T('app.question_sr',{n:answered+1,total:n}))} </span><span lang="${al}">${MD.inline(q.question)}</span></h3><div class="qz-opts" role="radiogroup" aria-labelledby="qz-h">${opts}</div><div class="qz-bar" id="qz-bar" data-state="idle"><div class="qz-bar__msg" id="qz-live-fb" role="status" aria-live="polite"></div><button class="btn btn--sm btn-primary qz-bar__go" type="button" id="qz-go" disabled title="${esc(T('app.quiz_keys'))}" aria-keyshortcuts="Enter">${esc(T('app.check'))}</button></div></article>`;
  ST.playProgress($('#quiz-host'));
  stagger($('#quiz-host'),'quiz:'+state.session.id+':'+run.pos+':'+q.question.length,'.qz-opt');
  syncRunning();
}
function quizSelect(btn){
  const z=state.qz;
  if(!z||z.phase!=='answer'||!btn)return;
  $$('#quiz-host [role="radio"]').forEach(b=>{const on=b===btn;b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1});
  z.sel=Number(btn.dataset.answer);
  const go=$('#qz-go');
  if(go)go.disabled=false;
}
function quizCheck(){
  const z=state.qz;
  if(!z||z.phase!=='answer'||z.sel==null)return;
  const it=ST.quizItem(z.run),q=z.src[it.q],ok=z.sel===q.correctIndex,al=assetLang();
  if(!it.retry)z.picked[it.q]=z.sel;
  const res=ST.quizAnswer(z.run,ok);
  if(it.retry&&ok)z.fixed[it.q]=true;
  z.phase='feedback';
  const opts=$$('#quiz-host [data-answer]');
  // aria-disabled (not disabled) so the chosen answer keeps keyboard focus
  opts.forEach(o=>o.setAttribute('aria-disabled','true'));
  $('#quiz-host .qz-opts').dataset.done='';
  const byIdx=i=>opts.find(o=>Number(o.dataset.answer)===i);
  // the letter circle turns into ✓ / ✗; the words are for screen readers only
  const mark=(o,good,text)=>{if(!o)return;o.dataset.state=good?'right':'wrong';o.querySelector('i').innerHTML=ic(good?'check':'x',14);o.insertAdjacentHTML('beforeend',`<span class="sr-only qz-mark" lang="${esc(I18N.lang)}">${esc(text)}</span>`)};
  mark(byIdx(z.sel),ok,T(ok?'app.mark_correct':'app.mark_yours'));
  if(!ok)mark(byIdx(q.correctIndex),true,T('app.mark_right'));
  const letter=String.fromCharCode(65+z.perm[it.q].indexOf(q.correctIndex));
  const details=[res.gain?`+${I18N.num(res.gain)} XP`:'',ok&&res.combo>=ST.QUIZ_COMBO?T('app.combo',{n:res.combo}):'',res.requeued?T('app.comes_back'):''].filter(Boolean).join(' · ');
  const answer=esc(T('app.correct_answer_is',{answer:'\u0001'})).replace('\u0001',`<strong><span aria-hidden="true">${letter}. </span><span lang="${al}">${MD.inline(q.choices[q.correctIndex])}</span></strong>`);
  $('#qz-live-fb').innerHTML=ok
    ?`<p class="qz-bar__h">${ic('check',16)}<span><span class="sr-only">${esc(T('app.correct_dot'))} </span>${esc(T('app.praise_'+(1+Math.floor(Math.random()*PRAISE_N))))}</span></p>${details?`<p class="qz-bar__meta">${esc(details)}</p>`:''}`
    :`<p class="qz-bar__h">${ic('x',16)}<span>${esc(T('app.not_quite'))}</span></p><p class="qz-bar__ans">${answer}</p>${q.explanation?`<div class="qz-bar__exp" lang="${al}">${MD.html(q.explanation)}</div><button class="qz-bar__more" type="button" data-qz-more hidden>${esc(T('app.show_more'))}</button>`:''}${details?`<p class="qz-bar__meta">${esc(details)}</p>`:''}`;
  const bar=$('#qz-bar');
  bar.dataset.state=ok?'right':'wrong';
  const exp=$('.qz-bar__exp',bar);
  if(exp&&exp.scrollHeight>exp.clientHeight+2)$('[data-qz-more]',bar).hidden=false;
  const go=$('#qz-go');
  go.textContent=T(z.run.pos===z.run.queue.length-1?'app.see_result':'app.continue');
  go.disabled=false;
  go.focus({preventScroll:true});
  bar.scrollIntoView({block:'nearest',behavior:MO.reduced()?'auto':'smooth'});
  ST.setProgress($('#quiz-host'),(z.run.pos+1)/z.run.queue.length*100,'quiz');
  ST.Sound.play(ok?(res.comboHit&&res.combo%3===0?'combo':'right'):'wrong');
  ST.buzz(ok?'right':'wrong');
}
function quizContinue(){
  const z=state.qz;
  if(!z||z.phase!=='feedback')return;
  const done=ST.quizNext(z.run);
  z.phase='answer';
  z.sel=null;
  if(done){quizFinish();return}
  renderQuiz(z.src);
  enter($('#quiz-host .qz-card'));
  $('#qz-h')?.focus();
}
function quizFinish(){
  const z=state.qz,run=z.run;
  z.done=true;
  z.seconds=Math.round((Date.now()-run.started)/1000);
  renderQuizResults();
  syncRunning();
  const pct=ST.accuracy(run.correct,run.n);
  ST.Sound.play('done');
  ST.buzz('done');
  if(pct>=80)ST.celebrate($('#quiz-host .st-res'));
  $('#qz-h')?.focus();
  if(!z.saved){z.saved=true;saveRun('quiz',{xp:run.xp,total:run.n,correct:run.correct,seconds:z.seconds})}
}
function renderQuizResults(){
  const z=state.qz,run=z.run,pct=ST.accuracy(run.correct,run.n);
  const acts=`<button class="btn btn--sm" type="button" data-qz="again">${ic('rotate-ccw',15)}<span>${esc(T('app.try_again'))}</span></button>${run.missed.length?`<button class="ghost-btn" type="button" data-qz="review" aria-expanded="false">${esc(T('app.review_mistakes'))}</button>`:''}<button class="ghost-btn" type="button" data-regenerate="quiz">${ic('rotate-cw',14)}<span>${esc(T('app.new_quiz_short'))}</span></button>`;
  // the results card has its own "New quiz" button, so the toolbar doesn't repeat Regenerate here
  $('#quiz-host').innerHTML=toolBar(`${countMeta(T('app.score',{score:run.correct,total:run.n}))}${ST.pill()}`,{acts:ST.muteBtn()})+ST.results({hid:'qz-h',kick:T('app.knowledge_check'),pct,ringLabel:T('app.res_accuracy'),perfect:pct===100,
    stats:[[T('app.res_xp'),'+'+I18N.num(run.xp)],[T('app.res_combo'),I18N.num(run.best)],[T('app.res_time'),ST.fmtTime(z.seconds)]],actions:acts});
}
function quizReview(btn){
  const z=state.qz,more=$('#quiz-host [data-st-more]');
  if(!z||!more)return;
  const open=btn.getAttribute('aria-expanded')!=='true';
  btn.setAttribute('aria-expanded',String(open));
  if(!open){more.innerHTML='';return}
  const al=assetLang();
  more.innerHTML=`<h4 class="st-review__h" id="st-review-h" tabindex="-1">${esc(T('app.mistakes_h'))}</h4><ol class="st-review">${z.run.missed.map(i=>{const q=z.src[i],p=z.picked[i];return `<li><p class="st-review__q" lang="${al}">${MD.inline(q.question)}</p>${p!=null?`<p class="st-review__you">${ic('x',14)}<span>${esc(T('app.your_answer'))} <span lang="${al}">${MD.inline(q.choices[p])}</span></span></p>`:''}<p class="st-review__ok">${ic('check',14)}<span>${esc(T('app.right_answer'))} <span lang="${al}">${MD.inline(q.choices[q.correctIndex])}</span></span></p>${q.explanation?`<div class="st-review__exp" lang="${al}">${MD.html(q.explanation)}</div>`:''}</li>`}).join('')}</ol>`;
  $('#st-review-h')?.focus();
}

/* ---- flashcards */
const cardKeyOf=c=>ST.cardKey(MD.plain(c.question)+'\n'+MD.plain(c.answer));
function loadDeckRows(cards){
  const sid=state.session.id;
  ST.Stats.cards(sid).then(rows=>{
    if(state.session?.id!==sid||state.fx?.src!==cards)return;
    state.fx.rows=rows;
    if(state.fx.phase==='deck'&&state.tab==='flash')renderFlash(cards);
  });
}
function renderFlash(cards){
  ensureStats();
  if(!state.fx||state.fx.src!==cards){
    state.fx={src:cards,keys:cards.map(cardKeyOf),rows:null,phase:'deck',run:null,flipped:false,saved:false,seconds:0};
    loadDeckRows(cards);
  }
  const x=state.fx;
  if(x.phase==='deck')renderDeck();
  else if(x.phase==='done')renderFlashResults();
  else renderCard();
  syncRunning();
}
function renderDeck(){
  const x=state.fx,n=x.src.length,today=ST.localDay();
  const plan=x.rows?ST.deckPlan(x.keys,x.rows,today):null;
  const parts=[T('app.deck_cards',{count:n})];
  if(plan){
    if(plan.due.length)parts.push(T('app.deck_due',{n:plan.due.length}));
    if(plan.fresh.length&&plan.fresh.length<n)parts.push(T('app.deck_new',{n:plan.fresh.length}));
    parts.push(T('app.deck_mastered',{n:plan.mastered.length}));
  }
  const reviewN=plan?plan.review.length:n;
  const head=!plan||plan.fresh.length===n?T('app.deck_ready'):plan.due.length?T('app.due_today',{count:plan.due.length}):reviewN?T('app.deck_new_only',{count:reviewN}):T('app.all_caught_up');
  const bar=plan&&plan.fresh.length<n?ST.progress(plan.mastered.length/n*100,T('app.mastery_sr',{mastered:plan.mastered.length,total:n}),'deck'):'';
  $('#flash-host').innerHTML=toolBar(`${countMeta(T('app.deck_cards',{count:n}))}${ST.pill()}`,{acts:ST.muteBtn(),regen:regenBtn('flashcards',T('app.regen_flash'))})+`<section class="st-deck"><p class="doc-kick">${esc(T('app.tab_flash'))}</p><h3 class="st-deck__h" id="fc-h" tabindex="-1">${esc(head)}</h3><p class="st-deck__meta">${parts.map(esc).join(' · ')}</p>${bar}<div class="st-deck__acts">${reviewN?`<button class="btn btn--sm btn-primary" type="button" data-fx="review">${esc(T('app.start_review'))}<span class="st-deck__n">${esc(I18N.num(reviewN))}</span></button>`:''}<button class="${reviewN?'ghost-btn':'btn btn--sm'}" type="button" data-fx="all">${esc(T('app.study_all'))}</button></div></section>`;
  ST.playProgress($('#flash-host'));
}
function flashStart(ids){
  const x=state.fx;
  if(!ids.length)return;
  x.run=ST.flashRun(ids);
  x.phase='run';
  x.flipped=false;
  x.saved=false;
  renderCard();
  syncRunning();
  enter($('#fc-stage'));
  $('#fc-live')?.focus();
}
function renderCard(){
  const x=state.fx,run=x.run,id=ST.flashCard(run),c=x.src[id],al=assetLang(),total=run.ids.length;
  const mastered=ST.flashMastered(run),left=run.queue.length-run.pos;
  const rate=[['again','rotate-ccw',1],['almost','meh',2],['got','circle-check',3]];
  $('#flash-host').innerHTML=toolBar(`${countMeta(T('app.fc_progress',{done:mastered,total}),'fc-count')}${ST.pill()}`,{acts:ST.muteBtn(),listen:listenBtn('flash',T('app.listen_card')),regen:regenBtn('flashcards',T('app.regen_flash'))})
    +ST.progress(mastered/total*100,T('app.mastery_sr',{mastered,total}),'flash')
    +`<div class="fc-stage" id="fc-stage"><button class="fc-card" id="fc-live" type="button" data-flipped="${x.flipped}" aria-pressed="${x.flipped}" title="${esc(T('app.flash_keys'))}"><span class="fc-face" aria-hidden="${x.flipped}"><span class="fc-face__kick">${esc(T('app.fc_question'))}</span><p lang="${al}">${MD.inline(c.question)}</p><span class="fc-face__foot"><span>${esc(T('app.flip_hint'))}</span></span></span><span class="fc-face fc-face--back" aria-hidden="${!x.flipped}"><span class="fc-face__kick">${esc(T('app.fc_answer'))}</span><div class="fc-face__a" lang="${al}">${MD.html(c.answer)}</div><span class="fc-face__foot"><span>${esc(MD.plain(c.source))}</span></span></span></button><span class="fc-glow fc-glow--got" aria-hidden="true">${ic('check',20)}</span><span class="fc-glow fc-glow--again" aria-hidden="true">${ic('rotate-ccw',18)}</span></div>`
    +`<div class="fc-rate" role="group" aria-labelledby="fc-rate-l"${x.flipped?'':' hidden'}><p class="fc-rate__l" id="fc-rate-l">${esc(T('app.rate_label'))}</p><div class="fc-rate__btns">${rate.map(([r,e,k])=>`<button class="fc-rate__b" type="button" data-rate="${r}" aria-keyshortcuts="${k}" title="${esc(T('app.rate_'+r))} (${k})">${ic(e,16,'fc-rate__ic')}<span>${esc(T('app.rate_'+r))}</span></button>`).join('')}</div><p class="fc-rate__swipe" aria-hidden="true">${esc(T('app.swipe_hint'))}</p></div>`
    +`<div class="fc-nav"><button class="ghost-btn" type="button" data-fx="skip" aria-keyshortcuts="ArrowRight"${left<2?' disabled':''}><span>${esc(T('app.skip'))}</span>${ic('arrow-right',15)}</button><button class="ghost-btn" type="button" data-fx="finish">${esc(T('app.finish'))}</button></div>`;
  ST.playProgress($('#flash-host'));
  bindSwipe();
}
function flashFlip(){
  const x=state.fx;
  if(!x||x.phase!=='run')return;
  x.flipped=!x.flipped;
  const card=$('#fc-live');
  if(!card)return;
  card.dataset.flipped=String(x.flipped);
  card.setAttribute('aria-pressed',String(x.flipped));
  // only the face that is showing may be read out
  const [front,back]=$$('.fc-face',card);
  front?.setAttribute('aria-hidden',String(x.flipped));
  back?.setAttribute('aria-hidden',String(!x.flipped));
  const rate=$('.fc-rate');
  if(rate){rate.hidden=!x.flipped;if(x.flipped&&!MO.reduced())rate.classList.add('is-in')}
  const c=x.src[ST.flashCard(x.run)];
  announce(x.flipped?`${T('app.answer_announce',{answer:MD.plain(c.answer)})} ${T('app.rate_label')}`:T('app.question_announce',{question:MD.plain(c.question)}));
  if(x.flipped)ST.Sound.play('flip');
}
function flashRateCard(r,swiped){
  const x=state.fx;
  if(!x||x.phase!=='run'||!x.flipped)return;
  const res=ST.flashRate(x.run,r);
  x.flipped=false;
  ST.Sound.play(r==='got'?(res.comboHit&&res.combo%ST.FLASH_COMBO===0?'combo':'right'):r==='again'?'wrong':'flip');
  if(r!=='almost')ST.buzz(r==='got'?'right':'wrong');
  if(ST.flashDone(x.run)){flashFinish();return}
  renderCard();
  if(!swiped)enter($('#fc-stage'));
  else enter($('#fc-stage'),0);
  xpFloat($('#flash-host'),res.gain,res.combo);
  $('#fc-live')?.focus();
  const next=x.src[ST.flashCard(x.run)];
  const said=T('app.rated_'+r)+(res.gain?` +${res.gain} XP.`:'');
  announce(`${said} ${T('app.question_announce',{question:MD.plain(next.question)})}`);
}
function flashSkipCard(){
  const x=state.fx;
  if(!x||x.phase!=='run'||!ST.flashSkip(x.run))return;
  x.flipped=false;
  renderCard();
  enter($('#fc-stage'));
  $('#fc-live')?.focus();
  announce(T('app.question_announce',{question:MD.plain(x.src[ST.flashCard(x.run)].question)}));
}
function flashFinish(){
  const x=state.fx,run=x.run,results=ST.flashResults(run);
  if(!results.length){x.phase='deck';renderFlash(x.src);$('#fc-h')?.focus();return}
  x.phase='done';
  x.seconds=Math.round((Date.now()-run.started)/1000);
  renderFlashResults();
  syncRunning();
  const pct=Math.round(results.filter(r=>r.result==='clean').length/run.ids.length*100);
  ST.Sound.play('done');
  ST.buzz('done');
  if(pct>=80)ST.celebrate($('#flash-host .st-res'));
  $('#fc-h')?.focus();
  if(!x.saved){
    x.saved=true;
    const cards=x.src;
    saveRun('flash',{xp:run.xp,total:run.ids.length,correct:ST.flashMastered(run),seconds:x.seconds,cards:results.map(r=>({key:x.keys[r.id],result:r.result}))}).then(()=>loadDeckRows(cards));
  }
}
function renderFlashResults(){
  const x=state.fx,run=x.run,total=run.ids.length,mastered=ST.flashMastered(run),hard=ST.flashHard(run);
  // the ring (and the headline) show how many cards were known the first time; the stats show how many got mastered
  const clean=ST.flashResults(run).filter(r=>r.result==='clean').length,pct=Math.round(clean/total*100);
  const acts=`${hard.length?`<button class="btn btn--sm" type="button" data-fx="hard">${esc(T('app.review_hard'))}<span class="st-deck__n">${esc(I18N.num(hard.length))}</span></button>`:''}<button class="${hard.length?'ghost-btn':'btn btn--sm'}" type="button" data-fx="again">${ic('rotate-ccw',15)}<span>${esc(T('app.study_again'))}</span></button><button class="ghost-btn" type="button" data-regenerate="flashcards">${ic('rotate-cw',14)}<span>${esc(T('app.new_flash'))}</span></button>`;
  $('#flash-host').innerHTML=toolBar(`${countMeta(T('app.fc_progress',{done:mastered,total}))}${ST.pill()}`,{acts:ST.muteBtn()})+ST.results({hid:'fc-h',kick:T('app.tab_flash'),pct,ringLabel:T('app.res_known'),perfect:pct===100,
    stats:[[T('app.res_mastered'),`${I18N.num(mastered)}/${I18N.num(total)}`],[T('app.res_xp'),'+'+I18N.num(run.xp)],[T('app.res_time'),ST.fmtTime(x.seconds)]],actions:acts});
}
/* phones: swipe the revealed card right = Got it, left = Still learning (the buttons stay for everyone) */
function bindSwipe(){
  const stage=$('#fc-stage');
  if(!stage)return;
  let sx=0,sy=0,dx=0,active=false,moved=false,pid=null;
  const reset=()=>{stage.style.transition='';stage.style.transform='';stage.removeAttribute('data-swipe');stage.style.removeProperty('--glow')};
  stage.addEventListener('pointerdown',e=>{
    delete stage.dataset.dragged;
    if(!state.fx?.flipped||e.pointerType==='mouse')return;
    active=true;moved=false;dx=0;sx=e.clientX;sy=e.clientY;pid=e.pointerId;
  });
  stage.addEventListener('pointermove',e=>{
    if(!active||e.pointerId!==pid)return;
    dx=e.clientX-sx;
    const dy=e.clientY-sy;
    if(!moved){
      if(Math.abs(dx)<8)return;
      if(Math.abs(dy)>Math.abs(dx)){active=false;return} // a scroll, not a swipe
      moved=true;
      try{stage.setPointerCapture(pid)}catch{}
    }
    stage.style.transition='none';
    stage.style.transform=`translate3d(${dx}px,0,0) rotate(${MO.reduced()?0:dx/22}deg)`;
    stage.dataset.swipe=dx>0?'got':'again';
    stage.style.setProperty('--glow',String(Math.min(1,Math.abs(dx)/110)));
  });
  const end=()=>{
    if(!active)return;
    active=false;
    if(!moved)return;
    stage.dataset.dragged='1';
    if(Math.abs(dx)>90){
      const r=dx>0?'got':'again';
      stage.style.transition='transform .22s ease-out, opacity .22s linear';
      stage.style.transform=`translate3d(${dx>0?520:-520}px,0,0) rotate(${MO.reduced()?0:(dx>0?16:-16)}deg)`;
      stage.style.opacity='0';
      setTimeout(()=>flashRateCard(r,true),180);
    }else{
      stage.style.transition='transform .4s var(--spring-bouncy)';
      stage.style.transform='';
      setTimeout(reset,400);
    }
  };
  stage.addEventListener('pointerup',end);
  stage.addEventListener('pointercancel',end);
}

/* clicks for both tools (true = handled) */
function studyClick(e){
  const t=e.target;
  const ans=t.closest('#quiz-host [data-answer]');
  if(ans){quizSelect(ans);return true}
  const more=t.closest('[data-qz-more]');
  if(more){const open=more.parentElement.classList.toggle('is-open');more.textContent=T(open?'app.show_less':'app.show_more');return true}
  if(t.closest('#qz-go')){state.qz?.phase==='feedback'?quizContinue():quizCheck();return true}
  const qa=t.closest('[data-qz]');
  if(qa){
    if(qa.dataset.qz==='review')quizReview(qa);
    else{newQuiz(state.qz.src,true);renderQuiz(state.qz.src);enter($('#quiz-host .qz-card'));$('#qz-h')?.focus()}
    return true;
  }
  const rate=t.closest('[data-rate]');
  if(rate){flashRateCard(rate.dataset.rate);return true}
  const fx=t.closest('[data-fx]');
  if(fx&&state.fx){
    const x=state.fx,a=fx.dataset.fx,all=x.src.map((_,i)=>i);
    if(a==='review')flashStart(x.rows?ST.deckPlan(x.keys,x.rows,ST.localDay()).review:all);
    else if(a==='all')flashStart(all);
    else if(a==='again')flashStart(ST.shuffle(all));
    else if(a==='hard')flashStart(ST.flashHard(x.run));
    else if(a==='skip')flashSkipCard();
    else if(a==='finish')flashFinish();
    return true;
  }
  if(t.closest('#fc-live')){
    if($('#fc-stage')?.dataset.dragged){delete $('#fc-stage').dataset.dragged;return true}
    flashFlip();
    return true;
  }
  return false;
}
/* keys: quiz 1–4 / A–D pick, arrows move, Enter checks / continues; flashcards Space flips, 1/2/3 rate, → skips */
function studyKeys(e){
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey)return false;
  const t=e.target;
  if(t.matches?.('input, textarea, select, [contenteditable]')||t.closest?.('.a11y-ui, [role="dialog"], [role="menu"]'))return false;
  if(state.tab==='quiz'&&$('#panel-quiz')?.hasAttribute('data-on')&&state.qz&&!state.qz.done&&$('#qz-go')){
    const z=state.qz,k=e.key.length===1?e.key.toLowerCase():e.key;
    const radios=$$('#quiz-host [role="radio"]');
    let idx=/^[1-9]$/.test(k)?Number(k)-1:/^[a-f]$/.test(k)?k.charCodeAt(0)-97:-1;
    if(idx>=0){
      if(z.phase==='answer'&&radios[idx]){e.preventDefault();quizSelect(radios[idx]);radios[idx].focus()}
      return true;
    }
    const onRadio=t.closest?.('[role="radio"]');
    if(onRadio&&z.phase==='answer'&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();
      const i=radios.indexOf(onRadio),d=e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1;
      const nb=radios[(i+d+radios.length)%radios.length];
      quizSelect(nb);nb.focus();
      return true;
    }
    if(e.key==='Enter'){
      // Enter on other controls (Listen, Regenerate, sound) keeps its own meaning
      if(t.closest?.('button, a')&&!onRadio&&!t.closest('#qz-go'))return false;
      e.preventDefault();
      if(z.phase==='answer'){if(onRadio&&z.sel==null)quizSelect(onRadio);quizCheck()}
      else quizContinue();
      return true;
    }
    return false;
  }
  if(state.tab==='flash'&&$('#panel-flash')?.hasAttribute('data-on')&&state.fx?.phase==='run'){
    const x=state.fx;
    if(['1','2','3'].includes(e.key)&&x.flipped){e.preventDefault();flashRateCard({1:'again',2:'almost',3:'got'}[e.key]);return true}
    if(e.code==='Space'&&(t===document.body||t.id==='fc-live'||t.id==='fc-h'||t.closest?.('.fc-stage'))){e.preventDefault();flashFlip();return true}
    if(e.key==='ArrowRight'&&!t.closest?.('[role="tablist"], [role="radiogroup"], .seg')){e.preventDefault();flashSkipCard();return true}
    if(e.key==='ArrowLeft'&&x.flipped&&!t.closest?.('[role="tablist"], .seg')){e.preventDefault();flashFlip();return true}
  }
  return false;
}

function renderReport(r){
  const al=assetLang();
  $('#report-host').innerHTML=`${toolBar(`<span class="tool-bar__count">${esc(T('app.report_kick'))}</span>`,{listen:listenBtn('report',T('app.listen_report')),regen:regenBtn('report',T('app.regen_report'))})}<article class="rp-doc" lang="${al}"><header><div><p class="doc-kick" lang="${esc(I18N.lang)}">${esc(T('app.report_kick'))}</p><h2>${accentTail(r.title)}</h2></div></header><div class="rp-body">${r.sections.map((s,i)=>`<section><h3>${i+1} · ${MD.inline(s.heading)}</h3>${s.paragraphs.map(p=>MD.html(p)).join('')}${s.bullets?.length?`<ul>${s.bullets.map(b=>`<li><div class="li-body">${MD.html(b,{inlineFirst:true})}</div></li>`).join('')}</ul>`:''}</section>`).join('')}</div></article>`;
}

function renderMap(m){
  const al=assetLang();
  const raw=m.nodes||[],root=raw.find(n=>!n.parentId)||{id:'root',label:m.root,parentId:null};
  const ids=new Set(raw.map(n=>n.id));
  const nodes=[root,...raw.filter(n=>n.id!==root.id&&n.parentId&&ids.has(n.parentId))];
  const children=new Map();
  nodes.forEach(n=>children.set(n.id,[]));
  nodes.slice(1).forEach(n=>children.get(n.parentId)?.push(n));
  const positions=new Map(),depths=new Map([[root.id,0]]);
  let leaf=0;
  const row=82,col=245,nodeW=180,nodeH=64,pad=42;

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
  const contentWidth=pad*2+maxDepth*col+nodeW;
  const contentHeight=totalLeaves*row+pad*2;
  // the SVG is exactly the size of the tree; the viewport (mapVP) fits and centres it
  const width=contentWidth,height=contentHeight,startX=pad,startY=pad;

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
    const p=positions.get(n.id),label=MD.plain(n.label),relt=n.relationship?MD.plain(n.relationship):'',rel=relt?`<span>${esc(relt)}</span>`:'';
    return `<foreignObject x="${p.x}" y="${p.y}" width="${nodeW}" height="${nodeH}"><div xmlns="http://www.w3.org/1999/xhtml" class="map-card ${n.id===root.id?'map-card--root':''}" data-node="${esc(n.id)}" lang="${al}" title="${esc(label)}${relt?' · '+esc(relt):''}"><strong>${esc(label)}</strong>${rel}</div></foreignObject>`;
  }).join('');
  // text version of the same tree for screen readers and anyone who prefers a list
  const outline=(n,trail=new Set())=>{
    if(trail.has(n.id))return '';
    const next=new Set(trail).add(n.id),kids=children.get(n.id)||[];
    return `<li><strong>${esc(MD.plain(n.label))}</strong>${n.relationship?` <span class="mm-ol__rel">(${esc(MD.plain(n.relationship))})</span>`:''}${kids.length?`<ul>${kids.map(k=>outline(k,next)).join('')}</ul>`:''}</li>`;
  };
  const outlineView=state.mapView==='outline';
  const viewToggle=`<div class="mm-view" role="group" aria-label="${esc(T('app.map_view'))}"><button type="button" data-map-view="map" aria-pressed="${!outlineView}">${esc(T('app.map_map'))}</button><button type="button" data-map-view="outline" aria-pressed="${outlineView}">${esc(T('app.map_outline'))}</button></div>`;
  const zoomBtns=outlineView?'':`<button type="button" data-map-zoom="out" aria-label="${esc(T('app.zoom_out'))}" data-tip="${esc(T('app.zoom_out'))}">${ic('zoom-out',17)}</button><button type="button" class="mm-pct" data-map-zoom="reset">100%</button><button type="button" data-map-zoom="in" aria-label="${esc(T('app.zoom_in'))}" data-tip="${esc(T('app.zoom_in'))}">${ic('zoom-in',17)}</button><button type="button" data-map-zoom="fit" data-tip="${esc(T('app.fit_tip'))}" data-tip-align="end">${esc(T('app.fit'))}</button>`;
  const body=outlineView
    ?`<div class="mm-outline thin-scroll" lang="${al}"><ul class="mm-ol">${outline(root)}</ul></div>`
    :`<div class="mm-frame" id="mm-frame" tabindex="0" role="group" aria-label="${esc(T('app.map_canvas'))}"><div class="mm-canvas" id="mm-canvas" style="width:${width}px;height:${height}px"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" id="ws-map" role="img" aria-label="${esc(T('app.map_aria',{root:MD.plain(root.label)}))}">${edges}${groups}</svg></div><p class="mm-hint" aria-hidden="true" hidden>${esc(T('app.map_hint'))}</p></div>`;
  $('#map-host').innerHTML=`${toolBar(`<div><span class="tool-bar__count">${esc(T('app.map_nodes',{count:ordered.length}))}</span><p class="mm-legend">${esc(T(outlineView?'app.map_legend_outline':'app.map_legend'))}</p></div>`,{acts:viewToggle+zoomBtns,regen:regenBtn('mindmap',T('app.regen_map')),cls:'mm-bar',actsCls:'mm-actions'})}${body}`;
  // hover (or tap/click, which pins it) a node: its branch back to the root lights up, the rest steps back
  const host=$('#map-host'),edgeEls=$$('.map-edge',host),cards=$$('.map-card',host);
  const parentOf=new Map(edgeEls.map(e=>[e.dataset.to,e.dataset.from]));
  const branch=id=>{const on=new Set([id]);for(let p=parentOf.get(id);p&&!on.has(p);p=parentOf.get(p))on.add(p);return on};
  let pinned=null;
  const show=id=>{
    const on=id?branch(id):null;
    edgeEls.forEach(e=>e.classList.toggle('hot',!!on&&on.has(e.dataset.to)));
    cards.forEach(x=>{x.classList.toggle('dim',!!on&&!on.has(x.dataset.node));x.classList.toggle('is-pinned',x.dataset.node===pinned)});
  };
  cards.forEach(n=>{
    n.onmouseenter=()=>show(n.dataset.node);
    n.onmouseleave=()=>show(pinned);
    n.onclick=()=>{pinned=pinned===n.dataset.node?null:n.dataset.node;show(pinned)};
  });
  const frame=$('#mm-frame');
  if(frame)frame.addEventListener('click',e=>{if(pinned&&!e.target.closest('.map-card')){pinned=null;show(null)}});
  const rp=positions.get(root.id);
  mapInit(width,height,[state.session?.id||'',root.id,ordered.length,width,height].join('|'),rp?{x:rp.x,y:rp.y+nodeH/2}:{x:pad,y:height/2});
}

/* Mind map viewport: pan (drag, one finger, trackpad scroll, arrow keys) and zoom (Ctrl/Cmd + wheel,
   trackpad pinch, two-finger pinch, the +/- buttons, Fit). The tree is laid out once in map space and a
   single translate + scale on #mm-canvas moves it; the dotted grid follows. The first view fits the
   map, or shows the root at a readable size when the whole map would be too small to read. It re-fits
   on resize until the person moves the map themselves. */
const MAPZ={min:.3,max:2.5,pad:20,readable:.7,minFit:.5};
const mapVP={x:0,y:0,s:1,w:0,h:0,root:null,moved:false,key:'',raf:0,anim:0,ro:null,frame:null,canvas:null};
const mapClampS=s=>Math.max(MAPZ.min,Math.min(MAPZ.max,s));
function mapInit(w,h,key,root){
  if(mapVP.ro){mapVP.ro.disconnect();mapVP.ro=null}
  cancelAnimationFrame(mapVP.anim);
  const frame=$('#mm-frame'),canvas=$('#mm-canvas');
  if(!frame||!canvas){mapVP.frame=mapVP.canvas=null;return}
  const keep=mapVP.key===key&&mapVP.moved;
  Object.assign(mapVP,{frame,canvas,w,h,root,key});
  if(!keep){mapVP.moved=false;mapSet(mapStartView())}
  else mapPaint();
  mapWire(frame);
  if(window.ResizeObserver){
    mapVP.ro=new ResizeObserver(()=>{
      if(mapVP.frame!==frame||!frame.isConnected)return;
      if(!mapVP.moved)mapSet(mapStartView());else{mapClamp();mapPaint()}
    });
    mapVP.ro.observe(frame);
  }
  mapHint(frame);
}
function mapFitView(){
  const f=mapVP.frame;if(!f)return null;
  const fw=f.clientWidth,fh=f.clientHeight,p=MAPZ.pad;
  if(fw<60||fh<60)return null;
  const s=mapClampS(Math.min((fw-p*2)/mapVP.w,(fh-p*2)/mapVP.h,1.15));
  return {s,x:(fw-mapVP.w*s)/2,y:(fh-mapVP.h*s)/2};
}
function mapStartView(){
  const fit=mapFitView();
  if(!fit||fit.s>=MAPZ.minFit||!mapVP.root)return fit;
  // a big map: the root at a readable size, at the left edge, centred on its own row
  const f=mapVP.frame,s=MAPZ.readable,r=mapVP.root;
  return {s,x:MAPZ.pad-(r.x-12)*s,y:f.clientHeight/2-r.y*s};
}
function mapSet(v){if(!v)return;mapVP.x=v.x;mapVP.y=v.y;mapVP.s=v.s;mapClamp();mapPaint()}
/* keep at least a strip of the map on screen so it can't be lost */
function mapClamp(){
  const f=mapVP.frame;if(!f)return;
  const fw=f.clientWidth,fh=f.clientHeight,m=64,W=mapVP.w*mapVP.s,H=mapVP.h*mapVP.s;
  if(fw<60||fh<60)return;
  mapVP.x=Math.min(fw-m,Math.max(m-W,mapVP.x));
  mapVP.y=Math.min(fh-m,Math.max(m-H,mapVP.y));
}
function mapPaint(){
  const {frame,canvas,x,y,s}=mapVP;
  if(!canvas||!canvas.isConnected)return;
  canvas.style.transform=`translate(${x}px,${y}px) scale(${s})`;
  let g=22*s;while(g<14)g*=2;while(g>44)g/=2;
  frame.style.setProperty('--mm-gx',x+'px');
  frame.style.setProperty('--mm-gy',y+'px');
  frame.style.setProperty('--mm-g',g+'px');
  const host=$('#map-host'),pct=$('.mm-pct',host),label=Math.round(s*100)+'%';
  if(pct&&pct.textContent!==label){pct.textContent=label;pct.setAttribute('aria-label',T('app.zoom_reset',{pct:label}))}
  const zin=$('[data-map-zoom="in"]',host),zout=$('[data-map-zoom="out"]',host);
  if(zin)zin.disabled=s>=MAPZ.max-1e-3;
  if(zout)zout.disabled=s<=MAPZ.min+1e-3;
}
function mapDraw(){if(!mapVP.raf)mapVP.raf=requestAnimationFrame(()=>{mapVP.raf=0;mapPaint()})}
function mapMoved(){mapVP.moved=true;mapClamp();mapDraw();mapHintHide()}
function mapZoomAt(ns,px,py){
  ns=mapClampS(ns);const k=ns/mapVP.s;
  mapVP.x=px-(px-mapVP.x)*k;mapVP.y=py-(py-mapVP.y)*k;mapVP.s=ns;
}
/* eased move for the buttons; instant under reduced motion */
function mapAnimTo(t){
  cancelAnimationFrame(mapVP.anim);mapVP.anim=0;
  if(!t)return;
  if(reduced()){mapSet(t);return}
  const f={x:mapVP.x,y:mapVP.y,s:mapVP.s},t0=performance.now(),D=280;
  const step=now=>{
    const k=Math.min(1,(now-t0)/D),e=1-Math.pow(1-k,3);
    mapVP.x=f.x+(t.x-f.x)*e;mapVP.y=f.y+(t.y-f.y)*e;mapVP.s=f.s+(t.s-f.s)*e;
    mapPaint();
    mapVP.anim=k<1?requestAnimationFrame(step):0;
  };
  mapVP.anim=requestAnimationFrame(step);
}
function mapZoomTo(ns,px,py){
  const f=mapVP.frame;if(!f)return;
  if(px==null){px=f.clientWidth/2;py=f.clientHeight/2}
  const keep={x:mapVP.x,y:mapVP.y,s:mapVP.s};
  mapZoomAt(ns,px,py);mapClamp();
  const t={x:mapVP.x,y:mapVP.y,s:mapVP.s};
  Object.assign(mapVP,keep);
  mapVP.moved=true;mapHintHide();
  mapAnimTo(t);
}
function mapZoomBtn(kind){
  if(!mapVP.frame)return;
  if(kind==='fit'){mapVP.moved=false;mapAnimTo(mapFitView());return}
  if(kind==='reset')return mapZoomTo(1);
  mapZoomTo(mapVP.s*(kind==='in'?1.25:0.8));
}
function mapWire(frame){
  const pts=new Map();
  let drag=null,pinch=null,eatClick=false,lastTap=null;
  const rect=()=>frame.getBoundingClientRect();
  const local=(cx,cy)=>{const r=rect();return {x:cx-r.left,y:cy-r.top}};
  const two=()=>{const [a,b]=[...pts.values()];return {d:Math.hypot(a.x-b.x,a.y-b.y)||1,m:local((a.x+b.x)/2,(a.y+b.y)/2)}};
  const startDrag=(id,p)=>{drag={id,sx:p.x,sy:p.y,x0:mapVP.x,y0:mapVP.y,active:false}};
  frame.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    cancelAnimationFrame(mapVP.anim);mapVP.anim=0;
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pts.size===1)startDrag(e.pointerId,{x:e.clientX,y:e.clientY});
    else if(pts.size===2){
      const t=two();
      pinch={d0:t.d,m0:t.m,s0:mapVP.s,x0:mapVP.x,y0:mapVP.y};
      if(drag&&drag.active)eatClick=true;
      drag=null;
      pts.forEach((_,id)=>{try{frame.setPointerCapture(id)}catch(err){}});
      frame.classList.add('is-drag');
    }
  });
  frame.addEventListener('pointermove',e=>{
    if(!pts.has(e.pointerId))return;
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pts.size>=2){
      const t=two(),ns=mapClampS(pinch.s0*t.d/pinch.d0),k=ns/pinch.s0;
      // the map point that was under the fingers' midpoint stays under it
      mapVP.s=ns;mapVP.x=t.m.x-(pinch.m0.x-pinch.x0)*k;mapVP.y=t.m.y-(pinch.m0.y-pinch.y0)*k;
      mapMoved();return;
    }
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
    if(!drag.active){
      if(Math.hypot(dx,dy)<4)return; // below this it is still a click/tap
      drag.active=true;
      frame.classList.add('is-drag');
      try{frame.setPointerCapture(e.pointerId)}catch(err){}
    }
    mapVP.x=drag.x0+dx;mapVP.y=drag.y0+dy;
    mapMoved();
  });
  const end=e=>{
    if(!pts.has(e.pointerId))return;
    pts.delete(e.pointerId);
    if(pinch){
      if(pts.size<2){pinch=null;eatClick=true;const [id,p]=[...pts.entries()][0]||[];if(id!=null){startDrag(id,p);drag.active=true}}
    }else if(drag&&drag.id===e.pointerId){
      const was=drag.active;
      drag=null;
      if(was)eatClick=true;
      else if(e.type==='pointerup'&&e.pointerType!=='mouse'&&!e.target.closest('.map-card')){
        // double tap on empty canvas zooms in there
        const now=performance.now(),p=local(e.clientX,e.clientY);
        if(lastTap&&now-lastTap.t<320&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<30){lastTap=null;mapZoomTo(mapVP.s*1.6,p.x,p.y)}
        else lastTap={t:now,x:p.x,y:p.y};
      }
    }
    if(!pts.size){frame.classList.remove('is-drag');if(eatClick)setTimeout(()=>{eatClick=false},0)}
  };
  frame.addEventListener('pointerup',end);
  frame.addEventListener('pointercancel',end);
  frame.addEventListener('lostpointercapture',e=>{if(pts.has(e.pointerId)&&e.pointerType==='mouse')end(e)});
  // a drag must not also count as a click on the node it started on
  frame.addEventListener('click',e=>{if(eatClick){e.stopPropagation();e.preventDefault();eatClick=false}},true);
  frame.addEventListener('dblclick',e=>{
    if(e.target.closest('.map-card'))return;
    const p=local(e.clientX,e.clientY);mapZoomTo(mapVP.s*1.6,p.x,p.y);
  });
  frame.addEventListener('wheel',e=>{
    e.preventDefault();
    cancelAnimationFrame(mapVP.anim);mapVP.anim=0;
    let dx=e.deltaX,dy=e.deltaY;
    if(e.deltaMode===1){dx*=16;dy*=16}else if(e.deltaMode===2){dx*=frame.clientWidth;dy*=frame.clientHeight}
    if(e.ctrlKey||e.metaKey){
      // Ctrl/Cmd + wheel, and trackpad pinch (sent as a wheel with ctrlKey): zoom around the cursor
      const p=local(e.clientX,e.clientY);
      mapZoomAt(mapVP.s*Math.exp(-Math.max(-25,Math.min(25,dy))*0.01),p.x,p.y);
    }else{
      if(e.shiftKey&&!dx){dx=dy;dy=0}
      mapVP.x-=dx;mapVP.y-=dy;
    }
    mapMoved();
  },{passive:false});
  frame.addEventListener('keydown',e=>{
    if(e.target!==frame||e.altKey||e.ctrlKey||e.metaKey)return;
    const st=e.shiftKey?180:60;
    const pan={ArrowLeft:[st,0],ArrowRight:[-st,0],ArrowUp:[0,st],ArrowDown:[0,-st]}[e.key];
    if(pan){e.preventDefault();mapVP.x+=pan[0];mapVP.y+=pan[1];mapMoved();return}
    const z={'+':'in','=':'in','-':'out','_':'out','0':'fit'}[e.key];
    if(z){e.preventDefault();mapZoomBtn(z)}
  });
}
/* phones: "Drag to move · pinch to zoom", once */
const MAP_HINT='edusion.map.hint';
let mapHintUntil=0;
function mapHint(frame){
  const h=$('.mm-hint',frame);
  if(!h||!(matchMedia('(pointer: coarse)').matches||matchMedia('(hover: none)').matches))return;
  const now=Date.now();
  // the map can re-render while the hint is up: keep showing it until its time is over
  if(now>=mapHintUntil){
    try{if(localStorage.getItem(MAP_HINT))return;localStorage.setItem(MAP_HINT,'1')}catch(e){return}
    mapHintUntil=now+3200;
  }
  h.hidden=false;
  requestAnimationFrame(()=>h.classList.add('is-on'));
  setTimeout(mapHintHide,mapHintUntil-now);
}
function mapHintHide(){
  if(Date.now()<mapHintUntil-50&&!mapVP.moved)return;
  mapHintUntil=0;
  const h=mapVP.frame&&$('.mm-hint',mapVP.frame);
  if(!h||h.hidden)return;
  h.classList.remove('is-on');
  setTimeout(()=>{h.hidden=true},reduced()?0:300);
}

/* "Lecture 02, 14:32" → "Lecture 02 · 14:32"; dashes go too (md.js) */
const citeText=c=>{const t=MD.undash?MD.undash(String(c??'').trim()):String(c??'').trim();return t.replace(/,\s*(\d{1,2}:\d{2}(?::\d{2})?)$/,' · $1')};
function chatMessage(role,content,citations=[]){
  const el=document.createElement('div');
  el.className=`ch-msg ch-msg--${role==='user'?'me':'ai'}`;
  const who=document.createElement('span');
  who.className='sr-only';
  who.textContent=T(role==='user'?'app.you_said':'app.ai_said');
  el.append(who);
  /* the AI's reply: paragraphs, lists, **bold**, `code` and fenced code via md.js (escaped first);
     the student's own message stays plain text */
  if(role!=='user')el.insertAdjacentHTML('beforeend',MD.html(content)||'<p></p>');
  const paragraphs=role==='user'?String(content||'').split(/\n\n+/).filter(Boolean):[];
  if(role==='user'&&!paragraphs.length)paragraphs.push('');
  paragraphs.forEach(t=>{
    const p=document.createElement('p');
    p.textContent=t;
    el.append(p);
  });
  /* sources: inline chips after the last paragraph ("…not solved. [> Lecture 02 · 14:32]"); after a list or code
     block they wrap in a row of their own. A timestamped or video source gets a play icon, the rest a document. */
  if(citations&&citations.length){
    const last=el.lastElementChild;
    const host=last&&last.matches('p.md-p')?last:el.appendChild(Object.assign(document.createElement('div'),{className:'ch-cites'}));
    citations.forEach(c=>{
      const text=citeText(c);
      const span=document.createElement('span');
      span.className='cite-chip';
      span.innerHTML=ic(/\d{1,2}:\d{2}|youtube|video|lecture|clase|लेक्चर|व्हिडिओ|वीडियो/i.test(text)?'play':'file-text',11,'cite-chip__ic');
      span.append(document.createTextNode(text));
      host.append(span);
    });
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

  if(!state.session.title||state.session.title===UNTITLED){
    state.session.title=question.trim().slice(0,50);
    $('#ws-title').textContent=state.session.title;
    updateSessionInList(state.session);
  }

  /* waiting for the reply: the lighter, inline form of the progress card (mark, shimmering step, timer).
     Visual only; screen readers hear "Edusion is answering…" once, then the answer */
  const typing=document.createElement('div');
  typing.className='ch-typing gen-inline';
  typing.setAttribute('aria-hidden','true');
  typing.innerHTML=`<span class="gen__mark">${genMark()}</span><span class="gen__label">${esc(T('app.gen_c1'))}</span><span class="gen__time"></span>`;
  $('#ch-log').append(typing);
  const log=$('#ch-log');log.scrollTop=log.scrollHeight;
  const t0=Date.now();
  const tickChat=setInterval(()=>{
    const sec=Math.round((Date.now()-t0)/1000);
    $('.gen__time',typing).textContent=' · '+genTime(sec);
    const want=T(sec>=GEN_SLOW_S?'app.gen_slow':sec>=4?'app.gen_c2':'app.gen_c1'),l=$('.gen__label',typing);
    if(l.textContent!==want)l.textContent=want;
  },1000);
  state.chatBusy=true;renderTools();
  announce(T('app.answering'));
  try{
    const data=await api(`/sessions/${state.session.id}/chat`,{method:'POST',body:JSON.stringify({message:question})});
    typing.remove();
    chatMessage('assistant',data.assistant.content,data.assistant.citations);
    announce(T('app.ai_said_full',{answer:MD.plain(data.assistant.content)})+(data.assistant.citations?.length?' '+T('app.cited',{list:data.assistant.citations.join(', ')}):''));
    state.session.chat=state.session.chat||[];
    state.session.chat.push(data.user,{...data.assistant,content:JSON.stringify({answer:data.assistant.content,citations:data.assistant.citations})});
    updateSessionInList(state.session);
    renderTools();
  }catch(e){
    typing.remove();
    const box=document.createElement('div');
    box.className='ch-msg ch-msg--ai';
    box.innerHTML=`<p>${esc(e.message)}</p><button class="ghost-btn" type="button" data-chat-retry="${esc(question)}">${esc(T('app.retry'))}</button>`;
    $('#ch-log').append(box);
    announce(T('app.could_not_answer',{error:e.message}));
  }finally{
    clearInterval(tickChat);
    state.chatBusy=false;renderTools();
  }
}

function roveTabs(list,e,activate){
  const tabs=list.filter(t=>!t.disabled),i=tabs.indexOf(document.activeElement);
  if(i<0)return;
  let n=e.key==='ArrowRight'?i+1:e.key==='ArrowLeft'?i-1:e.key==='Home'?0:e.key==='End'?tabs.length-1:null;
  if(n===null)return;
  e.preventDefault();
  n=(n+tabs.length)%tabs.length;
  tabs[n].focus();
  if(activate)tabs[n].click();
}

function wire(){
  /* phones: Sources | Learn | Tools (arrow keys switch at once, like the old source picker) */
  const mseg=$('.ws-mseg__seg');
  $$('[data-view]').forEach(b=>b.onclick=()=>setMview(b.dataset.view));
  if(mseg)mseg.onkeydown=e=>roveTabs($$('[data-view]'),e,true);
  moveInd(mseg,true);
  wireLargeTitle();
  wireAccountSheet();
  wireAddSheet();
  wireToolSheet();

  /* side panels: fold/unfold; on tablets they open over the page (scrim, Esc or focus leaving closes them) */
  Object.entries(PANES).forEach(([which,[toggle,pane]])=>{
    const btn=$(toggle),el=$(pane);
    if(btn)btn.onclick=()=>setPane(which,!paneOpen(which),true);
    el?.addEventListener('focusout',e=>{
      const to=e.relatedTarget;
      if(paneLayout()==='tablet'&&paneOpen(which)&&to&&!el.contains(to)&&!to.closest('#ws-add, .toasts'))setPane(which,false);
    });
  });
  const paneScrim=$('#ws-pane-scrim');
  if(paneScrim)paneScrim.onclick=()=>{setPane('src',false);setPane('tools',false)};
  /* study tools: tiles and the "made" list */
  const tools=$('#ws-tools-pane');
  if(tools)tools.addEventListener('click',e=>{const b=e.target.closest('[data-tool]');if(b)openTool(b.dataset.tool)});

  const input=$('#ws-file');
  /* the "Upload a file" chip goes straight to the file picker; the sheet's option closes the sheet first */
  $('#ws-zero-pick').onclick=()=>input.click();
  $('#ws-pick').onclick=()=>{closeAdd(true);input.click()};
  input.onchange=async()=>{
    for(const f of Array.from(input.files||[]))await addUpload(f);
    input.value='';
  };
  /* empty page quick starts: open the matching step of the add-sources sheet */
  const photo=$('#ws-photo');
  if(photo)photo.onchange=async()=>{
    for(const f of Array.from(photo.files||[]))await addUpload(f);
    photo.value='';
  };
  $$('[data-quick]').forEach(b=>b.onclick=()=>{
    const q=b.dataset.quick;
    if(q==='photo'){photo?.click();return}
    openAdd(q,b);
  });
  $('#ws-zero-gen').onclick=()=>regenBriefSafely();
  const resume=$('#ws-resume-list');
  if(resume)resume.onclick=e=>{const b=e.target.closest('[data-resume]');if(b)switchSession(b.dataset.resume)};

  $('#ws-paste-add').onclick=async()=>{if(await addText())closeAdd(true)};
  const ytAdd=async()=>{if(await addYoutube())closeAdd(true)};
  $('#ws-yt-add').onclick=ytAdd;
  $('#ws-yt').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ytAdd()}};

  /* ask about the sources from any tool: opens Chat and sends the question there */
  const askForm=$('#ws-ask');
  if(askForm)askForm.onsubmit=async e=>{
    e.preventDefault();
    const field=$('#ws-ask-input'),q=field.value.trim();
    if(!q)return;
    field.value='';
    await showTab('chat');
    $('#ch-input')?.focus();
    ask(q);
  };

  $('#ws-new-note').onclick=createNewNote;
  const logoutBtn=$('#ws-logout');
  if(logoutBtn) logoutBtn.onclick=async()=>{
    logoutBtn.disabled=true;
    await fetch('/api/auth/logout',{method:'POST'}).catch(()=>{});
    localStorage.removeItem('edusion.session');
    localStorage.removeItem('edusion.pinned');
    location.href='/login';
  };
  const historyNewBtn=$('#ws-history-new-btn');
  if(historyNewBtn) historyNewBtn.onclick=createNewNote;

  const searchInput=$('#ws-search-input');
  if(searchInput){
    searchInput.oninput=()=>{
      const n=filterHistory();
      clearTimeout(searchTimer);
      const q=searchInput.value.trim();
      if(q)searchTimer=setTimeout(()=>announce(n?T('app.matching',{count:n}):T('app.no_match')),400);
    };
    searchInput.onkeydown=e=>{
      if(e.key==='Escape'&&searchInput.value){e.preventDefault();e.stopPropagation();closeSearch()}
    };
  }

  const accountBtn=$('#ws-account-btn'),accountMenu=$('#ws-account');
  if(accountBtn&&accountMenu){
    [accountBtn,$('#ws-strip-account')].filter(Boolean).forEach(btn=>{
      btn.onclick=()=>accountOpen()?closeAccount(true):openAccount(false,btn);
      btn.onkeydown=e=>{
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();openAccount(e.key==='ArrowUp',btn)}
      };
    });
    accountMenu.addEventListener('keydown',accountKeys);
    $('#ws-account-scrim').onclick=()=>closeAccount(true);
    const langItem=$('#ws-lang-item');
    if(langItem)langItem.onclick=()=>toggleLangList(langItem.getAttribute('aria-expanded')!=='true',true);
    const a11yItem=accountMenu.querySelector('[data-account="a11y"]');
    if(a11yItem)a11yItem.onclick=()=>{
      const back=accountOpener||accountBtn;
      closeAccount(false);
      if(window.EdusionA11y)window.EdusionA11y.open(back);
      else back.focus();
    };
    window.addEventListener('resize',()=>{if(accountOpen())placeAccount()});
  }

  const sidebarToggle=$('#ws-sidebar-toggle');
  if(sidebarToggle) sidebarToggle.onclick=toggleSidebar;
  /* collapsed-sidebar rail */
  const stripExpand=$('#ws-strip-expand'),stripSearch=$('#ws-strip-search'),stripNew=$('#ws-strip-new');
  if(stripExpand)stripExpand.onclick=toggleSidebar;
  if(stripSearch)stripSearch.onclick=()=>{
    if($('#ws-body')?.classList.contains('sidebar-collapsed'))toggleSidebar();
    openSearch();
  };
  if(stripNew)stripNew.onclick=createNewNote;

  const backdrop=$('#ws-history-backdrop');
  if(backdrop) backdrop.onclick=closeMobileSidebar;
  drawerSwipe($('#ws-history'),backdrop);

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

  $('#ws-gen').onclick=()=>regenBriefSafely();

  $('#ws-sources').onclick=async e=>{
    const b=e.target.closest('[data-remove]');
    if(!b)return;
    const at=$$('[data-remove]').indexOf(b);
    try{
      await api('/sources/'+b.dataset.remove,{method:'DELETE'});
      await refresh();
      toast(T('app.source_removed'));
    }catch(x){
      toast(x.message,'err');
    }
    // the list was re-rendered: move focus to the next remove button, or to the Sources heading
    if(lostFocus()){const left=$$('[data-remove]');(left[Math.min(at,left.length-1)]||$('#ws-sources-h')).focus()}
  };

  /* files dragged over the workspace: one hint over the page; a drop on the sources panel, the main area
     or the add sheet adds them (the notes sidebar and the accessibility panel ignore drops) */
  let dragDepth=0;
  const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  const dropOff=()=>{dragDepth=0;wsEl()?.classList.remove('is-dropping')};
  document.addEventListener('dragenter',e=>{if(!hasFiles(e))return;dragDepth++;wsEl()?.classList.add('is-dropping')});
  document.addEventListener('dragleave',e=>{if(!hasFiles(e))return;dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)dropOff()});
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',async e=>{
    e.preventDefault();
    dropOff();
    const files=Array.from(e.dataTransfer?.files||[]);
    if(!files.length||!state.session||e.target.closest?.('#ws-history, #ws-strip, .a11y-ui'))return;
    if(addOpen())closeAdd(false);
    for(const f of files)await addUpload(f);
  });

  document.addEventListener('click',async e=>{
    if(e.target.closest('[data-regen-brief]')){regenBriefSafely();return}
    /* the "Brief style" pill (setup.js): reopen the setup, then make the brief */
    if(e.target.closest('[data-brief-setup]')){regenBriefSafely(true);return}
    /* the brief's failure card (drawn by the progress card): Retry continues the job, Back leaves */
    if(e.target.closest('#ws-fail-retry')){generateBrief(true);return}
    if(e.target.closest('#ws-fail-back')){leaveBriefFailure();return}
    const regenerate=e.target.closest('[data-regenerate]');
    if(regenerate){
      if(regenerate.dataset.regenerate==='flashcards'&&!(await regenFlashSafely()))return;
      regenerate.disabled=true;
      await regenerateAsset(regenerate.dataset.regenerate);
      return;
    }
    const view=e.target.closest('[data-map-view]');
    if(view){
      state.mapView=view.dataset.mapView;
      if(state.session?.assets?.mindmap)renderMap(state.session.assets.mindmap);
      $(`[data-map-view="${state.mapView}"]`)?.focus();
      return;
    }
    const zoom=e.target.closest('[data-map-zoom]');
    if(zoom){mapZoomBtn(zoom.dataset.mapZoom);return}
    if(studyClick(e))return;
    const retry=e.target.closest('[data-retry]');
    if(retry){
      const tab=({flashcards:'flash',mindmap:'map'})[retry.dataset.retry]||retry.dataset.retry;
      delete state.session.assets[retry.dataset.retry];
      await showTab(tab);
      if(lostFocus())$(`#tab-${tab}`)?.focus();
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
    // Escape closes the mobile history drawer
    if(e.key==='Escape'&&$('#ws-body')?.classList.contains('sidebar-open')){closeMobileSidebar();$('#ws-sidebar-toggle')?.focus();return}
    // Escape closes a side panel opened over the page (tablets) and returns to its toggle
    if(e.key==='Escape'&&wsEl()?.classList.contains('has-overlay')&&!addOpen()&&!accountOpen()){
      const which=paneOpen('src')?'src':'tools';
      setPane(which,false);
      $(PANES[which][0])?.focus();
      return;
    }
    studyKeys(e);
  });

  let resizeTimer;
  window.addEventListener('resize', ()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{
      syncSidebar();
      if(window.EdusionLayout?.apply())syncPanes();
      moveInd($('.ws-mseg__seg'),true);
      if(paneLayout()!=='phone'&&toolSheetOpen())closeToolSheet(false,true);
      if(state.tab==='map'&&state.session?.assets?.mindmap){
        renderMap(state.session.assets.mindmap);
      }
    }, 150);
  });
}

/* Phones: the session title sits large at the top of the page and folds into the top bar
   once it scrolls under it (the bar also gets its hairline then), like iOS large titles. */
function wireLargeTitle(){
  const big=$('#ws-ltitle'),top=$('#ws-top');
  if(!big||!top)return;
  top.classList.add('has-ltitle');
  if(!('IntersectionObserver' in window)){top.classList.add('is-collapsed');return}
  /* on an empty session the greeting stands in for the large title (CSS hides the title then) */
  const seen=new Map();
  const io=new IntersectionObserver(entries=>{
    entries.forEach(e=>seen.set(e.target,e.isIntersecting));
    top.classList.toggle('is-collapsed',![...seen.values()].some(Boolean));
  },{rootMargin:'-109px 0px 0px 0px',threshold:0}); // top bar (57) + the Sources | Learn switch (52) on phones
  io.observe($('#ws-ltitle-t'));
  if($('#ws-greet-h'))io.observe($('#ws-greet-h'));
}
/* add-sources sheet: options, back, close, focus trap; on phones it can be dragged down to close */
function wireAddSheet(){
  const sheet=$('#ws-add');
  if(!sheet)return;
  $('#ws-add-open').onclick=e=>openAdd('pick',e.currentTarget);
  $('#ws-add-close').onclick=()=>closeAdd(true);
  $('#ws-add-back').onclick=()=>addStep('pick',true);
  $('#ws-add-scrim').onclick=()=>closeAdd(true);
  $$('.ws-opt[data-opt="paste"], .ws-opt[data-opt="yt"]',sheet).forEach(b=>b.onclick=()=>addStep(b.dataset.opt));
  sheet.addEventListener('keydown',addKeys);
  MO.sheet(sheet,{
    enabled:()=>phone()&&addOpen(),
    scroller:()=>sheet,
    handle:'.sheet-grab, .ws-addsheet__head',
    scrim:$('#ws-add-scrim'),
    close:()=>closeAdd(true,true)
  });
}
/* Phones: the account sheet can be dragged down to close (Escape, the scrim and Tab still close it) */
function wireAccountSheet(){
  const menu=$('#ws-account');
  if(!menu)return;
  MO.sheet(menu,{
    enabled:()=>phone()&&!menu.hidden,
    scroller:()=>menu,
    handle:'.sheet-grab, .ws-account__head',
    scrim:$('#ws-account-scrim'),
    close:()=>closeAccount(true,true)
  });
}

async function boot(){
  wire();
  if(localStorage.getItem('edusion.sidebarCollapsed')==='true'&&window.innerWidth>900){
    $('#ws-body')?.classList.add('sidebar-collapsed');
  }
  syncSidebar();
  syncPanes();
  /* ws-layout.js painted the remembered sidebar state without motion; from the next frame on, toggles animate.
     A resize across the drawer breakpoint snaps too (no drawer sliding past while the window changes). */
  const root=document.documentElement;
  root.classList.remove('sb-rail');
  requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.remove('sb-still')));
  let stillTimer,wasNarrow=window.innerWidth<=900;
  window.addEventListener('resize',()=>{
    const narrow=window.innerWidth<=900;
    if(narrow===wasNarrow)return;
    wasNarrow=narrow;
    root.classList.add('sb-still');
    clearTimeout(stillTimer);
    stillTimer=setTimeout(()=>root.classList.remove('sb-still'),120);
  });
  // segmented controls and the study tabs get their sliding pill once fonts have laid out
  document.fonts?.ready?.then(()=>moveInd($('.ws-mseg__seg'),true));
  try{
    await ensureSession();
    renderRail();
    if(state.session.brief){
      renderBrief();
      setPhase('ready');
    }else{
      setPhase('zero');
    }
    restoreView();
    // a brief job was still running when the page was left: pick it up where it stopped
    if(state.session.briefJob)generateBrief(true);
    loadSessionHistory();
  }catch(e){
    toast(e.message,'err');
    $('#ws-sub').textContent=T('app.ws_unavailable');
  }
}
boot();
})();
