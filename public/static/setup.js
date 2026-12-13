/* Edusion: the brief setup. A short, friendly set of questions before a brief is written:
   what it is for, what the student already knows, who should explain it, and how it should read.
   window.EdusionSetup (used by app.js):
   - open({sessionId, sources, current, force}) → Promise<profile | null>. null = closed (no brief is started).
     With "Don't ask me again" saved and no `force`, it resolves at once with the saved choices.
   - sync(): the "Brief style" pill above the Create brief buttons (only when the setup is skipped).
   - decorate(cardEl, profile): one line in the brief's progress card ("Writing it like a teacher, exam-focused").
   - briefNote(host, session): a small dismissible line at the top of the brief, with "Change style".
   Choices are saved per note and as the account's defaults (PUT /api/sessions/:id/learner).
   Desktop: a centred dialog; phones: a bottom sheet. Radio groups use arrow keys; focus stays inside; Esc closes. */
(function(){
'use strict'
const I18N=window.EdusionI18n||{t:k=>k,lang:'en'};
const T=(k,v)=>I18N.t(k,v);
const MO=window.EdusionMotion||{reduced:()=>matchMedia('(prefers-reduced-motion: reduce)').matches,present(){},dismiss(a,b,done){done&&done()},sheet(){}};
const $=(s,r)=>(r||document).querySelector(s),$$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const phone=()=>matchMedia('(max-width: 599px)').matches;

const OPTS={goal:['exam','understand','revise','assignment','teach'],level:['new','basics','confident'],guide:['friend','teacher','coach','expert'],style:['simple','academic','story','exam','visual'],depth:['quick','balanced','deep']};
const DEFAULT={goal:'understand',level:'basics',guide:'teacher',style:'simple',depth:'balanced'};
const STEPS=['goal','level','guide','style','focus'];
const FOCUS_MAX=200;

/* Lucide line icons (ISC), the app's one icon set; only the few this dialog needs */
const P={
  'graduation-cap':'<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  lightbulb:'<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  timer:'<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  'book-open':'<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'signal-low':'<path d="M2 20h.01"/><path d="M7 20v-4"/>',
  'signal-medium':'<path d="M2 20h.01"/><path d="M7 20v-4"/><path d="M12 20v-8"/>',
  'signal-high':'<path d="M2 20h.01"/><path d="M7 20v-4"/><path d="M12 20v-8"/><path d="M17 20V8"/>',
  calendar:'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  'arrow-left':'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  sparkles:'<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  sliders:'<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>'
};
const icon=(n,s=20,cls='')=>`<svg class="su-ic${cls?' '+cls:''}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n]}</svg>`;
/* Fluent Emoji 3D faces: decoration for the persona cards only */
const face=(g,s=44)=>`<img class="su-face" src="/static/emoji/persona-${g}.webp" width="${s}" height="${s}" alt="" aria-hidden="true" decoding="async" draggable="false">`;
const GOAL_IC={exam:'graduation-cap',understand:'lightbulb',revise:'timer',assignment:'book-open',teach:'users'};
const LEVEL_IC={new:'signal-low',basics:'signal-medium',confident:'signal-high'};

/* ---- the profile: same allowlist as the server (src/lib/learner-profile.ts) ---- */
function valid(p){
  if(!p||typeof p!=='object')return null;
  const out={};
  for(const k of Object.keys(OPTS)){if(!OPTS[k].includes(p[k]))return null;out[k]=p[k]}
  if(typeof p.examDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.examDate))out.examDate=p.examDate;
  if(typeof p.focus==='string'&&p.focus.trim())out.focus=p.focus.trim().slice(0,FOCUS_MAX);
  return out;
}
const parse=raw=>{if(!raw)return null;if(typeof raw==='object')return valid(raw);try{return valid(JSON.parse(raw))}catch(e){return null}};

let defaults=null,loading=null;
function loadDefaults(){
  if(!loading)loading=fetch('/api/learner',{credentials:'same-origin',headers:{accept:'application/json'}})
    .then(r=>r.ok?r.json():null)
    .then(d=>{defaults={profile:valid(d&&d.profile),skip:!!(d&&d.skip)};sync();return defaults})
    .catch(()=>{defaults={profile:null,skip:false};return defaults});
  return loading;
}
/* the note's profile and the account's defaults; a failed save never blocks the brief (it is written without it) */
async function persist(sessionId,profile,skip){
  defaults={profile,skip};
  sync();
  try{
    const r=await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/learner`,{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({profile,skip})});
    if(r.ok){const d=await r.json();const p=valid(d.profile);if(p){defaults={profile:p,skip:!!d.skip};sync();return p}}
  }catch(e){}
  return profile;
}

/* ---- short labels used outside the dialog ---- */
const summary=p=>[T('setup.guide_'+p.guide),T('setup.style_short_'+p.style),T('setup.depth_'+p.depth)].join(' · ');
const genLine=p=>T('setup.gen_line',{like:T('setup.like_'+p.guide),style:T('setup.gen_style_'+p.style)});

/* ---- the dialog ---- */
let active=null;
function open(o){
  o=o||{};
  if(active)return Promise.resolve(null);
  return Promise.race([loadDefaults(),new Promise(r=>setTimeout(r,1500))]).then(()=>{
    const saved=defaults&&defaults.profile;
    const current=parse(o.current);
    // a new note starts from the account's choices; its own focus text never carries over
    const start=current||(saved?{...saved,focus:undefined}:{...DEFAULT});
    if(!o.force&&defaults&&defaults.skip&&saved)return persist(o.sessionId,start,true);
    return dialog(o,start,saved);
  });
}

function dialog(o,start,saved){
  return new Promise(resolve=>{
    const opener=o.opener||document.activeElement;
    const st={...DEFAULT,...start,focus:start.focus||'',examDate:start.examDate||'',dateOpen:!!start.examDate,skip:!!(defaults&&defaults.skip),step:0};
    const scrim=document.createElement('div'),box=document.createElement('div');
    scrim.className='ws-sheet-scrim su-scrim';
    box.className='su';
    box.setAttribute('role','dialog');
    box.setAttribute('aria-modal','true');
    box.setAttribute('aria-labelledby','su-h');
    box.innerHTML=`<div class="sheet-grab su__grab" aria-hidden="true"></div>`+
      `<div class="su__top"><button class="su__icon" type="button" data-su="back" aria-label="${esc(T('setup.back'))}">${icon('arrow-left',20)}</button>`+
      `<p class="su__kick" id="su-kick">${esc(T('setup.dialog'))}</p>`+
      `<button class="su__icon" type="button" data-su="close" aria-label="${esc(T('setup.close'))}">${icon('x',20)}</button></div>`+
      `<div class="su__dots" aria-hidden="true">${STEPS.map((s,i)=>`<i data-i="${i}"></i>`).join('')}</div>`+
      `<p class="sr-only" id="su-step" aria-live="polite"></p>`+
      `<div class="su__body" id="su-body"></div>`+
      `<div class="su__foot"><button class="su__skip" type="button" data-su="skip">${esc(T(saved?'setup.usual':'setup.skip'))}</button>`+
      `<button class="btn-primary su__next" type="button" data-su="next"><span class="su__next-l"></span></button></div>`;
    document.body.append(scrim,box);
    active={box,scrim};
    let done=false,typeT=0;
    const body=$('#su-body',box);

    const profileNow=()=>{
      const p={goal:st.goal,level:st.level,guide:st.guide,style:st.style,depth:st.depth};
      if(st.goal==='exam'&&st.examDate)p.examDate=st.examDate;
      const f=st.focus.trim().slice(0,FOCUS_MAX);if(f)p.focus=f;
      return p;
    };
    const close=result=>{
      if(done)return;done=true;
      clearTimeout(typeT);
      active=null;
      MO.dismiss(box,scrim,()=>{box.remove();scrim.remove()});
      if(opener&&document.contains(opener))opener.focus({preventScroll:true});
      resolve(result);
    };
    const finish=async(p,skip)=>{
      const btn=$('[data-su="next"]',box);btn.disabled=true;
      const saved=await persist(o.sessionId,p,skip);
      close(saved);
    };

    /* one radio card group: role=radiogroup, roving tabindex, arrows move and select */
    const radios=(key,cls,item)=>`<div class="su-group ${cls}" role="radiogroup" aria-labelledby="${key==='style'||key==='depth'?'su-l-'+key:'su-h'}" data-key="${key}">${OPTS[key].map(v=>{
      const on=st[key]===v;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on?0:-1}" data-v="${v}" class="${item.cls}">${item.html(v)}</button>`;
    }).join('')}</div>`;
    const head=(h,sub)=>`<h2 class="su__h" id="su-h" tabindex="-1">${esc(h)}</h2>${sub?`<p class="su__sub">${esc(sub)}</p>`:''}`;
    const tick=`<span class="su-card__tick">${icon('check',14)}</span>`;

    const views={
      goal:()=>head(T('setup.goal_h'))+radios('goal','su-list',{cls:'su-card su-card--row',html:v=>`<span class="su-card__ic">${icon(GOAL_IC[v],20)}</span><span class="su-card__txt"><span class="su-card__t">${esc(T('setup.goal_'+v))}</span><span class="su-card__d">${esc(T('setup.goal_'+v+'_d'))}</span></span>${tick}`})+
        `<div class="su-exam" ${st.goal==='exam'?'':'hidden'}>${st.dateOpen
          ?`<span class="su-date">${icon('calendar',16)}<label for="su-date">${esc(T('setup.exam_label'))}</label><input id="su-date" type="date" value="${esc(st.examDate)}" min="${new Date().toISOString().slice(0,10)}"><button class="su-date__x" type="button" data-su="date-clear" aria-label="${esc(T('setup.exam_clear'))}">${icon('x',14)}</button></span>`
          :`<button class="su-chip" type="button" data-su="date">${icon('calendar',16)}<span>${esc(T('setup.exam_add'))}</span></button>`}</div>`,
      level:()=>head(T('setup.level_h'))+radios('level','su-tiles',{cls:'su-card su-card--tile',html:v=>`<span class="su-card__ic">${icon(LEVEL_IC[v],22)}</span><span class="su-card__t">${esc(T('setup.level_'+v))}</span><span class="su-card__d">${esc(T('setup.level_'+v+'_d'))}</span>${tick}`}),
      guide:()=>head(T('setup.guide_h'))+radios('guide','su-people',{cls:'su-card su-card--person',html:v=>`${face(v,44)}<span class="su-card__t">${esc(T('setup.guide_'+v))}</span><span class="su-card__d">${esc(T('setup.guide_'+v+'_d'))}</span><span class="sr-only">${esc(T('setup.guide_'+v+'_s'))}</span>${tick}`})+
        `<p class="su-say" aria-hidden="true">${face(st.guide,22)}<span class="su-say__t"></span></p>`,
      style:()=>head(T('setup.style_h'))+
        `<p class="su-label" id="su-l-style">${esc(T('setup.style_label'))}</p>`+radios('style','su-chips',{cls:'su-chip su-chip--radio',html:v=>esc(T('setup.style_'+v))})+
        `<p class="su-label" id="su-l-depth">${esc(T('setup.depth_label'))}</p>`+radios('depth','su-seg',{cls:'su-seg__opt',html:v=>esc(T('setup.depth_'+v))})+
        `<p class="su-read" id="su-read">${esc(T('setup.read_'+st.depth))}</p>`,
      focus:()=>{
        const names=(o.sources||[]).map(n=>String(n).replace(/\.[a-z0-9]{2,5}$/i,'').trim()).filter(Boolean);
        const sug=[...(names.length>1?names.slice(0,2).map(n=>T('setup.sug_title',{title:n.length>40?n.slice(0,38)+'…':n})):[]),T('setup.sug_terms'),T('setup.sug_mistakes')].slice(0,3);
        return head(T('setup.focus_h'),T('setup.focus_sub'))+
          `<input class="ws-input su-input" id="su-focus" type="text" maxlength="${FOCUS_MAX}" autocomplete="off" aria-label="${esc(T('setup.focus_label'))}" placeholder="${esc(T('setup.focus_ph'))}" value="${esc(st.focus)}">`+
          `<div class="su-sugs" role="group" aria-label="${esc(T('setup.focus_sug'))}">${sug.map(s=>`<button class="su-chip su-chip--sug" type="button" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>`+
          `<label class="su-check"><input type="checkbox" id="su-skip" ${st.skip?'checked':''}><span class="su-check__box" aria-hidden="true">${icon('check',13)}</span><span class="su-check__txt"><span>${esc(T('setup.skip_next'))}</span><small>${esc(T('setup.skip_hint'))}</small></span></label>`;
      }
    };

    /* the persona's sample line, typed out (instantly under reduced motion) */
    const say=()=>{
      const el=$('.su-say__t',box);if(!el)return;
      const img=$('.su-say .su-face',box);if(img)img.src=`/static/emoji/persona-${st.guide}.webp`;
      clearTimeout(typeT);
      const text=T('setup.guide_'+st.guide+'_s');
      if(MO.reduced()){el.textContent=text;return}
      let i=0;const stepMs=Math.max(12,Math.min(28,700/text.length));
      const type=()=>{i=Math.min(text.length,i+1);el.textContent=text.slice(0,i);if(i<text.length)typeT=setTimeout(type,stepMs)};
      type();
    };

    const render=(dir)=>{
      const key=STEPS[st.step],last=st.step===STEPS.length-1;
      body.innerHTML=`<div class="su-view${dir&&!MO.reduced()?' su-view--'+dir:''}" data-step="${key}">${views[key]()}</div>`;
      $$('.su__dots i',box).forEach((d,i)=>{d.classList.toggle('is-on',i===st.step);d.classList.toggle('is-done',i<st.step)});
      $('#su-step',box).textContent=T('setup.step',{n:st.step+1,total:STEPS.length});
      const back=$('[data-su="back"]',box);back.style.visibility=st.step?'visible':'hidden';back.tabIndex=st.step?0:-1;
      $('.su__next-l',box).innerHTML=last?`${icon('sparkles',17)}<span>${esc(T('setup.create'))}</span>`:`<span>${esc(T('setup.next'))}</span>`;
      box.dataset.step=key;
      if(key==='guide')say();
      // keep keyboard focus on the step: its chosen card (or the text box)
      const target=key==='focus'?$('#su-focus',box):$('[role="radio"][aria-checked="true"]',box);
      if(target)target.focus({preventScroll:true});
    };
    const go=n=>{
      if(n<0||n>=STEPS.length)return;
      const dir=n>st.step?'fwd':'back';st.step=n;render(dir);
    };

    const pick=(btn)=>{
      const group=btn.closest('[role="radiogroup"]'),key=group.dataset.key,v=btn.dataset.v;
      st[key]=v;
      $$('[role="radio"]',group).forEach(b=>{const on=b===btn;b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1});
      if(key==='goal'){const ex=$('.su-exam',box);if(ex)ex.hidden=v!=='exam'}
      if(key==='guide')say();
      if(key==='depth'){const r=$('#su-read',box);if(r)r.textContent=T('setup.read_'+v)}
    };

    box.addEventListener('click',e=>{
      const radio=e.target.closest('[role="radio"]');
      if(radio){pick(radio);radio.focus();return}
      const sug=e.target.closest('[data-sug]');
      if(sug){const inp=$('#su-focus',box);st.focus=sug.dataset.sug;inp.value=st.focus;inp.focus();return}
      const b=e.target.closest('[data-su]');if(!b)return;
      const a=b.dataset.su;
      if(a==='close')close(null);
      else if(a==='back')go(st.step-1);
      else if(a==='next'){if(st.step<STEPS.length-1)go(st.step+1);else finish(profileNow(),st.skip)}
      else if(a==='skip')finish(saved?{...saved,focus:undefined}:{...DEFAULT},!!(defaults&&defaults.skip));
      else if(a==='date'){st.dateOpen=true;render();const d=$('#su-date',box);if(d){d.focus();try{d.showPicker&&d.showPicker()}catch(err){}}}
      else if(a==='date-clear'){st.dateOpen=false;st.examDate='';render();$('[data-su="date"]',box)?.focus()}
    });
    box.addEventListener('input',e=>{
      if(e.target.id==='su-focus')st.focus=e.target.value;
      if(e.target.id==='su-date')st.examDate=/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)?e.target.value:'';
    });
    box.addEventListener('change',e=>{if(e.target.id==='su-skip')st.skip=e.target.checked});
    box.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(null);return}
      const radio=e.target.closest&&e.target.closest('[role="radio"]');
      if(radio&&['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','Home','End'].includes(e.key)){
        const items=$$('[role="radio"]',radio.closest('[role="radiogroup"]')),i=items.indexOf(radio);
        const rtl=getComputedStyle(box).direction==='rtl';
        const fwd=e.key==='ArrowDown'||e.key===(rtl?'ArrowLeft':'ArrowRight');
        const n=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(fwd?1:-1)+items.length)%items.length;
        e.preventDefault();pick(items[n]);items[n].focus();return;
      }
      if(e.key==='Enter'&&(radio||e.target.id==='su-focus')){e.preventDefault();if(radio)pick(radio);$('[data-su="next"]',box).click();return}
      if(e.key!=='Tab')return;
      const items=$$('button:not([disabled]),input',box).filter(el=>el.offsetParent!==null&&el.tabIndex>=0);
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    });
    scrim.onclick=()=>close(null);
    MO.sheet(box,{enabled:phone,scrim,handle:'.su__grab, .su__top',scroller:()=>body,close:()=>{box.hidden=true;close(null)}});
    render();
    MO.present(box,scrim);
  });
}

/* ---- the "Brief style" pill above each Create brief button (only when the setup is skipped) ---- */
function sync(){
  const p=defaults&&defaults.skip&&defaults.profile;
  [['#ws-gen','su-pill-rail'],['#ws-zero-gen','su-pill-zero']].forEach(([sel,id])=>{
    const btn=$(sel);if(!btn)return;
    let pill=document.getElementById(id);
    if(!p){if(pill)pill.hidden=true;return}
    if(!pill){
      pill=document.createElement('button');
      pill.type='button';pill.id=id;pill.className='su-pill';pill.setAttribute('data-brief-setup','');
      btn.parentNode.insertBefore(pill,btn);
    }
    const s=summary(p);
    pill.innerHTML=`${icon('sliders',14)}<span class="su-pill__t">${esc(T('setup.pill',{summary:s}))}</span>`;
    pill.setAttribute('aria-label',T('setup.pill_label',{summary:s.replace(/ · /g,', ')}));
    pill.hidden=false;
    pill.disabled=btn.disabled;
  });
}

/* ---- the progress card: say how it is being written ---- */
function decorate(el,raw){
  const p=parse(raw);if(!el||!p)return;
  const hd=$('.gen__hd',el);if(!hd||$('.gen__persona',hd))return;
  const line=document.createElement('p');
  line.className='gen__persona';
  line.innerHTML=`${face(p.guide,18)}<span>${esc(genLine(p))}</span>`;
  hd.appendChild(line);
}

/* ---- the brief: one quiet line about how it was written, with "Change style" ---- */
function briefNote(host,session){
  const p=session&&parse(session.learner_profile);
  const doc=host&&$('.brief-doc',host);
  if(!p||!doc||$('.su-note',doc))return;
  const key='edusion.setupNote.'+session.id+':'+String((session.brief&&session.brief.subject)||'').slice(0,60);
  if(store.get(key))return;
  const note=document.createElement('div');
  note.className='su-note';
  note.setAttribute('lang',I18N.lang);
  note.innerHTML=`${face(p.guide,20)}<p class="su-note__t">${esc(T('setup.note',{like:T('setup.like_'+p.guide),goal:T('setup.note_goal_'+p.goal)}))} <button class="su-note__link" type="button" data-regen-brief>${esc(T('setup.note_change'))}</button></p><button class="su-note__x" type="button" aria-label="${esc(T('setup.note_hide'))}">${icon('x',14)}</button>`;
  $('.su-note__x',note).onclick=()=>{store.set(key,'1');const h=$('#brief-h');note.remove();if(h)h.focus({preventScroll:true})};
  const kick=$('.brief-doc__kick',doc);
  if(kick)kick.after(note);else doc.prepend(note);
}

window.EdusionSetup={open,sync,decorate,briefNote,summary,parse};
loadDefaults();
})();
