/* Edusion: reading & accessibility tools.
   Our own code: no third-party widget, no outside services (Google Fonts only when "Readable font" is on).
   Runs in <head> without defer: it applies saved settings to <html> before first paint,
   then builds the panel once the page is parsed. */
(function(){
'use strict'
const KEY='edusion.a11y',HIDE='edusion.a11y.hidden',HINT='edusion.a11y.hint';
const html=document.documentElement;
const ui={built:false};
/* translations (i18n.js runs first and reads the page's JSON data block) */
const I18N=window.EdusionI18n||{t:k=>k,lang:'en',names:{}};
const T=I18N.t;
const PAGE_LANG=(I18N.lang||html.lang||'en').slice(0,2).toLowerCase();
const SPEECH={en:'en-US',hi:'hi-IN',mr:'mr-IN',es:'es-ES'};
const store={
  get(k,s){try{return (s?sessionStorage:localStorage).getItem(k)}catch(e){return null}},
  set(k,v,s){try{(s?sessionStorage:localStorage).setItem(k,v);return true}catch(e){return false}},
  del(k,s){try{(s?sessionStorage:localStorage).removeItem(k)}catch(e){}}
};
const origMM=window.matchMedia?window.matchMedia.bind(window):null;
const mq=q=>{try{return !!(origMM&&origMM(q).matches)}catch(e){return false}};

/* ---------------------------------------------------------------- settings */
const ZOOM=[1,1.1,1.25,1.4,1.6],RATES=[0.75,1,1.25,1.5];
// k: key · lv: level names (multi-level) · s: section
const pct=n=>{try{return new Intl.NumberFormat(I18N.locale||'en',{style:'percent'}).format(n)}catch(e){return Math.round(n*100)+'%'}};
const OPTS=[
  {k:'text',s:'text',label:T('a11y.opt_text'),lv:[pct(1.1),pct(1.25),pct(1.4),pct(1.6)],icon:'text'},
  {k:'lh',s:'text',label:T('a11y.opt_lh'),lv:[T('a11y.lh_1'),T('a11y.lh_2'),T('a11y.lh_3')],icon:'lh'},
  {k:'spacing',s:'text',label:T('a11y.opt_spacing'),icon:'spacing'},
  {k:'font',s:'text',label:T('a11y.opt_font'),icon:'font'},
  {k:'align',s:'text',label:T('a11y.opt_align'),icon:'align'},
  {k:'contrast',s:'see',label:T('a11y.opt_contrast'),lv:[T('a11y.contrast_1'),T('a11y.contrast_2')],icon:'contrast'},
  {k:'links',s:'see',label:T('a11y.opt_links'),icon:'links'},
  {k:'cursor',s:'see',label:T('a11y.opt_cursor'),icon:'cursor'},
  {k:'focus',s:'see',label:T('a11y.opt_focus'),icon:'focus'},
  {k:'read',s:'study',label:T('a11y.opt_read'),icon:'speaker',tts:1,hint:T('a11y.hint_read')},
  {k:'guide',s:'study',label:T('a11y.opt_guide'),lv:[T('a11y.guide_1'),T('a11y.guide_2')],icon:'guide'},
  {k:'focusMode',s:'study',label:T('a11y.opt_focusMode'),icon:'target',hint:T('a11y.hint_focusMode')},
  {k:'motion',s:'study',label:T('a11y.opt_motion'),icon:'pause'}
];
const OPT=Object.fromEntries(OPTS.map(o=>[o.k,o]));
const PROFILES=[
  {id:'reading',label:T('a11y.prof_reading'),sub:T('a11y.prof_reading_sub'),icon:'book',set:{font:true,spacing:true,lh:2,guide:1}},
  {id:'vision',label:T('a11y.prof_vision'),sub:T('a11y.prof_vision_sub'),icon:'eye',set:{text:2,contrast:1,cursor:true,focus:true}},
  {id:'focus',label:T('a11y.prof_focus'),sub:T('a11y.prof_focus_sub'),icon:'target',set:{focusMode:true,guide:2,motion:true}},
  {id:'motion',label:T('a11y.prof_motion'),sub:T('a11y.prof_motion_sub'),icon:'wave',set:{motion:true}}
];
// keep only known keys with sane values (same rules as the server's schema)
function clean(o){
  if(!o||typeof o!=='object'||Array.isArray(o))return null;
  const out={};
  for(const op of OPTS){
    const v=o[op.k];
    if(op.lv){if(Number.isInteger(v)&&v>=0&&v<=op.lv.length)out[op.k]=v}
    else if(typeof v==='boolean')out[op.k]=v;
  }
  if(Array.isArray(o.prof)){const ids=o.prof.filter(id=>PROFILES.some(p=>p.id===id));if(ids.length)out.prof=[...new Set(ids)]}
  if(RATES.includes(o.rate))out.rate=o.rate;
  if(typeof o.voice==='string'&&o.voice.length<=120)out.voice=o.voice;
  if(Number.isInteger(o.t)&&o.t>0)out.t=o.t;
  return out;
}
let S={};
try{S=clean(JSON.parse(store.get(KEY)||'{}'))||{}}catch(e){S={}}
// device settings give the starting value until the person makes their own choice
const device=k=>k==='motion'?mq('(prefers-reduced-motion: reduce)'):k==='contrast'?(mq('(prefers-contrast: more)')?1:0):0;
const fromDevice=k=>!(k in S)&&!!device(k);
const val=k=>{const o=OPT[k];if(k in S)return S[k];const d=device(k);return o.lv?(d|0):!!d};
const motionOff=()=>val('motion')||val('focusMode');

// site.js / app.js ask matchMedia('(prefers-reduced-motion: reduce)'); answer "yes" while animations are paused
if(origMM){
  window.matchMedia=function(q){
    const m=origMM(q);
    if(/prefers-reduced-motion\s*:\s*reduce/.test(String(q))){
      try{Object.defineProperty(m,'matches',{configurable:true,get:()=>motionOff()||mq(q)})}catch(e){}
    }
    return m;
  };
}

const TTS=!!(window.speechSynthesis&&window.SpeechSynthesisUtterance);
if(TTS)html.classList.add('a11y-tts');

function apply(){
  const t=val('text'),lh=val('lh'),c=val('contrast');
  const at=(n,v)=>v?html.setAttribute(n,String(v)):html.removeAttribute(n);
  at('data-a11y-text',t);
  if(t)html.style.setProperty('--a11y-z',String(ZOOM[t]));else html.style.removeProperty('--a11y-z');
  at('data-a11y-lh',lh);
  at('data-a11y-contrast',['','high','dark'][c]);
  at('data-a11y-guide',['','ruler','mask'][val('guide')]);
  const cls={spacing:'a11y-spacing',font:'a11y-font',align:'a11y-align',links:'a11y-links',cursor:'a11y-cursor',focus:'a11y-focus',read:'a11y-read',focusMode:'a11y-focusmode',motion:'a11y-motion'};
  for(const k in cls)html.classList.toggle(cls[k],!!val(k)&&(k!=='read'||TTS));
  if(val('font')&&!document.getElementById('a11y-font')){
    const l=document.createElement('link');
    l.id='a11y-font';l.rel='stylesheet';
    l.href='https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400;1,700&display=swap';
    document.head.appendChild(l);
  }
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta){if(!meta.dataset.base)meta.dataset.base=meta.content;meta.content=c===2?'#0e1116':meta.dataset.base}
  narrow();
  if(ui.built)refreshUI();
}
/* Zoomed pages still match the real screen's media queries. When the zoomed page is
   effectively narrower than a breakpoint, mirror the narrow layout with classes. */
let narrowWas=false;
function narrow(){
  const z=ZOOM[val('text')]||1,w=innerWidth/z;
  const n900=z>1&&w<=900&&innerWidth>900;
  html.classList.toggle('a11y-w900',n900);
  html.classList.toggle('a11y-w560',z>1&&w<=560&&innerWidth>560);
  // the desktop history column doesn't fit: fold it away (and give it back afterwards)
  const ws=document.getElementById('ws-body'),tg=document.getElementById('ws-sidebar-toggle');
  if(!ws||!tg)return;
  if(n900&&!narrowWas){if(!ws.classList.contains('sidebar-collapsed')){tg.click();store.set('edusion.a11y.folded','1',true)}}
  else if(!n900&&narrowWas&&store.get('edusion.a11y.folded',true)){store.del('edusion.a11y.folded',true);if(ws.classList.contains('sidebar-collapsed'))tg.click()}
  narrowWas=n900;
}
let rsz=0;addEventListener('resize',()=>{clearTimeout(rsz);rsz=setTimeout(narrow,200)});

/* ---------------------------------------------------------------- saving + account sync */
let signedIn=false,putTimer=0;
function save(){S.t=Date.now();store.set(KEY,JSON.stringify(S));queuePut()}
function queuePut(){if(!signedIn)return;clearTimeout(putTimer);putTimer=setTimeout(put,800)}
function put(keepalive){
  clearTimeout(putTimer);putTimer=0;
  try{fetch('/api/auth/preferences',{method:'PUT',credentials:'same-origin',keepalive:!!keepalive,headers:{'content-type':'application/json'},body:JSON.stringify(S)}).catch(()=>{})}catch(e){}
}
async function loadAccount(){
  if(/^\/(login|signup)(\/|$)/.test(location.pathname)||!window.fetch)return;
  try{
    const r=await fetch('/api/auth/preferences',{credentials:'same-origin',headers:{accept:'application/json'}});
    if(r.status!==200)return;
    signedIn=true;
    const acc=clean((await r.json()).preferences);
    if(acc&&acc.t&&acc.t>(S.t||0)){S=acc;store.set(KEY,JSON.stringify(S));apply()}
    else if(S.t)queuePut();
    if(ui.built)refreshUI();
  }catch(e){}
}
addEventListener('pagehide',()=>{if(putTimer)put(true)});

function setOpt(k,v,quiet){
  S[k]=v;save();apply();
  if(!quiet){const o=OPT[k];announce(o.lv?T('a11y.ann_level',{label:o.label,level:v?o.lv[v-1]:T('a11y.off')}):T(v?'a11y.ann_on':'a11y.ann_off',{label:o.label}))}
  if(k==='read'&&!v)hideSel();
}
// a profile is on while the person chose it and its settings are still in place
const profileOn=p=>(S.prof||[]).includes(p.id)&&Object.keys(p.set).every(k=>val(k)===p.set[k]);
function toggleProfile(p){
  if(profileOn(p)){
    const keep=new Set();
    PROFILES.forEach(o=>{if(o!==p&&profileOn(o))Object.keys(o.set).forEach(k=>keep.add(k))});
    Object.keys(p.set).forEach(k=>{if(!keep.has(k))S[k]=OPT[k].lv?0:false});
    S.prof=(S.prof||[]).filter(id=>id!==p.id);
    announce(T('a11y.ann_off',{label:p.label}));
  }else{
    Object.assign(S,p.set);
    S.prof=[...(S.prof||[]).filter(id=>id!==p.id&&PROFILES.find(x=>x.id===id&&profileOn(x))),p.id];
    announce(T('a11y.ann_on',{label:p.label}));
  }
  if(!S.prof.length)delete S.prof;
  save();apply();
}
function resetAll(){
  stopReading();
  S={};save();apply();
  announce(T('a11y.reset_done'));
}

apply();

/* ---------------------------------------------------------------- icons */
const P={
  person:'<circle cx="12" cy="4.4" r="2.1" fill="currentColor" stroke="none"/><path d="M4.5 8.4c2.5.8 5 1.2 7.5 1.2s5-.4 7.5-1.2M12 9.6v4.8M12 14.4l-3.2 6.4M12 14.4l3.2 6.4"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  text:'<path d="M3 19l5.2-14h1.6L15 19M5 14.5h8"/><path d="M19 8v6M16 11h6"/>',
  lh:'<path d="M11 6h10M11 12h10M11 18h10"/><path d="M5 4v16M3 6l2-2 2 2M3 18l2 2 2-2"/>',
  spacing:'<path d="M8.5 16l3.5-10 3.5 10M9.7 12.8h4.6"/><path d="M2 12h3M2 12l1.5-1.5M2 12l1.5 1.5M22 12h-3M22 12l-1.5-1.5M22 12l-1.5 1.5"/>',
  font:'<path d="M3 18l5-12 5 12M5 14h6"/><circle cx="17.5" cy="15" r="3"/><path d="M20.5 12v6"/>',
  align:'<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  contrast:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  links:'<path d="M10 13.5a4.5 4.5 0 0 0 6.8.5l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.6"/><path d="M14 10.5a4.5 4.5 0 0 0-6.8-.5l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6"/>',
  cursor:'<path d="M5 3l14 7.5-6.2 1.8L10 19z"/>',
  focus:'<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
  speaker:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  guide:'<path d="M3 4h18M3 20h18" opacity=".45"/><rect x="2.5" y="9" width="19" height="6" rx="1.5"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>',
  pause:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7M14 8.5v7"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  book:'<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
  eye:'<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  wave:'<path d="M2 12c2.5 0 2.5-4 5-4s2.5 8 5 8 2.5-8 5-8 2.5 4 5 4"/>',
  play:'<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  pausebar:'<path d="M8 5v14M16 5v14" stroke-width="3.2"/>',
  stop:'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  reset:'<path d="M4 4v5h5"/><path d="M5.5 15a7.5 7.5 0 1 0 1.3-7.8L4 9"/>',
  hide:'<path d="M3 3l18 18M10.6 5.6A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 6.5 10 6.5a9.5 9.5 0 0 0 4.4-1.1"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chev:'<path d="M6 9l6 6 6-6"/>'
};
const icon=(n,cls)=>`<svg class="${cls||'a11y-ic'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n]}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------------------------------------------------------------- read aloud engine */
const synth=TTS?window.speechSynthesis:null;
const HL=!!(window.Highlight&&window.CSS&&CSS.highlights);
const BLOCK='h1,h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,figcaption,td,th,.qz-opt';
const R={q:[],i:0,c:0,run:0,active:false,paused:false,el:null,src:null,u:null};
const blockCache=new WeakMap();
function blockOf(el,stop){
  while(el&&el!==stop){
    let d=blockCache.get(el);
    if(!d){d=getComputedStyle(el).display;blockCache.set(el,d)}
    if(d!=='inline'&&d!=='contents')return el;
    el=el.parentElement;
  }
  return stop;
}
// text of a range plus a map back to the DOM text nodes, so spoken words can be highlighted
function mapRange(range,owner){
  let base=range.commonAncestorContainer;
  if(base.nodeType!==1)base=base.parentElement;
  const w=document.createTreeWalker(base,NodeFilter.SHOW_TEXT,{acceptNode(n){
    if(!range.intersectsNode(n))return NodeFilter.FILTER_REJECT;
    const p=n.parentElement;
    if(!p||p.closest('script,style,noscript,template,.a11y-ui,[aria-hidden="true"],[hidden]'))return NodeFilter.FILTER_REJECT;
    if(owner&&p.closest(BLOCK)!==owner)return NodeFilter.FILTER_REJECT;
    if(!p.getClientRects().length)return NodeFilter.FILTER_REJECT;
    return NodeFilter.FILTER_ACCEPT;
  }});
  let text='',prev=null;const segs=[];
  for(let n=w.nextNode();n;n=w.nextNode()){
    let a=0,b=n.data.length;
    if(n===range.startContainer)a=range.startOffset;
    if(n===range.endContainer)b=range.endOffset;
    const s=n.data.slice(a,b);
    if(!s)continue;
    const blk=blockOf(n.parentElement,base);
    if(text.trim()&&prev!==blk&&s.trim()){const t=text.trimEnd();text+=/[.!?:;,]$/.test(t)?' ':'. '}
    if(s.trim())prev=blk;
    segs.push({node:n,start:text.length,end:text.length+s.length,off:a});
    text+=s;
  }
  return {text,segs};
}
// sentence-sized pieces (Chrome stops long utterances) with their offsets
function chunks(text){
  const out=[],re=/[^.!?\n]+(?:[.!?]+["'”’)\]]*)?|\n+/g;let m;
  while((m=re.exec(text))){
    let s=m.index;const end=s+m[0].length;
    while(end-s>220){
      let cut=text.lastIndexOf(' ',s+200);
      if(cut<=s)cut=s+200;
      out.push({s,e:cut});s=cut;
    }
    out.push({s,e:end});
  }
  return out.filter(c=>/[\p{L}\p{N}]/u.test(text.slice(c.s,c.e)));
}
function itemFromRange(range,el,owner){
  const m=mapRange(range,owner);
  if(!m.text.trim())return null;
  return {el,text:m.text,segs:m.segs,chunks:chunks(m.text),lang:langOf(el||m.segs[0]?.node?.parentElement)};
}
function itemFromEl(el,owner){
  if(!el)return null;
  const r=document.createRange();r.selectNodeContents(el);
  return itemFromRange(r,el,owner?el:null);
}
const visible=el=>!!el.getClientRects().length&&!el.closest('.a11y-ui,[aria-hidden="true"],[hidden]');
function blocks(root){
  if(!root)return [];
  const els=[...root.querySelectorAll(BLOCK)].filter(el=>visible(el)&&!el.closest('nav,.doc-toc'));
  const items=els.map(el=>itemFromEl(el,true)).filter(Boolean);
  if(items.length)return items;
  const one=itemFromEl(root,false);
  return one?[one]:[];
}
function itemsFor(kind){
  const q=s=>document.querySelector(s);
  if(kind==='brief')return blocks(q('#brief-host .brief-doc'));
  if(kind==='report')return blocks(q('#report-host .rp-doc'));
  if(kind==='flash'){
    const c=q('#fc-live');if(!c)return blocks(q('#flash-host'));
    const face=c.querySelector(c.dataset.flipped==='true'?'.fc-face--back':'.fc-face:not(.fc-face--back)');
    return [itemFromEl(face&&face.querySelector('p, .fc-face__a'),false)].filter(Boolean);
  }
  if(kind==='quiz'){
    const card=q('#quiz-host .qz-card');if(!card)return blocks(q('#quiz-host'));
    // the question, then each option's words (not its letter or ✓/✗ mark), then any feedback shown
    const fb=q('#qz-live-fb');
    return [q('#qz-h'),...[...card.querySelectorAll('.qz-opt')].map(o=>o.querySelector('.qz-opt__t')||o),fb&&fb.textContent.trim()?fb:null].map(el=>el&&itemFromEl(el,false)).filter(Boolean);
  }
  // whole page: on /app the visible tab panel, elsewhere <main>
  const panel=q('.ws-panel[data-on]:not(#ws-zero):not(#ws-working)')||q('.ws-panel[data-on]');
  if(panel){
    if(panel.id==='panel-flash'&&q('#fc-live'))return itemsFor('flash');
    if(panel.id==='panel-quiz'&&q('#quiz-host .qz-card'))return itemsFor('quiz');
    return blocks(panel);
  }
  return blocks(q('main')||document.body);
}
function voices(){return synth?synth.getVoices():[]}
/* language of a piece of text: nearest lang="…" (a brief can differ from the page), else the page */
function langOf(el){const n=el&&el.closest?el.closest('[lang]'):null;return ((n&&n.getAttribute('lang'))||PAGE_LANG).slice(0,2).toLowerCase()}
const vlang=v=>(v.lang||'').toLowerCase().replace('_','-');
/* best voice for a language. Marathi falls back to a Hindi voice (same script; many devices have no Marathi voice).
   {voice, exact, missing}: missing = the device lists voices but none can read this language */
function voiceFor(lang){
  const vs=voices();
  if(!vs.length)return {voice:null,exact:false,missing:false};
  if(S.voice){const v=vs.find(v=>v.name===S.voice);if(v&&vlang(v).startsWith(lang))return {voice:v,exact:true,missing:false}}
  let mine=vs.filter(v=>vlang(v).startsWith(lang)),exact=true;
  if(!mine.length&&lang==='mr'){mine=vs.filter(v=>vlang(v).startsWith('hi'));exact=false}
  if(!mine.length)return {voice:null,exact:false,missing:true};
  // local voices send word-boundary events, so word highlighting works
  const v=mine.find(v=>v.localService&&v.default)||mine.find(v=>v.localService)||mine.find(v=>v.default)||mine[0];
  return {voice:v,exact,missing:false};
}
const rate=()=>S.rate||1;
function rangeFor(it,s,e){
  const segs=it.segs;let a=null,b=null;
  for(const g of segs){if(!a&&g.end>s)a=g;if(g.start<e)b=g}
  if(!a||!b)return null;
  try{
    const r=document.createRange();
    r.setStart(a.node,a.off+Math.max(0,s-a.start));
    r.setEnd(b.node,b.off+Math.min(b.end,e)-b.start);
    return r;
  }catch(err){return null}
}
function hl(name,it,s,e){
  if(!HL)return;
  if(!it){CSS.highlights.delete(name);return}
  const r=rangeFor(it,s,e);
  if(r)CSS.highlights.set(name,new Highlight(r));else CSS.highlights.delete(name);
}
function readItems(items,src){
  if(!TTS)return;
  stopReading(true);
  R.q=items.filter(it=>it&&it.chunks.length);
  if(!R.q.length){announce(T('a11y.nothing'));return}
  // no voice on this device can read the language: say so (and how to get one) instead of reading gibberish
  const lang=R.q[0].lang||PAGE_LANG,vf=voiceFor(lang);
  if(vf.missing){
    R.q=[];
    noVoice=lang;showPlayer();
    announce(T('a11y.no_voice'));
    return;
  }
  noVoice=null;
  R.i=0;R.c=0;R.active=true;R.paused=false;R.src=src||null;
  markListen();showPlayer();
  speakCur();
}
function inView(el){const r=el.getBoundingClientRect();return r.top>=60&&r.bottom<=innerHeight-80}
function speakCur(){
  const it=R.q[R.i];
  if(!it){stopReading();announce(T('a11y.finished'));return}
  const ch=it.chunks[R.c];
  if(!ch){R.i++;R.c=0;speakCur();return}
  if(R.el!==it.el){
    if(R.el)R.el.classList.remove('a11y-reading');
    R.el=it.el;
    if(R.el&&R.el.isConnected){
      R.el.classList.add('a11y-reading');
      if(!inView(R.el))R.el.scrollIntoView({block:'center',behavior:motionOff()?'auto':'smooth'});
    }
  }
  const u=new SpeechSynthesisUtterance(it.text.slice(ch.s,ch.e).replace(/\s+/g,' '));
  // the spoken string has whitespace collapsed; keep a map from spoken index to source index
  const src=it.text.slice(ch.s,ch.e),idx=[];
  {let prevWs=false;for(let i=0;i<src.length;i++){const ws=/\s/.test(src[i]);if(ws&&prevWs)continue;idx.push(i);prevWs=ws}}
  u.rate=rate();
  const lang=it.lang||PAGE_LANG,vf=voiceFor(lang);
  u.lang=SPEECH[lang]||lang;
  if(vf.voice){try{u.voice=vf.voice;u.lang=vf.voice.lang}catch(e){}}
  const run=R.run;
  u.onstart=()=>{if(run!==R.run)return;hl('a11y-sent',it,ch.s,ch.e);hl('a11y-word',null)};
  u.onboundary=e=>{
    if(run!==R.run||(e.name&&e.name!=='word'))return;
    const g=ch.s+(idx[e.charIndex]??e.charIndex);
    let len=e.charLength;
    if(!len){const m=/^[\p{L}\p{N}'’-]+/u.exec(it.text.slice(g));len=m?m[0].length:1}
    hl('a11y-word',it,g,g+len);
  };
  u.onend=()=>{if(run!==R.run)return;R.c++;speakCur()};
  u.onerror=e=>{if(run!==R.run||e.error==='interrupted'||e.error==='canceled')return;R.c++;speakCur()};
  R.u=u;
  synth.speak(u);
  if(synth.paused)synth.resume();
}
function stopReading(silent){
  R.run++;
  if(synth&&(synth.speaking||synth.pending))synth.cancel();
  hl('a11y-sent',null);hl('a11y-word',null);
  if(R.el)R.el.classList.remove('a11y-reading');
  const was=R.active;
  R.el=null;R.active=false;R.paused=false;R.u=null;R.q=[];R.src=null;
  markListen();
  if(!silent){noVoice=null;hidePlayer();if(was)announce(T('a11y.stopped'))}
  return was;
}
function togglePause(){
  if(!R.active)return;
  if(R.paused){synth.resume();R.paused=false}else{synth.pause();R.paused=true}
  updatePlayer();
}
function setRate(r){
  S.rate=r;save();
  if(R.active&&!R.paused){R.run++;synth.cancel();speakCur()}
  syncRateSelects();
}
function markListen(){
  document.querySelectorAll('[data-listen]').forEach(b=>b.setAttribute('aria-pressed',String(R.active&&R.src===b.dataset.listen)));
}

/* ---------------------------------------------------------------- UI */
let live,rootEl,fab,panel,scrim,opener=null,lastFocus=null,hintEl,player,selBtn,ruler,maskT,maskB,barBtn;
function announce(msg){if(!live)return;live.textContent='';setTimeout(()=>{live.textContent=msg},30)}
const levelLabel=o=>{const v=val(o.k);return o.lv?(v?o.lv[v-1]:T('a11y.off')):(v?T('a11y.on'):(o.hint||T('a11y.off')))};
function cardHTML(o){
  const dots=o.lv?`<span class="a11y-dots" aria-hidden="true">${o.lv.map((_,i)=>`<i data-i="${i+1}"></i>`).join('')}</span>`:'';
  return `<button type="button" class="a11y-card" data-opt="${o.k}" aria-describedby="a11y-dev-${o.k}">
    <span class="a11y-card__ic">${icon(o.icon)}</span>
    <span class="a11y-card__check">${icon('check')}</span>
    <span class="a11y-card__label">${o.label}</span>
    <span class="a11y-card__val"></span>${dots}
    <span class="a11y-card__dev" id="a11y-dev-${o.k}"></span>
  </button>`;
}
function build(){
  const isApp=!!document.querySelector('[data-a11y-open]');
  barBtn=document.querySelector('[data-a11y-open]');
  rootEl=document.createElement('div');
  rootEl.className='a11y-ui a11y-root'+(isApp?' a11y-root--bar':'');
  rootEl.id='a11y-root';
  const sec=(id,title,body,extra)=>`<section class="a11y-sec" aria-labelledby="a11y-h-${id}"><h3 class="a11y-sec__h" id="a11y-h-${id}">${title}</h3>${extra||''}<div class="a11y-grid">${body}</div></section>`;
  const cards=s=>OPTS.filter(o=>o.s===s&&(!o.tts||TTS)).map(cardHTML).join('');
  const profiles=PROFILES.map(p=>`<button type="button" class="a11y-prof" data-prof="${p.id}">
      <span class="a11y-prof__ic">${icon(p.icon)}</span>
      <span class="a11y-prof__txt"><strong>${p.label}</strong><span>${p.sub}</span></span>
      <span class="a11y-switch" aria-hidden="true"><i></i></span>
    </button>`).join('');
  const studyExtra=TTS?`<button type="button" class="a11y-readpage" data-a11y-readpage>${icon('play')}<span>${esc(T('a11y.read_page'))}</span></button>`:`<p class="a11y-note">${esc(T('a11y.no_tts'))}</p>`;
  const voiceRow=TTS?`<div class="a11y-voice">
    <div class="a11y-vp">
      <span class="a11y-voice__lab" id="a11y-vp-lab">${esc(T('a11y.voice'))}</span>
      <button type="button" class="a11y-vp__trig" data-a11y-voice aria-haspopup="listbox" aria-expanded="false" aria-controls="a11y-vp-pop" aria-labelledby="a11y-vp-lab a11y-vp-cur"><span class="a11y-vp__cur" id="a11y-vp-cur"></span>${icon('chev','a11y-vp__chev')}</button>
      <div class="a11y-vp__scrim" hidden></div>
      <div class="a11y-vp__pop" id="a11y-vp-pop" hidden>
        <div class="a11y-vp__head"><strong id="a11y-vp-title">${esc(T('a11y.voice_pick'))}</strong><button type="button" class="a11y-vp__x" data-vp-close aria-label="${esc(T('a11y.close_label'))}">${icon('close')}</button></div>
        <div class="a11y-vp__list" id="a11y-vp-list" role="listbox" tabindex="0" aria-labelledby="a11y-vp-title" aria-describedby="a11y-vp-keys"></div>
        <p class="a11y-sr" id="a11y-vp-keys">${esc(T('a11y.voice_keys'))}</p>
        <div class="a11y-vp__note" data-vp-note></div>
        <button type="button" class="a11y-vp__all" data-vp-all aria-pressed="false"><span>${esc(T('a11y.voice_all'))}</span><span class="a11y-switch" aria-hidden="true"><i></i></span></button>
      </div>
    </div>
    <div class="a11y-speed"><span class="a11y-voice__lab" id="a11y-speed-lab">${esc(T('a11y.speed'))}</span><div class="a11y-seg" role="radiogroup" aria-labelledby="a11y-speed-lab">${RATES.map(r=>`<button type="button" role="radio" data-rate="${r}" aria-checked="false" tabindex="-1">${r}×</button>`).join('')}</div></div>
  </div><div class="a11y-vh-slot" data-vh-slot="panel"></div>`:'';
  rootEl.innerHTML=`
  ${isApp?'':`<button type="button" class="a11y-fab" aria-label="${esc(T('a11y.open_label'))}" aria-haspopup="dialog" aria-expanded="false" aria-controls="a11y-panel" aria-keyshortcuts="Alt+A">${icon('person','a11y-fab__ic')}</button>`}
  <div class="a11y-scrim" hidden></div>
  <div class="a11y-panel" id="a11y-panel" role="dialog" aria-modal="true" aria-labelledby="a11y-title" aria-describedby="a11y-saved" hidden>
    <div class="a11y-head">
      <span class="a11y-head__ic">${icon('person')}</span>
      <div class="a11y-head__txt"><h2 id="a11y-title" class="serif-accent" tabindex="-1">${esc(T('a11y.title'))}</h2><p id="a11y-saved">${esc(T('a11y.saved_browser'))}</p></div>
      <button type="button" class="a11y-x" data-a11y-close aria-label="${esc(T('a11y.close_label'))}">${icon('close')}</button>
    </div>
    <div class="a11y-body">
      <section class="a11y-sec" aria-labelledby="a11y-h-prof"><h3 class="a11y-sec__h" id="a11y-h-prof">${esc(T('a11y.sec_profiles'))}</h3><div class="a11y-profs">${profiles}</div></section>
      ${sec('text',esc(T('a11y.sec_text')),cards('text'))}
      ${sec('see',esc(T('a11y.sec_see')),cards('see'))}
      <section class="a11y-sec" aria-labelledby="a11y-h-study"><h3 class="a11y-sec__h" id="a11y-h-study">${esc(T('a11y.sec_study'))}</h3>${studyExtra}
        <div class="a11y-grid">${cards('study')}
          <button type="button" class="a11y-card a11y-card--wide" data-a11y-outline aria-expanded="false" aria-controls="a11y-outline">
            <span class="a11y-card__ic">${icon('list')}</span><span class="a11y-card__label">${esc(T('a11y.outline'))}</span><span class="a11y-card__val">${esc(T('a11y.outline_sub'))}</span><span class="a11y-chev">${icon('chev')}</span>
          </button>
        </div>
        <div class="a11y-outline" id="a11y-outline" hidden></div>
        ${voiceRow}
      </section>
      <section class="a11y-sec a11y-keys" aria-labelledby="a11y-h-keys"><h3 class="a11y-sec__h" id="a11y-h-keys">${esc(T('a11y.sec_keys'))}</h3>
        <dl>
          <div><dt><kbd>Alt</kbd> + <kbd>A</kbd></dt><dd>${esc(T('a11y.keys_panel'))}</dd></div>
          <div><dt><kbd>Tab</kbd> / <kbd>${esc(T('a11y.key_shift'))}</kbd> + <kbd>Tab</kbd></dt><dd>${esc(T('a11y.keys_move'))}</dd></div>
          <div><dt><kbd>Esc</kbd></dt><dd>${esc(T('a11y.keys_close'))}</dd></div>
          ${isApp?`<div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>${esc(T('a11y.keys_tabs'))}</dd></div>
          <div><dt><kbd>${esc(T('a11y.key_space'))}</kbd></dt><dd>${esc(T('a11y.keys_card'))}</dd></div>`:''}
        </dl>
        <p class="a11y-foot-note">${esc(T('a11y.sr_note'))}</p>
      </section>
    </div>
    <div class="a11y-foot">
      <div class="a11y-foot__btns">
        <button type="button" class="a11y-btn" data-a11y-reset>${icon('reset')}<span>${esc(T('a11y.reset'))}</span></button>
        ${isApp?'':`<button type="button" class="a11y-btn a11y-btn--ghost" data-a11y-hide>${icon('hide')}<span>${esc(T('a11y.hide_btn'))}</span></button>`}
      </div>
      <p class="a11y-hint-line">${esc(T(isApp?'a11y.tip_app':'a11y.tip_site'))}</p>
    </div>
  </div>
  <div class="a11y-sr" role="status" aria-live="polite"></div>`;
  document.body.appendChild(rootEl);
  live=rootEl.querySelector('[role="status"]');
  fab=rootEl.querySelector('.a11y-fab');
  panel=rootEl.querySelector('.a11y-panel');
  scrim=rootEl.querySelector('.a11y-scrim');

  // reading tools live outside the panel
  const extra=document.createElement('div');
  extra.className='a11y-ui a11y-tools';
  extra.innerHTML=`<div class="a11y-ruler" hidden></div><div class="a11y-mask a11y-mask--t" hidden></div><div class="a11y-mask a11y-mask--b" hidden></div>
  <button type="button" class="a11y-selread" hidden>${icon('speaker')}<span>${esc(T('a11y.read'))}</span></button>
  <div class="a11y-player" role="region" aria-label="${esc(T('a11y.player'))}" hidden>
    <span class="a11y-player__ic">${icon('speaker')}</span>
    <span class="a11y-player__st" aria-live="polite">${esc(T('a11y.reading'))}</span>
    <button type="button" class="a11y-pbtn" data-p="pause" aria-label="${esc(T('a11y.pause'))}">${icon('pausebar')}</button>
    <button type="button" class="a11y-pbtn" data-p="stop" aria-label="${esc(T('a11y.stop'))}">${icon('stop')}</button>
    <button type="button" class="a11y-pbtn a11y-pspeed" data-a11y-ratecycle></button>
    <div class="a11y-vh-slot" data-vh-slot="player"></div>
  </div>`;
  document.body.appendChild(extra);
  [ruler,maskT,maskB]=['.a11y-ruler','.a11y-mask--t','.a11y-mask--b'].map(s=>extra.querySelector(s));
  selBtn=extra.querySelector('.a11y-selread');
  player=extra.querySelector('.a11y-player');

  // events
  fab&&fab.addEventListener('click',()=>isClosed()?openPanel(fab):closePanel());
  document.addEventListener('click',e=>{
    const b=e.target.closest&&e.target.closest('[data-a11y-open]');
    if(b){e.preventDefault();isClosed()?openPanel(b):closePanel()}
  });
  scrim.addEventListener('click',()=>closePanel());
  panel.addEventListener('keydown',trap);
  panel.addEventListener('click',onPanelClick);
  wireVoicePicker();
  player.addEventListener('click',e=>{
    if(e.target.closest('[data-a11y-ratecycle]')){setRate(RATES[(RATES.indexOf(rate())+1)%RATES.length]);announce(T('a11y.rate_now',{rate:rate()+'×'}));return}
    const b=e.target.closest('[data-p]');if(!b)return;
    if(b.dataset.p==='pause')togglePause();else stopReading();
  });
  selBtn.addEventListener('mousedown',e=>e.preventDefault());
  selBtn.addEventListener('click',()=>{
    const it=selRange&&itemFromRange(selRange,null,null);
    hideSel();
    if(it)readItems([it],'selection');
  });
  if(synth&&'onvoiceschanged' in synth)synth.addEventListener('voiceschanged',fillVoices);
  fillVoices();
  ['(prefers-reduced-motion: reduce)','(prefers-contrast: more)'].forEach(q=>{try{const m=origMM(q);m.addEventListener&&m.addEventListener('change',apply)}catch(e){}});

  ui.built=true;
  if(fab&&store.get(HIDE,true)==='1')rootEl.classList.add('a11y-root--hidden');
  refreshUI();
  maybeHint();
}

function refreshUI(){
  if(!ui.built)return;
  panel.querySelectorAll('[data-opt]').forEach(b=>{
    const o=OPT[b.dataset.opt],v=val(o.k),on=!!v;
    b.setAttribute('aria-pressed',String(on));
    b.querySelector('.a11y-card__val').textContent=levelLabel(o);
    if(o.lv){
      b.setAttribute('aria-label',v?T('a11y.level_aria',{label:o.label,n:v,total:o.lv.length,level:o.lv[v-1]}):T('a11y.off_aria',{label:o.label,level:o.lv[0]}));
      b.querySelectorAll('.a11y-dots i').forEach(d=>d.classList.toggle('on',Number(d.dataset.i)<=v));
    }
    const dev=b.querySelector('.a11y-card__dev');
    dev.textContent=fromDevice(o.k)?T('a11y.from_device'):'';
  });
  panel.querySelectorAll('[data-prof]').forEach(b=>{
    const p=PROFILES.find(x=>x.id===b.dataset.prof);
    b.setAttribute('aria-pressed',String(profileOn(p)));
  });
  const saved=panel.querySelector('#a11y-saved');
  saved.textContent=T(signedIn?'a11y.saved_account':'a11y.saved_browser');
  const hideB=panel.querySelector('[data-a11y-hide] span');
  if(hideB)hideB.textContent=T(rootEl.classList.contains('a11y-root--hidden')?'a11y.show_btn':'a11y.hide_btn');
  renderVoiceHelp();
  syncRateSelects();
  drawGuide();
  if(!val('read'))hideSel();
}
/* speed: a segmented radio group in the panel, a small cycling button in the player */
function syncRateSelects(){
  const r=rate();
  document.querySelectorAll('.a11y-seg [data-rate]').forEach(b=>{const on=Number(b.dataset.rate)===r;b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1});
  document.querySelectorAll('[data-a11y-ratecycle]').forEach(b=>{b.textContent=r+'×';b.setAttribute('aria-label',T('a11y.rate_now',{rate:r+'×'}))});
  vpLabel();
}
function fillVoices(){
  vpLabel();
  if(VP.open){const keep=VP.opts[VP.active];vpRender();const i=keep?VP.opts.findIndex(o=>o.value===keep.value):0;vpSetActive(i<0?0:i,false)}
  renderVoiceHelp();
}

/* ---------------------------------------------------------------- voice picker
   A listbox instead of the native <select>: by default only voices for Edusion's four languages,
   grouped by language (the note's language first), names cleaned up, a short sample per voice.
   A popover on desktop, a bottom sheet on phones (same motion.js sheet as the panel).
   The saved value is unchanged: S.voice is the voice's name, or absent for Automatic. */
const LANGS4=['en','hi','mr','es'];
const SAMPLE={en:'Hello. This is how your notes will sound.',hi:'नमस्ते। आपके नोट्स इस आवाज़ में ऐसे सुनाई देंगे।',mr:'नमस्कार. तुमच्या नोट्स या आवाजात अशा ऐकू येतील.',es:'Hola. Así sonarán tus apuntes con esta voz.'};
const VP={open:false,all:false,active:-1,opts:[],ta:'',taT:0,pv:null,trig:null,pop:null,list:null,scrim:null,wired:false};
const vcode=v=>vlang(v).split('-')[0];
function noteLang(){
  const el=document.querySelector('.ws-panel[data-on] [lang]');
  const l=el?(el.getAttribute('lang')||'').slice(0,2).toLowerCase():'';
  return LANGS4.includes(l)?l:PAGE_LANG;
}
const langOrder=()=>[...new Set([noteLang(),PAGE_LANG,...LANGS4])].filter(l=>LANGS4.includes(l));
let langNames=null;
function langName(code){
  if(LANGS4.includes(code))return T('lang.'+code);
  try{langNames=langNames||new Intl.DisplayNames([I18N.locale||PAGE_LANG],{type:'language'});return langNames.of(code)||code}catch(e){return code}
}
/* "Microsoft Aria Online (Natural) - English (United States)" → Aria · tags Natural, Microsoft · region US */
function voiceInfo(v){
  let n=String(v.name||''),vendor='',natural=false;
  const m=/^(Microsoft|Google|Apple)\s+/i.exec(n);
  if(m){vendor=m[1];n=n.slice(m[0].length)}
  n=n.replace(/\s+-\s+.*$/,'');
  if(/\bOnline\b|\(Natural\)/i.test(n)){natural=true;n=n.replace(/\bOnline\b/i,'').replace(/\(Natural\)/i,'')}
  n=n.replace(/\((Enhanced|Premium)\)/i,'').replace(/^(US|UK)\s+/,'').replace(/\s+de (Estados Unidos|España|México)$/i,'').replace(/\s+/g,' ').trim();
  const r=(vlang(v).split('-')[1]||'').toUpperCase();
  return {name:n||langName(vcode(v)),vendor,natural,region:r==='GB'?'UK':r};
}
const vpCurrent=()=>S.voice&&voices().some(v=>v.name===S.voice)?S.voice:'';
function vpGroups(){
  const vs=voices(),groups=langOrder().map(l=>({lang:l,name:langName(l),voices:vs.filter(v=>vcode(v)===l)}));
  if(VP.all){
    const rest=new Map();
    vs.filter(v=>!LANGS4.includes(vcode(v))).forEach(v=>{const c=vcode(v);if(!rest.has(c))rest.set(c,[]);rest.get(c).push(v)});
    [...rest].map(([l,g])=>({lang:l,name:langName(l),voices:g})).sort((a,b)=>a.name.localeCompare(b.name)).forEach(g=>groups.push(g));
  }
  groups.forEach(g=>{
    g.voices=g.voices.map(v=>({v,info:voiceInfo(v)})).sort((a,b)=>(b.info.natural-a.info.natural)||(b.v.default-a.v.default)||a.info.name.localeCompare(b.info.name));
    g.multi=new Set(g.voices.map(x=>x.info.region)).size>1;
  });
  return groups;
}
function vhSteps(lang){
  const name=langName(lang),d=deviceKind();
  if(d==='android')return T('a11y.vh_android',{language:name});
  if(d==='ios')return T('a11y.vh_ios')+(lang==='mr'?' '+T('a11y.vh_ios_mr'):'');
  return T(lang==='hi'||lang==='mr'?'a11y.vh_desktop':'a11y.vh_desktop_any');
}
function vpRender(){
  const cur=vpCurrent(),ck=icon('check','a11y-vp__ck');
  VP.opts=[];
  const opt=(value,name,lang,extra)=>{
    const i=VP.opts.length;
    VP.opts.push({value,name,lang});
    return `<div role="option" id="a11y-vpo-${i}" class="a11y-vp__opt" data-i="${i}" aria-selected="${cur===value}">${ck}<span class="a11y-vp__txt">${extra||''}</span><button type="button" class="a11y-vp__play" data-vp-play="${i}" tabindex="-1" aria-hidden="true">${icon('play')}</button></div>`;
  };
  let h=opt('',T('a11y.voice_auto'),langOrder()[0],`<span class="a11y-vp__name">${esc(T('a11y.voice_auto'))}</span><span class="a11y-vp__sub">${esc(T('a11y.voice_auto_sub'))}</span>`);
  for(const g of vpGroups()){
    if(!g.voices.length)continue;
    const gid='a11y-vpg-'+esc(g.lang);
    h+=`<div role="group" aria-labelledby="${gid}"><div class="a11y-vp__gh" id="${gid}" role="presentation">${esc(g.name)}</div>`;
    for(const {v,info} of g.voices){
      const tags=[g.multi&&info.region?[info.region,'']:null,info.natural?[T('a11y.voice_natural'),'']:null,info.vendor?[info.vendor,' a11y-vp__tag--muted']:null].filter(Boolean)
        .map(([t,c])=>`<span class="a11y-vp__tag${c}">${esc(t)}</span>`).join('');
      h+=opt(v.name,info.name,g.lang,`<span class="a11y-vp__name">${esc(info.name)}</span>${tags?`<span class="a11y-vp__tags">${tags}</span>`:''}`);
    }
    h+='</div>';
  }
  VP.list.innerHTML=h;
  // languages with no voice on this device: one short line and the existing "how to add a voice" steps
  const vs=voices(),miss=langOrder().filter(l=>!vs.some(v=>vcode(v)===l));
  let note='';
  if(!vs.length)note=`<p>${esc(T('a11y.voice_none_any'))}</p>`;
  else if(miss.length){
    const l=miss.includes(noteLang())?noteLang():miss.includes('mr')?'mr':miss[0];
    const line=miss.length===1&&miss[0]==='mr'&&vs.some(v=>vcode(v)==='hi')?T('a11y.vh_fallback'):T('a11y.voice_missing',{languages:miss.map(langName).join(', ')});
    note=`<p>${esc(line)}</p><details class="a11y-vh"><summary>${esc(T('a11y.vh_link',{language:langName(l)}))}</summary><div class="a11y-vh__body"><p>${esc(vhSteps(l))}</p></div></details>`;
  }
  const nb=VP.pop.querySelector('[data-vp-note]');
  nb.innerHTML=note;nb.hidden=!note;
  VP.pop.querySelector('[data-vp-all]').setAttribute('aria-pressed',String(VP.all));
  vpMarkPlaying();
}
function vpLabel(){
  const el=panel&&panel.querySelector('#a11y-vp-cur');if(!el)return;
  const cur=vpCurrent(),v=cur&&voices().find(x=>x.name===cur);
  if(v)el.innerHTML=`<span class="a11y-vp__curname">${esc(voiceInfo(v).name)}</span><span class="a11y-vp__curlang">${esc(langName(vcode(v)))}</span>`;
  else el.innerHTML=`<span class="a11y-vp__curname">${esc(T('a11y.voice_auto_long'))}</span>`;
}
function vpSetActive(i,scroll){
  const n=VP.opts.length;if(!n)return;
  i=Math.max(0,Math.min(n-1,i));VP.active=i;
  VP.list.querySelectorAll('.a11y-vp__opt').forEach(o=>o.classList.toggle('is-active',Number(o.dataset.i)===i));
  VP.list.setAttribute('aria-activedescendant','a11y-vpo-'+i);
  if(scroll!==false){const o=VP.list.querySelector('#a11y-vpo-'+i);if(o)o.scrollIntoView({block:'nearest'})}
}
function vpChoose(i){
  const o=VP.opts[i];if(!o)return;
  if(o.value)S.voice=o.value;else delete S.voice;
  save();vpClose(true);vpLabel();renderVoiceHelp();
  announce(T('a11y.voice_changed'));
  if(R.active&&!R.paused){R.run++;synth.cancel();speakCur()}
}
/* sample sentence in the voice's own language; never moves focus */
function vpPreview(i){
  const o=VP.opts[i];if(!o||!synth)return;
  const again=VP.pv&&VP.pv.i===i;
  vpStopPreview();
  if(again)return;
  if(R.active)stopReading();
  let v=null,lang=o.lang;
  if(o.value){v=voices().find(x=>x.name===o.value);if(!v)return;lang=vcode(v)}
  else v=voiceFor(lang).voice;
  const u=new SpeechSynthesisUtterance(SAMPLE[lang]||SAMPLE.en);
  u.lang=v?v.lang:(SPEECH[lang]||lang);
  if(v){try{u.voice=v}catch(e){}}
  u.rate=rate();
  const done=()=>{if(VP.pv&&VP.pv.u===u){VP.pv=null;vpMarkPlaying()}};
  u.onend=done;u.onerror=done;
  VP.pv={i,u};vpMarkPlaying();
  synth.speak(u);
  if(synth.paused)synth.resume();
}
function vpStopPreview(){if(!VP.pv)return;VP.pv=null;try{synth.cancel()}catch(e){}vpMarkPlaying()}
function vpMarkPlaying(){
  if(!VP.list)return;
  VP.list.querySelectorAll('[data-vp-play]').forEach(b=>{
    const on=!!VP.pv&&Number(b.dataset.vpPlay)===VP.pv.i;
    if(b.classList.contains('is-playing')!==on||!b.firstChild){b.classList.toggle('is-playing',on);b.innerHTML=icon(on?'stop':'play')}
  });
}
const vpSheet=()=>getComputedStyle(VP.pop).getPropertyValue('--sheet').trim()==='1';
function vpPlace(sheet){
  VP.pop.classList.remove('is-up');VP.pop.style.maxHeight='';
  if(sheet)return;
  const body=panel.querySelector('.a11y-body');
  let br=body.getBoundingClientRect(),tr=VP.trig.getBoundingClientRect();
  // not enough room under the trigger: scroll the panel so the trigger sits near its top first
  if(br.bottom-tr.bottom<440){body.scrollTop+=tr.top-br.top-34;br=body.getBoundingClientRect();tr=VP.trig.getBoundingClientRect()}
  const below=br.bottom-tr.bottom-12,above=tr.top-br.top-12,up=below<320&&above>below;
  VP.pop.classList.toggle('is-up',up);
  VP.pop.style.maxHeight=Math.round(Math.max(240,Math.min(420,up?above:below)))+'px';
}
function vpOutside(e){
  if(!VP.open)return;
  if(e.target===VP.scrim){e.preventDefault();vpClose(true);return}
  if(!VP.pop.contains(e.target)&&!VP.trig.contains(e.target))vpClose(false);
}
function vpOpen(){
  if(VP.open||!VP.pop)return;
  if(!VP.wired&&MO()){
    VP.wired=true;
    MO().sheet(VP.pop,{enabled:()=>VP.open&&vpSheet(),scroller:()=>VP.list,handle:'.a11y-vp__head',scrim:VP.scrim,close:()=>vpClose(true,true)});
  }
  const sv=S.voice&&voices().find(x=>x.name===S.voice);
  if(sv&&!LANGS4.includes(vcode(sv)))VP.all=true;
  VP.open=true;
  vpRender();
  VP.pop.hidden=false;
  const sheet=vpSheet();
  VP.scrim.hidden=!sheet;
  VP.trig.setAttribute('aria-expanded','true');
  vpPlace(sheet);
  if(MO())MO().present(VP.pop,sheet?VP.scrim:null);
  const sel=VP.opts.findIndex(o=>o.value===vpCurrent());
  vpSetActive(sel<0?0:sel,false);
  VP.list.focus({preventScroll:true});
  requestAnimationFrame(()=>{const o=VP.list.querySelector('.is-active');if(o)o.scrollIntoView({block:'nearest'})});
  document.addEventListener('pointerdown',vpOutside,true);
}
function vpClose(focus,instant){
  if(!VP.open)return;
  VP.open=false;
  vpStopPreview();
  document.removeEventListener('pointerdown',vpOutside,true);
  VP.trig.setAttribute('aria-expanded','false');
  const hide=()=>{if(VP.open)return;VP.pop.hidden=true;VP.scrim.hidden=true;VP.pop.style.transform=''};
  if(instant||!MO())hide();else MO().dismiss(VP.pop,VP.scrim.hidden?null:VP.scrim,hide);
  if(focus)VP.trig.focus({preventScroll:true});
}
function vpTypeahead(ch){
  clearTimeout(VP.taT);
  VP.ta+=ch.toLowerCase();
  VP.taT=setTimeout(()=>{VP.ta=''},700);
  const n=VP.opts.length,same=[...VP.ta].every(c=>c===VP.ta[0]),q=same?VP.ta[0]:VP.ta;
  const start=same?VP.active+1:VP.active;
  for(let k=0;k<n;k++){const i=(start+k)%n;if(VP.opts[i].name.toLowerCase().startsWith(q)){vpSetActive(i);return}}
}
function wireVoicePicker(){
  VP.trig=panel.querySelector('[data-a11y-voice]');
  if(!VP.trig)return;
  VP.pop=panel.querySelector('.a11y-vp__pop');
  VP.list=VP.pop.querySelector('[role="listbox"]');
  VP.scrim=panel.querySelector('.a11y-vp__scrim');
  VP.trig.addEventListener('click',()=>VP.open?vpClose(true):vpOpen());
  VP.trig.addEventListener('keydown',e=>{if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!VP.open){e.preventDefault();vpOpen()}});
  // the panel is itself a draggable sheet on phones: keep touches in the picker from dragging it
  [VP.pop,VP.scrim].forEach(el=>['touchstart','touchmove','touchend','touchcancel'].forEach(t=>el.addEventListener(t,e=>e.stopPropagation(),{passive:true})));
  VP.pop.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();vpClose(true);return}
    if(e.key!=='Tab')return;
    e.stopPropagation();
    const f=[...VP.pop.querySelectorAll('[role="listbox"],summary,button:not([tabindex="-1"])')].filter(x=>x.getClientRects().length);
    if(!f.length)return;
    const i=f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus();
  });
  VP.pop.addEventListener('click',e=>{
    if(e.target.closest('[data-vp-close]')){vpClose(true);return}
    if(e.target.closest('[data-vp-all]')){
      const keep=VP.opts[VP.active];
      VP.all=!VP.all;vpRender();
      const i=keep?VP.opts.findIndex(o=>o.value===keep.value):0;vpSetActive(i<0?0:i,false);
      return;
    }
  });
  VP.list.addEventListener('mousedown',e=>{if(e.target.closest('[data-vp-play]'))e.preventDefault()});
  VP.list.addEventListener('pointerdown',e=>{if(e.target.closest('[data-vp-play]')&&e.pointerType!=='mouse')e.preventDefault()});
  VP.list.addEventListener('click',e=>{
    const p=e.target.closest('[data-vp-play]');
    if(p){e.stopPropagation();vpPreview(Number(p.dataset.vpPlay));return}
    const o=e.target.closest('[role="option"]');
    if(o)vpChoose(Number(o.dataset.i));
  });
  VP.list.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse')return;
    const o=e.target.closest('[role="option"]');
    if(o&&Number(o.dataset.i)!==VP.active)vpSetActive(Number(o.dataset.i),false);
  });
  VP.list.addEventListener('keydown',e=>{
    const k=e.key,step={ArrowDown:1,ArrowUp:-1,PageDown:8,PageUp:-8}[k];
    if(step){e.preventDefault();vpSetActive(VP.active+step);return}
    if(k==='Home'||k==='End'){e.preventDefault();vpSetActive(k==='Home'?0:VP.opts.length-1);return}
    if(k==='Enter'){e.preventDefault();vpChoose(VP.active);return}
    if(k===' '&&!VP.ta){e.preventDefault();vpPreview(VP.active);return}
    if(k.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();vpTypeahead(k)}
  });
  // speed: radio group with roving focus
  const seg=panel.querySelector('.a11y-seg');
  seg.addEventListener('click',e=>{const b=e.target.closest('[data-rate]');if(b)setRate(Number(b.dataset.rate))});
  seg.addEventListener('keydown',e=>{
    const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;
    e.preventDefault();
    const rtl=getComputedStyle(seg).direction==='rtl'&&(e.key==='ArrowRight'||e.key==='ArrowLeft')?-1:1;
    const i=Math.max(0,Math.min(RATES.length-1,RATES.indexOf(rate())+d*rtl));
    setRate(RATES[i]);
    const b=seg.querySelector(`[data-rate="${RATES[i]}"]`);if(b)b.focus();
  });
}

function onPanelClick(e){
  const t=e.target.closest('button');if(!t)return;
  if(t.matches('[data-a11y-close]'))return closePanel();
  if(t.dataset.opt){
    const o=OPT[t.dataset.opt],v=val(o.k);
    setOpt(o.k,o.lv?(v+1)%(o.lv.length+1):!v);
    return;
  }
  if(t.dataset.prof)return toggleProfile(PROFILES.find(p=>p.id===t.dataset.prof));
  if(t.matches('[data-a11y-reset]'))return resetAll();
  if(t.matches('[data-a11y-hide]')){
    const hidden=!rootEl.classList.contains('a11y-root--hidden');
    rootEl.classList.toggle('a11y-root--hidden',hidden);
    if(hidden)store.set(HIDE,'1',true);else store.del(HIDE,true);
    refreshUI();
    announce(T(hidden?'a11y.hidden_ann':'a11y.shown_ann'));
    return;
  }
  if(t.matches('[data-a11y-readpage]')){
    const items=itemsFor('page');
    closePanel();
    readItems(items,'page');
    return;
  }
  if(t.matches('[data-a11y-outline]')){
    const box=panel.querySelector('#a11y-outline'),open=t.getAttribute('aria-expanded')!=='true';
    t.setAttribute('aria-expanded',String(open));
    if(open)buildOutline(box);
    box.hidden=!open;
    return;
  }
  if(t.dataset.goto!==undefined)return gotoHeading(outlineTargets[Number(t.dataset.goto)]);
}

let outlineTargets=[];
function buildOutline(box){
  outlineTargets=[...document.querySelectorAll('h1,h2,h3,h4')].filter(h=>{
    if(h.closest('.a11y-ui,[aria-hidden="true"]')||!h.getClientRects().length)return false;
    const r=h.getBoundingClientRect();return r.width>2&&r.height>2&&h.textContent.trim();
  });
  box.innerHTML=outlineTargets.length
    ?`<ul>${outlineTargets.map((h,i)=>`<li class="a11y-ol--${h.tagName.toLowerCase()}"><button type="button" data-goto="${i}">${esc(h.textContent.replace(/\s+/g,' ').trim())}</button></li>`).join('')}</ul>`
    :`<p class="a11y-note">${esc(T('a11y.no_headings'))}</p>`;
}
function gotoHeading(h){
  if(!h)return;
  closePanel(true);
  if(!h.hasAttribute('tabindex')&&!h.matches('a,button,input,select,textarea'))h.setAttribute('tabindex','-1');
  h.scrollIntoView({block:'start',behavior:motionOff()?'auto':'smooth'});
  h.focus({preventScroll:true});
}

function focusables(){
  return [...panel.querySelectorAll('button,select,input,a[href],[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled&&el.getClientRects().length);
}
function trap(e){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePanel();return}
  if(e.key!=='Tab')return;
  const f=focusables();if(!f.length)return;
  const first=f[0],last=f[f.length-1];
  if(e.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
}
function setInert(on){
  [...document.body.children].forEach(el=>{
    if(el===rootEl||el.classList.contains('a11y-tools')||el.tagName==='SCRIPT')return;
    if(on){if(!el.inert){el.inert=true;el.dataset.a11yInert=''}}
    else if(el.dataset.a11yInert!==undefined){el.inert=false;delete el.dataset.a11yInert}
  });
}
/* motion.js (loaded right after this file): spring in/out, drag-to-close on phones */
const MO=()=>window.EdusionMotion;
let sheetWired=false;
function wireSheet(){
  if(sheetWired||!MO())return;
  sheetWired=true;
  MO().sheet(panel,{
    enabled:()=>!panel.hidden&&getComputedStyle(panel).getPropertyValue('--sheet').trim()==='1',
    scroller:()=>panel.querySelector('.a11y-body'),
    handle:'.a11y-head',
    scrim:scrim,
    close:()=>closePanel(false,true)
  });
}
const isClosed=()=>panel.hidden||!!panel.dataset.closing;
function openPanel(from){
  if(!ui.built)return;
  if(panel.dataset.closing){delete panel.dataset.closing;panel.inert=false}
  lastFocus=document.activeElement;
  opener=from||null;
  hideHint(true);
  hideSel();
  wireSheet();
  panel.hidden=false;scrim.hidden=false;
  if(MO())MO().present(panel,scrim);
  rootEl.classList.add('a11y-root--open');
  [fab,barBtn].forEach(b=>b&&b.setAttribute('aria-expanded','true'));
  setInert(true);
  refreshUI();
  const first=panel.querySelector('#a11y-title');
  requestAnimationFrame(()=>first.focus());
}
/* instant: skip the exit animation (the sheet was dragged off screen already) */
function closePanel(keepFocus,instant){
  if(!ui.built||panel.hidden||panel.dataset.closing)return;
  vpClose(false,true);
  const hide=()=>{delete panel.dataset.closing;panel.hidden=true;scrim.hidden=true;panel.style.transform=''};
  if(instant||!MO())hide();
  else{panel.dataset.closing='1';MO().dismiss(panel,scrim,hide)}
  rootEl.classList.remove('a11y-root--open');
  [fab,barBtn].forEach(b=>b&&b.setAttribute('aria-expanded','false'));
  setInert(false);
  if(keepFocus===true)return;
  const back=(opener&&opener.isConnected&&opener.getClientRects().length)?opener
    :(fab&&!rootEl.classList.contains('a11y-root--hidden'))?fab
    :(barBtn&&barBtn.getClientRects().length)?barBtn
    :(lastFocus&&lastFocus.isConnected?lastFocus:null);
  if(back)back.focus();
}

/* one-time "what's new" tip next to the button */
function maybeHint(){
  if(store.get(HINT))return;
  if(!store.set(HINT+'.probe','1'))return; // no storage: don't nag on every page
  store.del(HINT+'.probe');
  const anchor=fab&&!rootEl.classList.contains('a11y-root--hidden')?fab:(barBtn&&barBtn.getClientRects().length?barBtn:null);
  if(!anchor)return;
  hintEl=document.createElement('div');
  hintEl.className='a11y-hint'+(fab?'':' a11y-hint--bar');
  hintEl.innerHTML=`<button type="button" class="a11y-hint__open">${esc(T('a11y.hint_new'))}</button><button type="button" class="a11y-hint__x" aria-label="${esc(T('a11y.hint_dismiss'))}">${icon('close')}</button>`;
  rootEl.appendChild(hintEl);
  if(!fab){
    const place=()=>{if(!hintEl)return;const r=barBtn.getBoundingClientRect(); /* the tip may be gone (dismissed) by the next resize */hintEl.style.top=(r.bottom+10)+'px';hintEl.style.right=Math.max(12,innerWidth-r.right)+'px'};
    place();addEventListener('resize',place);
  }
  hintEl.querySelector('.a11y-hint__x').addEventListener('click',()=>hideHint(true));
  hintEl.querySelector('.a11y-hint__open').addEventListener('click',()=>openPanel(fab||barBtn));
  // it never stays in the way: gone after a while or on any click elsewhere; after 3 showings it stops for good
  const seen=(Number(store.get(HINT+'.seen'))||0)+1;
  if(seen>=3)store.set(HINT,'1');else store.set(HINT+'.seen',String(seen));
  setTimeout(()=>hideHint(false),12000);
  document.addEventListener('pointerdown',function off(e){
    if(hintEl&&hintEl.contains(e.target))return;
    document.removeEventListener('pointerdown',off,true);hideHint(false);
  },true);
}
function hideHint(remember){
  if(remember){store.set(HINT,'1');store.del(HINT+'.seen')}
  if(hintEl){hintEl.remove();hintEl=null}
}

/* "Get a better <language> voice": shown in the panel and the player when this device has no voice
   for the page's language (or only the Hindi fallback for Marathi). Steps depend on the device. Dismissible. */
let noVoice=null;
const VH_KEY='edusion.a11y.voicehelp.';
function deviceKind(){
  const ua=navigator.userAgent||'';
  if(/Android/i.test(ua))return 'android';
  if(/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1))return 'ios';
  return 'desktop';
}
function voiceHelpNeeded(){
  if(!TTS||store.get(VH_KEY+PAGE_LANG)==='1')return false;
  if(noVoice)return true;
  const vf=voiceFor(PAGE_LANG);
  return vf.missing||(!!vf.voice&&!vf.exact);
}
function voiceHelpHTML(where){
  const name=T('lang.'+PAGE_LANG),steps=vhSteps(PAGE_LANG);
  const fb=voiceFor(PAGE_LANG);
  const note=fb.voice&&!fb.exact?`<p class="a11y-vh__fb">${esc(T('a11y.vh_fallback'))}</p>`:'';
  return `<details class="a11y-vh a11y-vh--${where}">${''}<summary>${esc(T('a11y.vh_link',{language:name}))}</summary><div class="a11y-vh__body">${note}<p>${esc(steps)}</p><button type="button" class="a11y-vh__x" data-vh-dismiss>${esc(T('a11y.vh_dismiss'))}</button></div></details>`;
}
function renderVoiceHelp(){
  if(!ui.built)return;
  const need=voiceHelpNeeded();
  document.querySelectorAll('[data-vh-slot]').forEach(slot=>{
    const where=slot.dataset.vhSlot;
    // keep an open <details> as it is (re-rendering would close it under the person's finger)
    if(need&&slot.firstElementChild)return;
    slot.innerHTML=need?voiceHelpHTML(where):'';
  });
  if(player)player.classList.toggle('a11y-player--help',need);
}
document.addEventListener('click',e=>{
  const x=e.target.closest&&e.target.closest('[data-vh-dismiss]');
  if(!x)return;
  store.set(VH_KEY+PAGE_LANG,'1');
  document.querySelectorAll('[data-vh-slot]').forEach(slot=>{slot.innerHTML=''});
  if(player)player.classList.remove('a11y-player--help');
  const back=x.closest('.a11y-player')?player.querySelector('[data-p="stop"]'):panel&&panel.querySelector('[data-a11y-voice]');
  if(back)back.focus();
});

/* player bar */
function showPlayer(){if(!player)return;player.hidden=false;updatePlayer();renderVoiceHelp()}
function hidePlayer(){if(player)player.hidden=true}
function updatePlayer(){
  if(!player)return;
  const b=player.querySelector('[data-p="pause"]');
  b.innerHTML=icon(R.paused?'play':'pausebar');
  b.setAttribute('aria-label',T(R.paused?'a11y.resume':'a11y.pause'));
  b.hidden=!!noVoice;
  player.querySelector('.a11y-player__st').textContent=noVoice?T('a11y.no_voice'):T(R.paused?'a11y.paused':'a11y.reading');
  syncRateSelects();
}

/* select text -> small "Read" button */
let selRange=null,selTimer=0;
function hideSel(){if(selBtn)selBtn.hidden=true;selRange=null}
function updateSel(){
  if(!ui.built||!val('read')||!TTS)return hideSel();
  const s=getSelection();
  if(!s||s.isCollapsed||!s.rangeCount)return hideSel();
  const r=s.getRangeAt(0);
  if(!r.toString().trim())return hideSel();
  const anc=r.commonAncestorContainer,el=anc.nodeType===1?anc:anc.parentElement;
  if(!el||el.closest('.a11y-ui,input,textarea,[contenteditable]'))return hideSel();
  const rect=r.getBoundingClientRect();
  selRange=r.cloneRange();
  selBtn.hidden=false;
  const w=selBtn.offsetWidth||80,h=selBtn.offsetHeight||34;
  let top=rect.bottom+8;if(top+h>innerHeight-8)top=Math.max(8,rect.top-h-8);
  selBtn.style.top=top+'px';
  selBtn.style.left=Math.min(innerWidth-w-8,Math.max(8,rect.left+rect.width/2-w/2))+'px';
}
document.addEventListener('selectionchange',()=>{clearTimeout(selTimer);selTimer=setTimeout(updateSel,150)});

/* click any paragraph / heading / list item to hear it (Read aloud mode) */
document.addEventListener('click',e=>{
  const t=e.target;
  if(!TTS||!(t instanceof Element))return;
  const lb=t.closest('[data-listen]');
  if(lb){
    e.preventDefault();
    if(R.active&&R.src===lb.dataset.listen){stopReading();return}
    readItems(itemsFor(lb.dataset.listen),lb.dataset.listen);
    return;
  }
  if(!val('read')||t.closest('.a11y-ui'))return;
  if(t.closest('a,button,input,textarea,select,label,summary,[role="button"],[role="tab"],[contenteditable],[tabindex]:not([tabindex="-1"])'))return;
  const s=getSelection();if(s&&!s.isCollapsed)return;
  const el=t.closest(BLOCK);
  if(!el)return;
  const it=itemFromEl(el,false);
  if(it)readItems([it],'click');
});

/* reading ruler / mask follows the pointer (and keyboard focus) */
let gy=Math.round(innerHeight/2),gRaf=0;
function drawGuide(){
  gRaf=0;
  if(!ruler)return;
  const g=val('guide'),z=ZOOM[val('text')]||1;
  ruler.hidden=g!==1;maskT.hidden=maskB.hidden=g!==2;
  if(g===1){const h=Math.round(40*z);ruler.style.height=h+'px';ruler.style.transform=`translateY(${Math.round(gy-h/2)}px)`}
  if(g===2){const h=Math.round(120*z);maskT.style.height=Math.max(0,gy-h/2)+'px';maskB.style.top=(gy+h/2)+'px'}
}
const queueGuide=()=>{if(!gRaf&&val('guide'))gRaf=requestAnimationFrame(drawGuide)};
addEventListener('pointermove',e=>{gy=e.clientY;queueGuide()},{passive:true});
addEventListener('touchmove',e=>{if(e.touches[0]){gy=e.touches[0].clientY;queueGuide()}},{passive:true});
document.addEventListener('focusin',e=>{
  if(!val('guide')||!(e.target instanceof Element)||e.target.closest('.a11y-ui'))return;
  const r=e.target.getBoundingClientRect();gy=r.top+r.height/2;queueGuide();
});

/* Alt+A from anywhere */
document.addEventListener('keydown',e=>{
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&(e.code==='KeyA'||e.key==='a'||e.key==='A')){
    e.preventDefault();
    if(!ui.built)return;
    isClosed()?openPanel(fab&&!rootEl.classList.contains('a11y-root--hidden')?fab:(barBtn&&barBtn.getClientRects().length?barBtn:null)):closePanel();
  }
},true);

addEventListener('pagehide',()=>{if(synth&&R.active)synth.cancel()});

function start(){build();narrowWas=false;narrow();loadAccount()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();

// small hook for tests and other scripts
window.EdusionA11y={get:k=>val(k),set:(k,v)=>setOpt(k,v,true),open:from=>openPanel(from||fab||barBtn),close:()=>closePanel(),read:k=>readItems(itemsFor(k||'page'),k||'page'),stop:()=>stopReading(),state:()=>({active:R.active,paused:R.paused,items:R.q.length,signedIn})};
})();
