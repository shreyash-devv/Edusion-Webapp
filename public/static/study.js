/* Edusion study rewards, shared by the Quiz and Flashcards tools (window.EdusionStudy):
   - pure rules: quiz run (combo, XP, second chance), flashcard run (in-session Leitner queue), deck planning,
     card keys, local dates. tests/study.test.ts runs this file as-is.
   - reusable pieces: soft WebAudio sounds + mute, haptics, a light confetti burst, the saved XP/streak
     (GET/POST /api/study/*), the XP/streak pill, the score ring and the results screen.
   Everything respects reduced motion and the accessibility "Fewer distractions" / "Less motion" profiles. */
(function(root){
'use strict';

/* ------------------------------------------------------------------ rules */
const XP={answer:10,retry:3,cardClean:10,cardLater:4,cardCombo:2,itemMax:15,sessionMax:450};
const QUIZ_COMBO=3, FLASH_COMBO=5, MAX_ATTEMPTS=3, AGAIN_GAP=3;
/* a gentle bonus from the 3rd correct answer in a row: +2, +3, +4, then +5 */
const comboBonus=combo=>combo>=QUIZ_COMBO?Math.min(5,combo-1):0;
const sessionCap=items=>Math.min(items*XP.itemMax,XP.sessionMax);

function shuffle(list,rng){
  const a=list.slice(),r=rng||Math.random;
  for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
}
const range=n=>Array.from({length:n},(_,i)=>i);

/* Quiz: every question once, then the missed ones again ("second chance", up to MAX_ATTEMPTS tries).
   The score stays honest: only first tries count; second tries earn a little practice XP. */
function quizRun(n,order){
  const ids=order&&order.length?order.slice():range(n);
  return {n:ids.length,queue:ids.map(q=>({q,retry:false})),pos:0,first:{},tries:{},combo:0,best:0,xp:0,correct:0,missed:[],started:Date.now()};
}
const quizItem=run=>run.queue[run.pos]||null;
function quizAnswer(run,ok){
  const it=quizItem(run);
  if(!it)return {gain:0,combo:run.combo,requeued:false};
  const tries=(run.tries[it.q]=(run.tries[it.q]||0)+1);
  let gain=0,requeued=false;
  run.combo=ok?run.combo+1:0;
  run.best=Math.max(run.best,run.combo);
  if(!it.retry){
    run.first[it.q]=ok;
    if(ok){run.correct++;gain=XP.answer+comboBonus(run.combo)}
    else run.missed.push(it.q);
  }else if(ok)gain=XP.retry;
  if(!ok&&tries<MAX_ATTEMPTS){run.queue.push({q:it.q,retry:true});requeued=true}
  gain=Math.max(0,Math.min(gain,sessionCap(run.n)-run.xp));
  run.xp+=gain;
  return {gain,combo:run.combo,comboHit:ok&&run.combo>=QUIZ_COMBO,requeued};
}
/* true when the current question is the first of the second-chance round */
const quizRetryStarts=run=>{const it=run.queue[run.pos],prev=run.queue[run.pos-1];return !!(it&&it.retry&&prev&&!prev.retry)};
function quizNext(run){run.pos++;return run.pos>=run.queue.length}
const accuracy=(correct,total)=>total?Math.round(correct/total*100):0;

/* Flashcards: an in-session Leitner queue. "Still learning" comes back after a few cards,
   "Almost" near the end, "Got it" is done. The session ends when every card has had a "Got it". */
function flashRun(ids){
  const status={};ids.forEach(id=>{status[id]='new'});
  return {ids:ids.slice(),queue:ids.slice(),pos:0,status,ratings:{},combo:0,best:0,xp:0,started:Date.now()};
}
const flashCard=run=>run.pos<run.queue.length?run.queue[run.pos]:null;
function flashRate(run,rating){
  const id=flashCard(run);
  if(id==null)return {gain:0,combo:run.combo};
  const r=(run.ratings[id]=run.ratings[id]||[]);
  r.push(rating);
  let gain=0;
  if(rating==='got'){
    run.status[id]='mastered';
    run.combo++;
    gain=r.length===1?XP.cardClean:XP.cardLater;
    if(run.combo>=FLASH_COMBO)gain+=XP.cardCombo;
  }else{
    run.status[id]='learning';
    run.combo=0;
    const at=rating==='again'?Math.min(run.pos+1+AGAIN_GAP,run.queue.length):run.queue.length;
    run.queue.splice(at,0,id);
  }
  run.best=Math.max(run.best,run.combo);
  gain=Math.max(0,Math.min(gain,sessionCap(run.ids.length)-run.xp));
  run.xp+=gain;
  run.pos++;
  return {gain,combo:run.combo,comboHit:rating==='got'&&run.combo>=FLASH_COMBO};
}
/* skip: the card moves to the end, unrated (only when another card is still waiting) */
function flashSkip(run){
  const id=flashCard(run);
  if(id==null||run.queue.length-run.pos<2)return false;
  run.queue.splice(run.pos,1);
  run.queue.push(id);
  return true;
}
const flashDone=run=>run.pos>=run.queue.length;
const flashMastered=run=>run.ids.filter(id=>run.status[id]==='mastered').length;
/* what to save per card: clean = "Got it" first time; again = "Still learning" at least once; almost = otherwise */
function flashResults(run){
  return run.ids.filter(id=>run.ratings[id]&&run.ratings[id].length).map(id=>{
    const r=run.ratings[id];
    return {id,result:r.includes('again')?'again':r[0]==='got'?'clean':'almost'};
  });
}
const flashHard=run=>flashResults(run).filter(x=>x.result!=='clean').map(x=>x.id);

/* ------------------------------------------------------------------ dates, keys, deck */
const pad=n=>String(n).padStart(2,'0');
const localDay=(d)=>{d=d||new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const dayNum=s=>{const p=String(s).split('-').map(Number);return Date.UTC(p[0],p[1]-1,p[2])/86400000};
/* a card's stable key: FNV-1a of its text (8 hex) */
function cardKey(text){
  let h=0x811c9dc5;const s=String(text||'');
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}
  return h.toString(16).padStart(8,'0');
}
/* sort a deck by its saved schedule (same rule as the server): new / due / learning / mastered */
function cardState(row,today){
  if(!row)return 'new';
  if(dayNum(row.due)<=dayNum(today))return 'due';
  return row.box>=2?'mastered':'learning';
}
function deckPlan(keys,rows,today){
  const by={};(rows||[]).forEach(r=>{by[r.key]=r});
  const plan={due:[],fresh:[],learning:[],mastered:[]};
  keys.forEach((k,i)=>{const s=cardState(by[k],today);(s==='new'?plan.fresh:plan[s]).push(i)});
  plan.review=plan.due.concat(plan.fresh);
  return plan;
}
const fmtTime=sec=>{sec=Math.max(0,Math.round(sec));return `${Math.floor(sec/60)}:${pad(sec%60)}`};
const tier=pct=>pct>=100?'perfect':pct>=80?'great':pct>=50?'good':'try';

const rules={XP,QUIZ_COMBO,FLASH_COMBO,MAX_ATTEMPTS,AGAIN_GAP,comboBonus,sessionCap,shuffle,quizRun,quizItem,quizAnswer,quizRetryStarts,quizNext,accuracy,
  flashRun,flashCard,flashRate,flashSkip,flashDone,flashMastered,flashResults,flashHard,localDay,cardKey,cardState,deckPlan,fmtTime,tier};

if(typeof document==='undefined'){root.EdusionStudy=rules;return}

/* ------------------------------------------------------------------ browser pieces */
const html=document.documentElement;
const I18N=root.EdusionI18n||{t:k=>k,lang:'en'};
const T=I18N.t;
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emo=(name,size,cls)=>`<img class="emo${cls?' '+cls:''}" src="/static/emoji/${name}.webp" width="${size||20}" height="${size||20}" alt="" aria-hidden="true" decoding="async" draggable="false">`;
const ic=(name,size)=>`<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
/* a11y.js answers this "yes" while its Less motion / Fewer distractions settings are on */
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const calm=()=>html.classList.contains('a11y-motion')||html.classList.contains('a11y-focusmode');

/* ---- sound: short, soft tones made with WebAudio (no files). Default on, low volume. */
const SOUND_KEY='edusion.sound';
let ctx=null;
const Sound={
  muted:()=>store.get(SOUND_KEY)==='off',
  forcedOff:()=>calm(),
  on(){return !this.muted()&&!this.forcedOff()},
  toggle(){store.set(SOUND_KEY,this.muted()?'on':'off');paintMute();return this.on()},
  play(kind){
    if(!this.on())return;
    try{
      ctx=ctx||new (root.AudioContext||root.webkitAudioContext)();
      if(ctx.state==='suspended')ctx.resume();
      const notes={right:[[659.3,0],[987.8,0.09]],wrong:[[311.1,0],[233.1,0.11]],done:[[523.3,0],[659.3,0.1],[784,0.2],[1046.5,0.3]],flip:[[880,0]],combo:[[784,0],[1046.5,0.07],[1318.5,0.14]]}[kind]||[];
      const type=kind==='wrong'?'triangle':'sine',t0=ctx.currentTime+0.01;
      notes.forEach(([f,at])=>{
        const o=ctx.createOscillator(),g=ctx.createGain();
        o.type=type;o.frequency.value=f;
        const vol=kind==='flip'?0.025:0.06,len=kind==='done'?0.32:0.2;
        g.gain.setValueAtTime(0.0001,t0+at);
        g.gain.exponentialRampToValueAtTime(vol,t0+at+0.015);
        g.gain.exponentialRampToValueAtTime(0.0001,t0+at+len);
        o.connect(g);g.connect(ctx.destination);
        o.start(t0+at);o.stop(t0+at+len+0.05);
      });
    }catch(e){}
  }
};
const muteBtn=()=>{
  const on=Sound.on(),forced=Sound.forcedOff();
  return `<button class="st-mute" type="button" data-st-mute aria-pressed="${on}" aria-label="${esc(T('app.sound_label'))}" title="${esc(forced?T('app.sound_a11y'):T(on?'app.sound_on':'app.sound_off'))}"${forced?' aria-disabled="true"':''}>${ic(on?'bell':'bell-off',16)}</button>`;
};
function paintMute(){document.querySelectorAll('[data-st-mute]').forEach(b=>{b.outerHTML=muteBtn()})}

/* ---- haptics: a short buzz on phones that support it; never under reduced motion */
function buzz(kind){
  if(reduced()||calm()||!navigator.vibrate)return;
  try{navigator.vibrate(kind==='wrong'?[18,40,18]:kind==='done'?[12,30,12,30,24]:12)}catch(e){}
}

/* ---- a light celebration: a few confetti bits and Fluent emoji, removed after ~1.6s; nothing under reduced motion */
function celebrate(host){
  if(!host||reduced()||calm()||root.EdusionMotion&&root.EdusionMotion.lite&&root.EdusionMotion.lite())return;
  const box=document.createElement('div');
  box.className='st-burst';box.setAttribute('aria-hidden','true');
  const colors=['#2f6bff','#7ea6ff','#b9cdfc','#22a06b','#0b0d12'];
  let h='';
  for(let i=0;i<18;i++){
    const a=(Math.random()*Math.PI)-Math.PI,dist=90+Math.random()*130;
    h+=`<i style="--x:${Math.round(Math.cos(a)*dist)}px;--y:${Math.round(Math.sin(a)*dist-30)}px;--r:${Math.round(Math.random()*540-270)}deg;--d:${Math.round(Math.random()*160)}ms;background:${colors[i%colors.length]}"></i>`;
  }
  box.innerHTML=h;
  host.append(box);
  setTimeout(()=>box.remove(),1500);
}
/* a small spring "pop" on an element (combo chip, XP chip) */
function pop(el){
  if(!el||reduced()||calm()||!el.animate)return;
  el.animate([{transform:'scale(.6)',opacity:0},{transform:'scale(1.12)',opacity:1,offset:.6},{transform:'scale(1)'}],{duration:420,easing:'cubic-bezier(0.3,1.45,0.45,1)'});
}

/* ---- saved progress: total XP, daily streak (owner-scoped on the server) */
const Stats={
  data:null,
  async load(){
    try{
      const r=await fetch('/api/study/stats?today='+localDay(),{headers:{Accept:'application/json'}});
      if(r.ok){this.data=await r.json();paintPills()}
    }catch(e){}
    return this.data;
  },
  async finish(payload){
    const r=await fetch('/api/study/finish',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({...payload,today:localDay()})});
    if(!r.ok)throw new Error('save failed');
    this.data=await r.json();
    paintPills();
    return this.data;
  },
  async cards(sessionId){
    try{const r=await fetch('/api/study/cards/'+encodeURIComponent(sessionId),{headers:{Accept:'application/json'}});if(r.ok)return (await r.json()).cards||[]}catch(e){}
    return [];
  }
};
const num=n=>I18N.num?I18N.num(n):String(n);
/* the header's quiet detail: "🔥 2-day study streak · 108 XP" (one small emoji, muted text) */
function pillInner(){
  const d=Stats.data;
  if(!d)return '';
  const xp=T('app.xp_total',{n:num(d.xp)});
  return d.streak?`${emo('fire',14)}<span>${esc(T('app.streak_sr',{count:d.streak}))} · ${esc(xp)}</span>`:`<span>${esc(xp)}</span>`;
}
const pill=()=>`<span class="st-line" data-st-pill>${pillInner()}</span>`;
function paintPills(){document.querySelectorAll('[data-st-pill]').forEach(p=>{p.innerHTML=pillInner()})}

/* "🔥 4-day streak. Come back tomorrow to keep it" */
function streakLine(){
  const d=Stats.data;
  if(!d||!d.streak)return '';
  return `${emo('fire',18)}<span>${esc(T('app.streak_msg',{count:d.streak}))}</span>`;
}

/* ---- score ring: an SVG circle that fills to pct (no animation under reduced motion) */
function ring(pct,label){
  const r=46,c=2*Math.PI*r,off=c*(1-Math.max(0,Math.min(100,pct))/100);
  return `<div class="st-ring" role="img" aria-label="${esc(label+': '+pct+'%')}"><svg viewBox="0 0 108 108" aria-hidden="true" focusable="false"><circle class="st-ring__bg" cx="54" cy="54" r="${r}"/><circle class="st-ring__fg" cx="54" cy="54" r="${r}" stroke-dasharray="${c.toFixed(2)}" style="--off:${off.toFixed(2)};--c:${c.toFixed(2)}"/></svg><span class="st-ring__v" aria-hidden="true"><b>${num(pct)}%</b><small>${esc(label)}</small></span></div>`;
}

/* ---- results screen (quiz and flashcards):
   o = {hid, kick, pct, ringLabel, stats:[[emoji,label,value]], actions, perfect} */
function results(o){
  const t=tier(o.pct);
  const word=`<span class="serif-accent">${esc(T('app.head_'+t+'_w'))}</span>`;
  const head=esc(T('app.head_'+t,{w:'\u0001'})).replace('\u0001',word);
  return `<section class="st-res" data-tier="${t}">
    <div class="st-res__top">
      ${ring(o.pct,o.ringLabel)}
      <div class="st-res__title"><p class="doc-kick">${esc(o.kick)}</p><h3 class="st-res__h" id="${o.hid}" tabindex="-1">${emo(o.pct>=100?'trophy':o.pct>=80?'party-popper':o.pct>=50?'sparkles':'flexed-biceps',30,'st-res__emo')}<span>${head}</span></h3>
      ${o.perfect?`<p class="st-badge">${esc(T('app.perfect_badge'))}</p>`:''}</div>
    </div>
    <dl class="st-res__stats">${o.stats.map(([l,v])=>`<div class="st-stat"><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <p class="st-res__streak" data-st-streak aria-live="polite">${streakLine()}</p>
    <div class="st-res__acts">${o.actions}</div>
    <div class="st-res__more" data-st-more></div>
  </section>`;
}
function paintStreak(){document.querySelectorAll('[data-st-streak]').forEach(p=>{p.innerHTML=streakLine()})}

/* one thin progress bar in the accent; it springs from where it last was (key) to pct */
const lastPct={};
function progress(pct,label,key){
  pct=Math.max(0,Math.min(100,Math.round(pct)));
  const from=key in lastPct?lastPct[key]:pct;
  lastPct[key]=pct;
  return `<div class="st-prog" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${from}%" data-to="${pct}"></i></div>`;
}
function playProgress(host){
  const bar=host&&host.querySelector('.st-prog i[data-to]');
  if(!bar)return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{bar.style.width=bar.dataset.to+'%'}));
}
function setProgress(host,pct,key){
  const bar=host&&host.querySelector('.st-prog');
  if(!bar)return;
  pct=Math.max(0,Math.min(100,Math.round(pct)));
  lastPct[key]=pct;
  bar.setAttribute('aria-valuenow',String(pct));
  bar.querySelector('i').style.width=pct+'%';
}

/* mute toggle (one handler for every tool) */
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-st-mute]');
  if(!b||b.getAttribute('aria-disabled')==='true')return;
  const on=Sound.toggle();
  if(on)Sound.play('flip');
  const nb=document.querySelector('[data-st-mute]');
  nb&&nb.focus();
});

root.EdusionStudy={...rules,Sound,muteBtn,paintMute,buzz,celebrate,pop,Stats,pill,paintPills,streakLine,paintStreak,ring,results,progress,playProgress,setProgress,reduced:()=>reduced()||calm()};
})(typeof window!=='undefined'?window:globalThis);
