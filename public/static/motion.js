/* Edusion: motion helpers (no library: CSS springs via linear() + the Web Animations API).
   Runs in <head> after a11y.js, so it can mark slow devices before first paint.
   - html.lite: solid surfaces and fewer effects on low-end devices (little memory, few cores,
     or a first animation that ran under ~45 fps). Remembered for 14 days.
   - EdusionMotion.reduced(): true under prefers-reduced-motion AND under the accessibility
     panel's "Pause animations" / focus mode (a11y.js answers matchMedia for those too).
   - present()/dismiss(): spring in/out for sheets and popovers. viewTransition(): tab changes.
   - sheet(): drag a bottom sheet down to close it (touch), with velocity and a rubber band. */
(function(){
'use strict'
const html=document.documentElement;
const LITE='edusion.lite',LITE_DAYS=14;
const store={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{localStorage.setItem(k,v)}catch(e){}}
};
const nav=navigator;
const liteSaved=Number(store.get(LITE))||0;
if((liteSaved&&Date.now()-liteSaved<LITE_DAYS*864e5)||(nav.deviceMemory&&nav.deviceMemory<=4)||(nav.hardwareConcurrency&&nav.hardwareConcurrency<=4))html.classList.add('lite');

const reduced=()=>{
  try{if(matchMedia('(prefers-reduced-motion: reduce)').matches)return true}catch(e){}
  return html.classList.contains('a11y-motion')||html.classList.contains('a11y-focusmode');
};
const lite=()=>html.classList.contains('lite');
const easeCache={};
/* the CSS tokens (base.css): a linear() spring where supported, a cubic-bezier otherwise */
function ease(name){
  if(easeCache[name])return easeCache[name];
  const v=getComputedStyle(html).getPropertyValue(name==='spring'?'--spring':'--spring-'+name).trim();
  return (easeCache[name]=v||'cubic-bezier(0.22, 1, 0.36, 1)');
}

/* FPS probe: watch the first real animation; below ~45 fps the device gets the lite path */
const M={fps:null};
let probed=false;
function probe(){
  if(probed||lite()||document.hidden)return;
  probed=true;
  let n=0;const t0=performance.now();
  const step=t=>{
    n++;
    if(t-t0<600){requestAnimationFrame(step);return}
    M.fps=Math.round(n*1000/(t-t0));
    if(M.fps<45){html.classList.add('lite');store.set(LITE,String(Date.now()))}
  };
  requestAnimationFrame(step);
}

const cancelAll=el=>{try{el.getAnimations().forEach(a=>a.cancel())}catch(e){}};
const isSheet=el=>getComputedStyle(el).getPropertyValue('--sheet').trim()==='1';

/* slide a sheet up (phones) or pop a menu in (desktop); the scrim fades */
function present(el,scrim){
  if(!el)return;
  cancelAll(el);if(scrim)cancelAll(scrim);
  if(reduced()||!el.animate)return;
  probe();
  if(isSheet(el))el.animate([{transform:'translate3d(0,100%,0)'},{transform:'translate3d(0,0,0)'}],{duration:500,easing:ease('smooth')});
  else el.animate([{opacity:0,transform:'scale(0.96)'},{opacity:1,transform:'none'}],{duration:420,easing:ease('spring')});
  if(scrim)scrim.animate([{opacity:0},{opacity:1}],{duration:250,easing:'linear'});
}
/* the reverse; done() runs when it has finished (at once when motion is off) */
function dismiss(el,scrim,done){
  if(!el||reduced()||!el.animate||el.hidden){done&&done();return}
  cancelAll(el);if(scrim)cancelAll(scrim);
  const sheet=isSheet(el);
  const from=el.style.transform||'translate3d(0,0,0)';
  el.style.transform='';
  el.inert=true;
  const a=sheet
    ?el.animate([{transform:from},{transform:'translate3d(0,100%,0)'}],{duration:340,easing:'cubic-bezier(0.32, 0, 0.67, 0)',fill:'forwards'})
    :el.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(0.97)'}],{duration:150,easing:'linear',fill:'forwards'});
  const s=scrim&&!scrim.hidden?scrim.animate([{opacity:1},{opacity:0}],{duration:sheet?300:150,easing:'linear',fill:'forwards'}):null;
  let fin=false;
  const end=()=>{if(fin)return;fin=true;el.inert=false;done&&done();a.cancel();s&&s.cancel()};
  a.onfinish=end;a.oncancel=end;
}

/* tab changes: a View Transition that slides with the direction of travel.
   Off under reduced motion and on the lite path (snapshots are heavy for cheap GPUs). */
function viewTransition(update,dir){
  if(!document.startViewTransition||reduced()||lite()||document.hidden){update();return null}
  probe();
  html.dataset.vtDir=dir||'none';
  html.classList.add('vt-run');
  let t;
  try{t=document.startViewTransition(update)}catch(e){html.classList.remove('vt-run');update();return null}
  t.finished.catch(()=>{}).then(()=>{html.classList.remove('vt-run');delete html.dataset.vtDir});
  return t;
}

/* iOS rubber band: the further you pull, the less it moves */
const rubber=(x,dim)=>(1-1/(x*0.55/dim+1))*dim;

/* Draggable bottom sheet (phones). opts:
   enabled() → only while the element is showing as a sheet
   scroller() → the scrolling part (drag starts there only when it is scrolled to the top)
   handle → selector for the grabber/header (drag always starts there)
   scrim → element whose opacity follows the drag
   close() → called after a drag-to-close; the sheet is already off screen */
function sheet(el,opts){
  if(!el||el.dataset.sheet)return;
  el.dataset.sheet='1';
  let startY=0,dy=0,dragging=false,canDrag=false,fromHandle=false,samples=[];
  const H=()=>el.getBoundingClientRect().height||1;
  el.addEventListener('touchstart',e=>{
    if(!opts.enabled()||e.touches.length!==1){canDrag=false;return}
    const t=e.touches[0];
    startY=t.clientY;dy=0;dragging=false;
    fromHandle=!!(opts.handle&&e.target.closest&&e.target.closest(opts.handle));
    const sc=opts.scroller?opts.scroller():el;
    canDrag=fromHandle||!sc||sc.scrollTop<=0;
    samples=[[t.clientY,e.timeStamp]];
  },{passive:true});
  el.addEventListener('touchmove',e=>{
    if(!canDrag)return;
    const t=e.touches[0],d=t.clientY-startY;
    if(!dragging){
      if(Math.abs(d)<6)return;
      if(d<0&&!fromHandle){canDrag=false;return} // scrolling the content up
      if(e.target.closest&&e.target.closest('input,textarea,select')){canDrag=false;return}
      dragging=true;
      cancelAll(el);
      el.classList.add('is-dragging');
    }
    e.preventDefault();
    dy=d>0?d:-rubber(-d,H());
    el.style.transform=`translate3d(0,${dy}px,0)`;
    if(opts.scrim)opts.scrim.style.opacity=String(Math.max(0,1-Math.max(0,dy)/H()));
    samples.push([t.clientY,e.timeStamp]);
    if(samples.length>6)samples.shift();
  },{passive:false});
  const end=()=>{
    if(!dragging)return;
    dragging=false;canDrag=false;
    el.classList.remove('is-dragging');
    const [y0,t0]=samples[0],[y1,t1]=samples[samples.length-1];
    const v=t1>t0?(y1-y0)/(t1-t0):0; // px per ms, + is downward
    const h=H(),from=dy;
    if(opts.scrim)opts.scrim.style.opacity='';
    if(from>0&&(from>h*0.33||v>0.5)){
      // fling away: speed follows the finger, never slower than 0.15 s or longer than 0.32 s
      const ms=Math.max(150,Math.min(320,(h-from)/Math.max(v,1.2)));
      const a=el.animate([{transform:`translate3d(0,${from}px,0)`},{transform:'translate3d(0,100%,0)'}],{duration:reduced()?1:ms,easing:'cubic-bezier(0.2, 0.6, 0.35, 1)',fill:'forwards'});
      if(opts.scrim&&!reduced())opts.scrim.animate([{opacity:Math.max(0,1-from/h)},{opacity:0}],{duration:ms,fill:'forwards'});
      a.onfinish=()=>{el.style.transform='';opts.close();a.cancel();opts.scrim&&cancelAll(opts.scrim)};
    }else{
      el.style.transform='';
      if(!reduced())el.animate([{transform:`translate3d(0,${from}px,0)`},{transform:'translate3d(0,0,0)'}],{duration:500,easing:ease(from<0?'spring':'smooth')});
    }
  };
  el.addEventListener('touchend',end);
  el.addEventListener('touchcancel',end);
}

M.reduced=reduced;M.lite=lite;M.ease=ease;M.probe=probe;M.present=present;M.dismiss=dismiss;M.viewTransition=viewTransition;M.sheet=sheet;
window.EdusionMotion=M;
})();
