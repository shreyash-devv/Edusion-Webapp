/* Edusion: My notes. The student's own writing inside each study note, one tap away from every tool.
   - A round glass button (bottom right, Alt+N) opens a calm Apple Notes style editor:
     desktop: a floating window (drag by the header, resize from the corner, minimise, dock to the side);
     phones: a full-height bottom sheet that stays above the on-screen keyboard (visualViewport).
   - The first line is the title. Formatting sits behind "Aa"; checklists have their own button.
   - Saves itself (debounced, on blur, on hide), keeps a local draft until the server confirms,
     retries with backoff, and spots edits from another tab (updated_at).
   - Select text in the Brief, Report, a chat answer or a flashcard answer: "Add to notes" quotes it.
   The pure part (sanitiser + .md/.txt export) runs without a DOM too, for tests: globalThis.EdusionNotesCore.
   Same sanitiser rules as src/lib/notes-html.ts (the server is the authority). */
(function(){
'use strict';

/* ================================================================ core (no DOM) */
const MAX_BYTES=200000,MAX_INPUT=400000;
const INLINE=new Set(['strong','em','u','s','code']),PARA=new Set(['p','h1','h2']),LIST=new Set(['ul','ol']);
const RENAME={b:'strong',i:'em',strike:'s',del:'s',ins:'u',tt:'code',kbd:'code',samp:'code',var:'em',cite:'em',dfn:'em',
  div:'p',pre:'p',section:'p',article:'p',header:'p',footer:'p',main:'p',aside:'p',nav:'p',figure:'p',figcaption:'p',address:'p',
  dt:'p',dd:'p',tr:'p',caption:'p',summary:'p',details:'p',center:'p',legend:'p',h3:'h2',h4:'h2',h5:'h2',h6:'h2',dl:'ul',menu:'ul',dir:'ul'};
const KEEP=new Set(['p','h1','h2','strong','em','u','s','ul','ol','li','blockquote','code','br']);
const DROP=new Set(['script','style','iframe','frame','frameset','object','embed','applet','svg','math','template','noscript','noembed','noframes','textarea','select','option','optgroup','datalist','title','head','xmp','plaintext','canvas','audio','video','picture','map','button']);
const VOID=new Set(['area','base','col','embed','hr','img','input','keygen','link','meta','param','source','track','wbr','image']);
const TOKEN=/<!--[\s\S]*?(?:-->|$)|<![^>]{0,4000}>?|<\?[^>]{0,4000}>?|<(\/?)([a-zA-Z][a-zA-Z0-9:-]{0,40})([^>]{0,4000})>/g;
const escText=s=>s.replace(/&(?!(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const checkedOf=a=>{const m=/(?:^|[\s/])data-checked\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(a);if(!m)return undefined;return String(m[1]??m[2]??m[3]??'').trim().toLowerCase()==='true'};

function tree(input){
  const html=String(input==null?'':input).slice(0,MAX_INPUT);
  const root={tag:'#root',kids:[]},stack=[root],cur=()=>stack[stack.length-1];
  let drop=null,depth=0;
  const push=(tag,checked)=>{const el={tag,kids:[]};if(tag==='li'&&checked!==undefined)el.checked=checked;cur().kids.push(el);stack.push(el);return el};
  const closeInline=()=>{while(stack.length>1&&(INLINE.has(cur().tag)||PARA.has(cur().tag)))stack.pop()};
  const ensureInline=()=>{const t=cur().tag;if(t==='#root'||t==='blockquote')push('p');else if(LIST.has(t))push('li')};
  const text=raw=>{
    if(!raw)return;
    const t=cur().tag;
    if(!/\S/.test(raw)&&(t==='#root'||t==='blockquote'||LIST.has(t)))return;
    ensureInline();cur().kids.push(escText(raw));
  };
  const open=(name,attrs)=>{
    if(name==='br'){ensureInline();cur().kids.push({tag:'br',kids:[]});return}
    if(INLINE.has(name)){ensureInline();push(name);return}
    if(PARA.has(name)){
      closeInline();
      if(cur().tag==='li'){if(cur().kids.length)cur().kids.push({tag:'br',kids:[]});return}
      if(LIST.has(cur().tag))push('li');
      push(name);return;
    }
    if(LIST.has(name)||name==='blockquote'){closeInline();if(LIST.has(cur().tag))push('li');push(name);return}
    if(name==='li'){closeInline();if(cur().tag==='li')stack.pop();if(!LIST.has(cur().tag))push('ul');push('li',checkedOf(attrs))}
  };
  const close=name=>{
    for(let i=stack.length-1;i>0;i--){
      if(stack[i].tag===name){stack.length=i;return}
      if(name!=='li'&&LIST.has(stack[i].tag)&&INLINE.has(name))return;
    }
  };
  let last=0,m;
  TOKEN.lastIndex=0;
  while((m=TOKEN.exec(html))){
    if(m.index>last&&!drop)text(html.slice(last,m.index));
    last=TOKEN.lastIndex;
    if(m[2]===undefined)continue;
    const closing=m[1]==='/',raw=m[2].toLowerCase();
    if(drop){if(raw===drop)depth+=closing?-1:1;if(depth<=0){drop=null;depth=0}continue}
    if(DROP.has(raw)){if(!closing&&!/\/\s*$/.test(m[3])){drop=raw;depth=1}continue}
    if(VOID.has(raw))continue;
    const name=RENAME[raw]||raw;
    if(!KEEP.has(name)){if((raw==='td'||raw==='th')&&!closing)text(' ');continue}
    if(closing){if(name!=='br')close(name);else open('br','')}
    else open(name,m[3]);
  }
  if(!drop&&last<html.length)text(html.slice(last));
  return root;
}
function serialize(el){
  return el.kids.map(n=>{
    if(typeof n==='string')return n;
    if(n.tag==='br')return '<br>';
    if(INLINE.has(n.tag)&&!n.kids.length)return '';
    const attr=n.tag==='li'&&n.checked!==undefined?` data-checked="${n.checked?'true':'false'}"`:'';
    trimBr(n);
    return `<${n.tag}${attr}>${serialize(n)}</${n.tag}>`;
  }).join('');
}
/* a single <br> ending a line with other content is never visible (browsers add it while editing): drop it */
function trimBr(n){
  if(!(PARA.has(n.tag)||n.tag==='li'))return;
  const k=n.kids,last=k[k.length-1];
  if(k.length>1&&typeof last!=='string'&&last.tag==='br'){const prev=k[k.length-2];if(!(typeof prev!=='string'&&prev.tag==='br'))k.pop()}
}
const sanitize=h=>serialize(tree(h));
const NAMED={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',hellip:'…',ndash:'–',mdash:'–',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',bull:'•',middot:'·',copy:'©',reg:'®',trade:'™',deg:'°',times:'×',rarr:'→',larr:'←'};
const decode=s=>s.replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/g,(w,e)=>{
  if(e[0]==='#'){const n=e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);try{return n===160?' ':String.fromCodePoint(n)}catch(x){return w}}
  return NAMED[e]!==undefined?NAMED[e]:w;
});
const isBlank=clean=>!decode(String(clean).replace(/<[^>]*>/g,'')).trim();
const bytes=s=>{try{return new TextEncoder().encode(s).length}catch(e){return String(s).length*3}};

/* export: md = Markdown (title as "# ", checklists as "- [ ]"), txt = plain text */
function inlineOut(nodes,mode){
  return nodes.map(n=>{
    if(typeof n==='string')return decode(n);
    if(n.tag==='br')return '\n';
    if(LIST.has(n.tag))return '';
    const inner=inlineOut(n.kids,mode);
    if(mode!=='md'||!inner.trim())return inner;
    const mark={strong:'**',em:'*',s:'~~',code:'`'}[n.tag];
    if(!mark)return inner;
    const m=/^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    return m[1]+mark+m[2]+mark+m[3];
  }).join('');
}
function listOut(list,mode,depth){
  const pad='    '.repeat(depth),lines=[];let i=1;
  for(const li of list.kids){
    if(typeof li==='string'||li.tag!=='li')continue;
    const marker=li.checked!==undefined?(mode==='md'?`- [${li.checked?'x':' '}] `:`[${li.checked?'x':' '}] `):list.tag==='ol'?`${i++}. `:(mode==='md'?'- ':'• ');
    const text=inlineOut(li.kids.filter(k=>typeof k==='string'||!LIST.has(k.tag)),mode).replace(/\s+$/,'');
    lines.push(pad+marker+text.split('\n').join('\n'+pad+' '.repeat(marker.length)));
    li.kids.forEach(k=>{if(typeof k!=='string'&&LIST.has(k.tag))lines.push(listOut(k,mode,depth+1))});
  }
  return lines.join('\n');
}
function blocksOut(nodes,mode,top){
  const out=[];
  nodes.forEach((n,idx)=>{
    if(typeof n==='string'||INLINE.has(n.tag)||n.tag==='br'){const t=inlineOut([n],mode);if(t.trim())out.push(t);return}
    if(PARA.has(n.tag)){
      const t=inlineOut(n.kids,mode).replace(/\s+$/,'');
      if(!t.trim())return;
      const first=top&&!out.length&&idx===nodes.findIndex(k=>typeof k!=='string'&&PARA.has(k.tag)&&inlineOut(k.kids,mode).trim());
      if(mode==='md')out.push((first||n.tag==='h1'?'# ':n.tag==='h2'?'## ':'')+t);
      else out.push(t);
      return;
    }
    if(LIST.has(n.tag)){const t=listOut(n,mode,0);if(t.trim())out.push(t);return}
    if(n.tag==='li'){out.push(listOut({tag:'ul',kids:[n]},mode,0));return}
    if(n.tag==='blockquote'){const t=blocksOut(n.kids,mode,false).join('\n\n');if(t.trim())out.push(t.split('\n').map(l=>l?'> '+l:'>').join('\n'))}
  });
  return out;
}
const toMarkdown=html=>{const b=blocksOut(tree(sanitize(html)).kids,'md',true);return b.length?b.join('\n\n')+'\n':''};
const toText=html=>{const b=blocksOut(tree(sanitize(html)).kids,'txt',true);return b.length?b.join('\n\n')+'\n':''};
const plain=html=>decode(sanitize(html).replace(/<br>/g,'\n').replace(/<\/(p|h1|h2|li|blockquote)>/g,'\n').replace(/<[^>]*>/g,''));
const words=html=>{const t=plain(html).trim();return t?t.split(/\s+/).filter(Boolean).length:0};
const titleOf=html=>{const first=plain(html).split('\n').map(s=>s.trim()).find(Boolean)||'';return first.slice(0,80)};

const Core={sanitize,tree,serialize,toMarkdown,toText,words,isBlank,bytes,titleOf,MAX_BYTES};
globalThis.EdusionNotesCore=Core;
if(typeof document==='undefined'||!document.getElementById('ws'))return;

/* ================================================================ browser */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const I18N=window.EdusionI18n||{t:k=>k,ago:()=>'',lang:'en'};
const T=(k,v)=>I18N.t(k,v);
const MO=window.EdusionMotion||{reduced:()=>true,ease:()=>'ease-out',present(){},dismiss(a,b,d){d&&d()},sheet(){}};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=(n,s=18)=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
const store={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}},
  del(k){try{localStorage.removeItem(k)}catch(e){}}
};
const UI_KEY='edusion.mynotes.ui',DRAFT=id=>'edusion.mynotes.draft.'+id;
const ws=$('#ws');
const isPhone=()=>ws?.dataset.layout==='phone'||innerWidth<768;
const isMac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent||'');

/* ---------------------------------------------------------------- markup */
const fab=document.createElement('button');
fab.type='button';fab.className='pn-fab';fab.id='pn-fab';
fab.setAttribute('aria-label',T('mynotes.title'));
fab.setAttribute('aria-keyshortcuts','Alt+N');
fab.setAttribute('aria-expanded','false');
fab.setAttribute('aria-controls','pn-panel');
fab.dataset.tip=T('mynotes.fab_tip');fab.dataset.tipAlign='end';fab.dataset.tipPos='top';
fab.innerHTML=`${ic('notebook-pen',22)}<span class="pn-fab__dot" aria-hidden="true"></span>`;
fab.hidden=true;

const panel=document.createElement('section');
panel.className='pn';panel.id='pn-panel';panel.hidden=true;
panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-labelledby','pn-h');
const btn=(act,icon,label,extra='')=>`<button type="button" class="pn-btn" data-act="${act}" aria-label="${esc(label)}" data-tip="${esc(label)}" ${extra}>${icon}</button>`;
panel.innerHTML=`<div class="pn-grab" aria-hidden="true"></div>
<header class="pn-head">
  <h2 class="pn-h" id="pn-h">${esc(T('mynotes.title'))}</h2>
  <div class="pn-tools" role="toolbar" aria-label="${esc(T('mynotes.format'))}">
    ${btn('format','<span class="pn-aa" aria-hidden="true">Aa</span>',T('mynotes.format'),'aria-haspopup="true" aria-expanded="false" aria-controls="pn-fmt"')}
    ${btn('checklist',ic('list-checks',19),T('mynotes.checklist'),'aria-pressed="false" aria-keyshortcuts="'+(isMac?'Meta':'Control')+'+Shift+9"')}
    ${btn('more',ic('ellipsis',19),T('mynotes.more'),'aria-haspopup="menu" aria-expanded="false" aria-controls="pn-menu"')}
  </div>
  <div class="pn-win">
    ${btn('min',ic('minus',18),T('mynotes.minimize'))}
    ${btn('dock',ic('panel-right',18),T('mynotes.dock'),'aria-pressed="false"')}
    ${btn('close',ic('x',18),T('app.close'))}
    <button type="button" class="pn-done" data-act="close">${esc(T('mynotes.done'))}</button>
  </div>
</header>
<div class="pn-notice" id="pn-notice" role="alert" hidden><span class="pn-notice__t"></span><span class="pn-notice__acts"><button type="button" class="pn-link" data-act="reload">${esc(T('mynotes.reload'))}</button><button type="button" class="pn-link" data-act="keep">${esc(T('mynotes.keep'))}</button></span></div>
<div class="pn-scroll thin-scroll" id="pn-scroll">
  <p class="pn-meta" id="pn-meta"><span class="pn-meta__ago"></span><span class="pn-meta__state"></span></p>
  <div class="pn-ed" id="pn-ed" contenteditable="false" role="textbox" aria-multiline="true" aria-label="${esc(T('mynotes.title'))}" spellcheck="true" translate="no"></div>
</div>
<div class="pn-foot"></div>
<div class="pn-resize" aria-hidden="true" title="${esc(T('mynotes.resize'))}"></div>
<div class="pn-pop pn-fmt" id="pn-fmt" role="group" aria-label="${esc(T('mynotes.format'))}" hidden>
  <div class="pn-fmt__styles">
    <button type="button" data-fmt="h1" aria-pressed="false" class="pn-st pn-st--t">${esc(T('mynotes.f_title'))}</button>
    <button type="button" data-fmt="h2" aria-pressed="false" class="pn-st pn-st--h">${esc(T('mynotes.f_heading'))}</button>
    <button type="button" data-fmt="p" aria-pressed="false" class="pn-st">${esc(T('mynotes.f_body'))}</button>
  </div>
  <div class="pn-fmt__row">
    <button type="button" data-fmt="bold" aria-pressed="false" aria-label="${esc(T('mynotes.f_bold'))}" aria-keyshortcuts="${isMac?'Meta':'Control'}+B"><b aria-hidden="true">B</b></button>
    <button type="button" data-fmt="italic" aria-pressed="false" aria-label="${esc(T('mynotes.f_italic'))}" aria-keyshortcuts="${isMac?'Meta':'Control'}+I"><i aria-hidden="true">I</i></button>
    <button type="button" data-fmt="underline" aria-pressed="false" aria-label="${esc(T('mynotes.f_underline'))}" aria-keyshortcuts="${isMac?'Meta':'Control'}+U"><u aria-hidden="true">U</u></button>
    <button type="button" data-fmt="strikeThrough" aria-pressed="false" aria-label="${esc(T('mynotes.f_strike'))}"><s aria-hidden="true">S</s></button>
  </div>
  <div class="pn-fmt__row">
    <button type="button" data-fmt="ul" aria-pressed="false" aria-label="${esc(T('mynotes.f_bullets'))}" aria-keyshortcuts="${isMac?'Meta':'Control'}+Shift+8">${ic('list',19)}</button>
    <button type="button" data-fmt="ol" aria-pressed="false" aria-label="${esc(T('mynotes.f_numbers'))}" aria-keyshortcuts="${isMac?'Meta':'Control'}+Shift+7">${ic('list-ordered',19)}</button>
    <button type="button" data-fmt="quote" aria-pressed="false" aria-label="${esc(T('mynotes.f_quote'))}">${ic('text-quote',19)}</button>
    <button type="button" data-fmt="code" aria-pressed="false" aria-label="${esc(T('mynotes.f_mono'))}">${ic('code',19)}</button>
  </div>
</div>
<div class="pn-pop pn-menu" id="pn-menu" role="menu" aria-label="${esc(T('mynotes.more'))}" hidden>
  <button type="button" role="menuitem" tabindex="-1" data-menu="copy">${ic('copy',17)}<span>${esc(T('mynotes.copy'))}</span></button>
  <button type="button" role="menuitem" tabindex="-1" data-menu="txt">${ic('download',17)}<span>${esc(T('mynotes.dl_txt'))}</span></button>
  <button type="button" role="menuitem" tabindex="-1" data-menu="md">${ic('download',17)}<span>${esc(T('mynotes.dl_md'))}</span></button>
  <div class="pn-menu__sep" role="separator"></div>
  <button type="button" role="menuitem" tabindex="-1" data-menu="clear" class="is-danger">${ic('trash',17)}<span>${esc(T('mynotes.clear'))}</span></button>
  <div class="pn-menu__sep" role="separator"></div>
  <p class="pn-menu__words" id="pn-words"></p>
</div>
<div class="sr-only" id="pn-live" aria-live="polite"></div>`;
const scrim=document.createElement('div');scrim.className='pn-scrim';scrim.hidden=true;
const pill=document.createElement('button');
pill.type='button';pill.className='pn-pill';pill.hidden=true;
pill.innerHTML=`${ic('notebook-pen',15)}<span>${esc(T('mynotes.add'))}</span>`;
document.body.append(fab,scrim,panel,pill);

const ed=$('#pn-ed',panel),scroller=$('#pn-scroll',panel),fmtPop=$('#pn-fmt',panel),menu=$('#pn-menu',panel);
const tools=$('.pn-tools',panel),head=$('.pn-head',panel),foot=$('.pn-foot',panel),notice=$('#pn-notice',panel),live=$('#pn-live',panel);
ed.style.setProperty('--ph-title',JSON.stringify(T('mynotes.ph_title')));
ed.style.setProperty('--ph-body',JSON.stringify(T('mynotes.ph_body')));
try{document.execCommand('defaultParagraphSeparator',false,'p');document.execCommand('styleWithCSS',false,false)}catch(e){}

/* ---------------------------------------------------------------- state */
const S={sid:null,base:null,loaded:false,dirty:false,saving:false,again:false,conflict:null,tooLong:false,
  savedAt:null,retry:0,retryT:0,saveT:0,lastPut:0,open:false,mode:'float',min:false,loadSeq:0,hasNotes:new Set()};
let ui={};
try{ui=JSON.parse(store.get(UI_KEY)||'{}')||{}}catch(e){ui={}}
const saveUi=()=>store.set(UI_KEY,JSON.stringify(ui));

const announce=m=>{live.textContent='';setTimeout(()=>{live.textContent=m},50)};
const current=()=>sanitize(ed.innerHTML);

/* ---------------------------------------------------------------- editor helpers */
const BLOCK_SEL='p,h1,h2,li,blockquote';
function blockOf(node){
  let n=node&&node.nodeType===3?node.parentNode:node;
  while(n&&n!==ed){if(n.nodeType===1&&/^(P|H1|H2|LI)$/.test(n.tagName))return n;n=n.parentNode}
  return null;
}
const selRange=()=>{const s=getSelection();if(!s.rangeCount)return null;const r=s.getRangeAt(0);return ed.contains(r.commonAncestorContainer)?r:null};
/* caret as a character offset (text + line breaks), so the editor can be cleaned and the caret put back */
function caretOffset(){
  const r=selRange();if(!r)return null;
  const count=(c,o)=>{const x=document.createRange();x.setStart(ed,0);try{x.setEnd(c,o)}catch(e){return 0}const f=x.cloneContents();let n=0;const w=document.createTreeWalker(f,NodeFilter.SHOW_ALL);while(w.nextNode()){const k=w.currentNode;if(k.nodeType===3)n+=k.length;else if(k.nodeName==='BR')n+=1}return n};
  return {s:count(r.startContainer,r.startOffset),e:count(r.endContainer,r.endOffset)};
}
function pointAt(n){
  const w=document.createTreeWalker(ed,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let left=n,lastText=null;
  while(w.nextNode()){
    const k=w.currentNode;
    if(k.nodeType===3){if(left<=k.length)return [k,left];left-=k.length;lastText=k}
    else if(k.nodeName==='BR'){if(left===0)return [k.parentNode,[...k.parentNode.childNodes].indexOf(k)];left-=1}
  }
  return lastText?[lastText,lastText.length]:[ed,ed.childNodes.length];
}
function setCaret(o){
  if(!o)return;
  try{const r=document.createRange();const a=pointAt(o.s),b=pointAt(o.e);r.setStart(a[0],a[1]);r.setEnd(b[0],b[1]);const s=getSelection();s.removeAllRanges();s.addRange(r)}catch(e){}
}
function caretToEnd(el){
  const r=document.createRange();r.selectNodeContents(el||ed);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);
}
/* keep the live editor inside the allowed subset (Chrome sometimes adds spans/styles while editing) */
const ALLOWED_LIVE='p,h1,h2,strong,em,u,s,ul,ol,li,blockquote,code,br,b,i,span.pn-cb';
function needsScrub(){
  if(ed.querySelector(`:not(${ALLOWED_LIVE})`))return true;
  if(ed.querySelector('[style],[class]:not(.pn-cb),[id],[href],[src]'))return true;
  for(const n of ed.childNodes){if(n.nodeType===3&&n.textContent.trim())return true;if(n.nodeType===1&&/^(STRONG|EM|U|S|CODE|B|I|BR)$/.test(n.nodeName))return true}
  return false;
}
function scrub(force){
  if(!force&&!needsScrub())return;
  const o=caretOffset();
  ed.innerHTML=sanitize(ed.innerHTML)||'<p><br></p>';
  decorate();
  if(o&&document.activeElement===ed)setCaret(o);
}
/* the checkbox of a checklist item: a real focusable checkbox (Space toggles), stripped on save */
function decorate(){
  if(!ed.firstChild)ed.innerHTML='<p><br></p>';
  $$('[data-checked]:not(li)',ed).forEach(n=>n.removeAttribute('data-checked'));
  $$('.pn-cb',ed).forEach(cb=>{const li=cb.parentNode;if(!li||li.nodeName!=='LI'||!li.hasAttribute('data-checked')||li.firstChild!==cb)cb.remove()});
  $$('li[data-checked]',ed).forEach(li=>{
    let cb=li.firstChild;
    if(!(cb&&cb.nodeType===1&&cb.classList.contains('pn-cb'))){
      cb=document.createElement('span');cb.className='pn-cb';cb.contentEditable='false';cb.setAttribute('role','checkbox');cb.tabIndex=0;
      li.insertBefore(cb,li.firstChild);
    }
    const on=li.getAttribute('data-checked')==='true';
    cb.setAttribute('aria-checked',String(on));
    const label=(li.textContent||'').trim().slice(0,120);
    cb.setAttribute('aria-label',label||T('mynotes.item_empty'));
  });
  const first=ed.firstElementChild;
  ed.classList.toggle('is-t0',!!first&&/^(P|H1|H2)$/.test(first.nodeName)&&!(first.textContent||'').trim());
  ed.classList.toggle('is-b0',ed.children.length===1&&/^(P|H1|H2)$/.test(first?.nodeName||''));
}
function setEditor(html){
  ed.innerHTML=sanitize(html)||'<p><br></p>';
  decorate();
}

/* ---------------------------------------------------------------- saving */
const readDraft=id=>{try{return JSON.parse(store.get(DRAFT(id))||'null')}catch(e){return null}};
const writeDraft=()=>{if(S.sid&&S.loaded)store.set(DRAFT(S.sid),JSON.stringify({html:current(),base:S.base,t:Date.now()}))};
const clearDraft=id=>store.del(DRAFT(id||S.sid));

function metaRender(){
  const ago=$('.pn-meta__ago',panel),st=$('.pn-meta__state',panel);
  let state='';
  if(S.tooLong)state=T('mynotes.too_long');
  else if(S.retry)state=T('mynotes.retrying');
  else if(S.saving||S.dirty)state=S.loaded?T('mynotes.saving'):'';
  else if(S.savedAt)state=T('mynotes.saved');
  st.textContent=state;
  st.classList.toggle('is-warn',S.tooLong||!!S.retry);
  // "Edited 5 minutes ago"; under a minute the state ("Saved") says enough
  ago.textContent=S.savedAt&&Date.now()-S.savedAt>=60000?T('mynotes.edited',{ago:I18N.ago(S.savedAt)}):'';
  $('#pn-meta',panel).classList.toggle('has-both',!!(ago.textContent&&state));
}
setInterval(()=>{if(S.open)metaRender()},30000);

function setHasNotes(id,yes){
  if(!id)return;
  yes?S.hasNotes.add(id):S.hasNotes.delete(id);
  if(id===S.sid)fab.classList.toggle('has-notes',yes);
  markRecents();
}

function changed(){
  if(!S.loaded||!S.sid)return;
  S.dirty=true;
  decorate();
  writeDraft();
  if(!S.conflict){clearTimeout(S.saveT);S.saveT=setTimeout(save,800)}
  metaRender();
}

async function save(opts={}){
  clearTimeout(S.saveT);
  if(!S.sid||!S.loaded||S.conflict)return;
  if(!S.dirty&&!opts.force)return;
  if(S.saving){S.again=true;return}
  const gap=Date.now()-S.lastPut;
  if(gap<1500&&!opts.keepalive&&!opts.force){S.saveT=setTimeout(save,1500-gap);return}
  const sid=S.sid,html=current();
  if(bytes(html)>MAX_BYTES){S.tooLong=true;metaRender();announce(T('mynotes.too_long'));return}
  S.tooLong=false;
  S.saving=true;S.lastPut=Date.now();metaRender();
  const body=JSON.stringify({html,base:S.base,...(opts.force?{force:true}:{})});
  let res=null,data=null;
  try{
    res=await fetch('/api/sessions/'+encodeURIComponent(sid)+'/notes',{method:'PUT',headers:{'Content-Type':'application/json',Accept:'application/json'},body,keepalive:!!opts.keepalive&&body.length<60000,credentials:'same-origin'});
    data=await res.json().catch(()=>null);
  }catch(e){res=null}
  S.saving=false;
  if(sid!==S.sid)return; // the note was switched meanwhile; its draft stays and is sent on next open
  if(res&&res.ok&&data){
    S.base=data.updatedAt;S.retry=0;S.savedAt=new Date();
    const now=current();
    if(now===html){S.dirty=false;clearDraft(sid)}else writeDraft();
    setHasNotes(sid,!isBlank(html));
    metaRender();
    if(S.again||S.dirty){S.again=false;S.saveT=setTimeout(save,800)}
    return;
  }
  if(res&&res.status===401){writeDraft();location.href='/login?next=/app';return}
  if(res&&res.status===409&&data&&data.current){showConflict(data.current);return}
  if(res&&res.status===413){S.tooLong=true;metaRender();announce(T('mynotes.too_long'));return}
  // offline, server error, rate limit: try again a little later (2 s, 4 s, 8 s … up to 30 s); the draft is safe
  S.retry=Math.min(S.retry+1,6);
  metaRender();
  if(S.retry===1)announce(T('mynotes.retrying'));
  clearTimeout(S.retryT);
  S.retryT=setTimeout(()=>save({force:false}),Math.min(30000,1000*Math.pow(2,S.retry)));
}
function flush(keepalive){if(S.dirty&&!S.conflict&&!S.tooLong){S.lastPut=0;save({keepalive})}}

function showConflict(cur){
  S.conflict=cur;
  $('.pn-notice__t',notice).textContent=T('mynotes.conflict');
  notice.hidden=false;
  metaRender();
}
function hideConflict(){S.conflict=null;notice.hidden=true}
notice.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const c=S.conflict;if(!c)return;
  if(b.dataset.act==='reload'){
    hideConflict();setEditor(c.html);S.base=c.updatedAt;S.dirty=false;clearDraft();setHasNotes(S.sid,!isBlank(c.html));metaRender();
  }else{
    hideConflict();S.base=c.updatedAt;S.dirty=true;S.lastPut=0;save({force:true});
  }
  ed.focus();
});

/* ---------------------------------------------------------------- loading a note */
async function load(id){
  const seq=++S.loadSeq;
  S.loaded=false;ed.contentEditable='false';
  let data=null;
  for(let i=0;i<5&&seq===S.loadSeq;i++){
    try{
      const r=await fetch('/api/sessions/'+encodeURIComponent(id)+'/notes',{headers:{Accept:'application/json'},credentials:'same-origin'});
      if(r.status===401){location.href='/login?next=/app';return}
      if(r.status===404)return;
      if(r.ok){data=await r.json();break}
    }catch(e){}
    await new Promise(ok=>setTimeout(ok,1000*Math.pow(2,i)));
  }
  if(seq!==S.loadSeq||!data)return;
  const draft=readDraft(id);
  S.base=data.updatedAt;S.savedAt=data.updatedAt?new Date(data.updatedAt):null;S.dirty=false;S.retry=0;S.tooLong=false;
  hideConflict();
  if(draft&&typeof draft.html==='string'&&sanitize(draft.html)!==data.html){
    setEditor(draft.html);S.loaded=true;S.dirty=true;
    if(draft.base===data.updatedAt)S.saveT=setTimeout(save,300); // unsent writing from last time
    else showConflict({html:data.html,updatedAt:data.updatedAt}); // the server copy moved on too: ask
  }else{
    if(draft)clearDraft(id);
    setEditor(data.html);S.loaded=true;
  }
  ed.contentEditable='true';
  setHasNotes(id,!isBlank(data.html)||(draft&&!isBlank(draft.html||'')));
  metaRender();
  if(S.open&&!isPhone())focusEditor(false);
}
async function recheck(){
  // back to this tab: pick up writing saved from another tab (only when nothing here is unsaved)
  if(!S.sid||!S.loaded||S.dirty||S.saving||S.conflict)return;
  try{
    const r=await fetch('/api/sessions/'+encodeURIComponent(S.sid)+'/notes',{headers:{Accept:'application/json'},credentials:'same-origin'});
    if(!r.ok)return;
    const d=await r.json();
    if(S.dirty||S.saving||d.updatedAt===S.base)return;
    const o=document.activeElement===ed?caretOffset():null;
    setEditor(d.html);S.base=d.updatedAt;S.savedAt=d.updatedAt?new Date(d.updatedAt):null;
    if(o)setCaret(o);
    setHasNotes(S.sid,!isBlank(d.html));metaRender();
  }catch(e){}
}
function switchTo(id){
  if(id===S.sid)return;
  if(S.sid)flush(true);
  clearTimeout(S.saveT);clearTimeout(S.retryT);
  S.sid=id;S.base=null;S.dirty=false;S.saving=false;S.again=false;S.retry=0;S.savedAt=null;S.tooLong=false;
  hideConflict();setEditor('');ed.contentEditable='false';
  fab.hidden=!id;
  fab.classList.toggle('has-notes',S.hasNotes.has(id));
  metaRender();
  if(id)load(id);
  else if(S.open)close(false);
}
document.addEventListener('edusion:session',e=>switchTo(e.detail&&e.detail.id||null));
if(window.__edusionNoteId)switchTo(window.__edusionNoteId);

/* which notes have My notes: a small mark in Recents / Pinned */
function markRecents(){
  $$('#ws-history [data-session-id]').forEach(row=>{
    const has=S.hasNotes.has(row.dataset.sessionId);
    let m=row.querySelector('.pn-mark');
    if(has&&!m){
      m=document.createElement('span');m.className='pn-mark';m.innerHTML=ic('notebook-pen',13)+`<span class="sr-only">${esc(T('mynotes.has'))}</span>`;
      m.title=T('mynotes.has');
      const t=row.querySelector('.ws-history-item__title');
      (t||row).append(m);
    }else if(!has&&m)m.remove();
  });
}
['ws-history-recents','ws-history-pinned'].forEach(id=>{const el=document.getElementById(id);if(el)new MutationObserver(()=>markRecents()).observe(el,{childList:true})});
fetch('/api/notes',{headers:{Accept:'application/json'},credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{
  if(!d)return;(d.sessions||[]).forEach(id=>S.hasNotes.add(id));
  if(S.sid&&S.loaded)S.hasNotes[isBlank(current())?'delete':'add'](S.sid);
  fab.classList.toggle('has-notes',S.hasNotes.has(S.sid));markRecents();
}).catch(()=>{});

/* ---------------------------------------------------------------- window: open / close / mode */
const clamp=(min,v,max)=>Math.max(min,Math.min(max,v));
/* the window and the docked panel sit just left of the Study tools panel, so the tools stay one click away */
function rightEdge(){
  const tp=$('#ws-tools-pane');
  if(tp&&!isPhone()){const r=tp.getBoundingClientRect();if(r.width>0&&r.left>innerWidth/2&&getComputedStyle(tp).display!=='none')return Math.round(r.left)-12}
  return innerWidth-24;
}
function geometry(){
  const vw=innerWidth,vh=innerHeight;
  const w=clamp(300,ui.w||400,Math.max(300,vw-24)),h=clamp(240,ui.h||560,Math.max(240,vh-24));
  // bottom: clear of the "Ask about the sources" bar when it shows
  const ask=$('#ws-ask'),ar=ask&&!ask.hidden?ask.getBoundingClientRect():null;
  const floor=ar&&ar.height?ar.top-12:vh-24;
  const defX=rightEdge()-w,defY=Math.max(12,floor-h);
  const x=clamp(12,ui.x==null?defX:ui.x,Math.max(12,vw-w-12)),y=clamp(12,ui.y==null?defY:ui.y,Math.max(12,vh-(S.min?56:h)-12));
  return {x,y,w,h};
}
function applyMode(){
  const phone=isPhone();
  S.mode=phone?'sheet':ui.dock?'dock':'float';
  panel.dataset.mode=S.mode;
  panel.setAttribute('aria-modal',phone?'true':'false');
  panel.dataset.min=String(S.min&&S.mode==='float');
  const dockBtn=$('[data-act="dock"]',panel);
  dockBtn.setAttribute('aria-pressed',String(S.mode==='dock'));
  const dl=T(S.mode==='dock'?'mynotes.undock':'mynotes.dock');dockBtn.setAttribute('aria-label',dl);dockBtn.dataset.tip=dl;
  const minBtn=$('[data-act="min"]',panel),ml=T(S.min?'mynotes.restore':'mynotes.minimize');minBtn.setAttribute('aria-label',ml);minBtn.dataset.tip=ml;
  (phone?foot:head).insertBefore(tools,phone?foot.firstChild:$('.pn-win',panel));
  if(S.mode==='float'){
    const g=geometry();
    Object.assign(panel.style,{left:g.x+'px',top:g.y+'px',width:g.w+'px',height:S.min?'':g.h+'px'});
  }else{
    panel.style.left=panel.style.top=panel.style.width=panel.style.height='';
  }
  if(S.mode==='dock'){
    const top=($('#ws-top')?.getBoundingClientRect().bottom||56);
    panel.style.setProperty('--pn-top',Math.max(0,Math.round(top))+'px');
    panel.style.setProperty('--pn-right',Math.max(12,innerWidth-rightEdge())+'px');
  }
  document.documentElement.classList.toggle('pn-docked',S.open&&S.mode==='dock');
  scrim.hidden=!(S.open&&phone);
  fab.classList.toggle('is-under',S.open&&(phone||S.mode==='dock'));
  keyboardFit();
}
function focusEditor(atEnd){
  if(!S.loaded)return;
  ed.focus({preventScroll:true});
  if(atEnd||!selRange())caretToEnd(ed.lastElementChild||ed);
}
function open(opts={}){
  if(!S.sid)return;
  closePops();
  if(S.open){if(opts.focus!==false)focusEditor(false);return}
  S.open=true;S.min=false;
  panel.hidden=false;
  applyMode();
  fab.setAttribute('aria-expanded','true');
  if(!isPhone()){ui.open=true;saveUi()}
  animateIn();
  metaRender();
  if(opts.focus!==false)requestAnimationFrame(()=>focusEditor(!selRange()));
}
function close(restoreFocus=true){
  if(!S.open)return;
  closePops();
  flush(false);
  S.open=false;
  fab.setAttribute('aria-expanded','false');
  if(!isPhone()){ui.open=false;saveUi()}
  const done=()=>{panel.hidden=true;scrim.hidden=true;document.documentElement.classList.remove('pn-docked');fab.classList.remove('is-under');panel.style.transform='';panel.style.opacity=''};
  animateOut(done);
  if(restoreFocus&&!fab.hidden)fab.focus({preventScroll:true});
}
const toggle=()=>S.open?close():open();
/* a spring scale-and-fade out of the button (desktop window), a slide up (phone sheet); only a fade under reduced motion */
function animateIn(){
  if(!panel.animate)return;
  if(MO.reduced()){panel.animate([{opacity:0},{opacity:1}],{duration:160,easing:'linear'});return}
  if(S.mode==='sheet'){MO.present(panel,scrim);return}
  const p=panel.getBoundingClientRect(),f=fab.getBoundingClientRect();
  const ox=clamp(0,f.left+f.width/2-p.left,p.width),oy=clamp(0,f.top+f.height/2-p.top,p.height);
  panel.style.transformOrigin=S.mode==='dock'?'100% 50%':`${ox}px ${oy}px`;
  panel.animate([{opacity:0,transform:S.mode==='dock'?'translate3d(24px,0,0)':'scale(0.6)'},{opacity:1,transform:'none'}],{duration:440,easing:MO.ease('spring')});
}
function animateOut(done){
  if(!panel.animate||panel.hidden){done();return}
  if(MO.reduced()){const a=panel.animate([{opacity:1},{opacity:0}],{duration:140,easing:'linear',fill:'forwards'});a.onfinish=()=>{done();a.cancel()};return}
  if(S.mode==='sheet'){MO.dismiss(panel,scrim,done);return}
  const a=panel.animate([{opacity:1,transform:'none'},{opacity:0,transform:S.mode==='dock'?'translate3d(24px,0,0)':'scale(0.7)'}],{duration:200,easing:'cubic-bezier(0.32, 0, 0.67, 0)',fill:'forwards'});
  a.onfinish=()=>{done();a.cancel()};
}

fab.addEventListener('click',toggle);
scrim.addEventListener('click',()=>close());
panel.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b||!panel.contains(b)||b.closest('#pn-notice'))return;
  const a=b.dataset.act;
  if(a==='close')close();
  else if(a==='min'){S.min=!S.min;closePops();applyMode();if(!S.min)focusEditor(false)}
  else if(a==='dock'){ui.dock=!ui.dock;S.min=false;saveUi();applyMode();animateIn();focusEditor(false)}
  else if(a==='format')togglePop(fmtPop,b);
  else if(a==='more')togglePop(menu,b);
  else if(a==='checklist'){ed.focus({preventScroll:true});restoreSel();toggleChecklist()}
});
/* toolbar buttons never take the caret out of the editor */
panel.addEventListener('mousedown',e=>{if(e.target.closest('.pn-tools .pn-btn,.pn-fmt button'))e.preventDefault()});

/* drag the window by its header; resize from the corner. Both remembered. */
function dragger(handle,onMove,onEnd){
  handle.addEventListener('pointerdown',e=>{
    if(e.button!==0||S.mode!=='float')return;
    if(handle===head&&e.target.closest('button'))return;
    const r=panel.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;
    handle.setPointerCapture(e.pointerId);
    panel.classList.add('is-moving');
    const move=ev=>onMove(r,ev.clientX-sx,ev.clientY-sy);
    const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);panel.classList.remove('is-moving');onEnd()};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);
    e.preventDefault();
  });
}
dragger(head,(r,dx,dy)=>{
  const x=clamp(8,r.left+dx,innerWidth-r.width-8),y=clamp(8,r.top+dy,innerHeight-Math.min(r.height,56)-8);
  panel.style.left=x+'px';panel.style.top=y+'px';
},()=>{const r=panel.getBoundingClientRect();ui.x=Math.round(r.left);ui.y=Math.round(r.top);saveUi()});
dragger($('.pn-resize',panel),(r,dx,dy)=>{
  panel.style.width=clamp(300,r.width+dx,innerWidth-r.left-8)+'px';
  panel.style.height=clamp(240,r.height+dy,innerHeight-r.top-8)+'px';
},()=>{const r=panel.getBoundingClientRect();ui.w=Math.round(r.width);ui.h=Math.round(r.height);saveUi()});
head.addEventListener('dblclick',e=>{if(S.mode==='float'&&!e.target.closest('button')){S.min=!S.min;applyMode()}});
addEventListener('resize',()=>{if(S.open){applyMode()}else{fab.classList.remove('is-under')}});
if(window.ResizeObserver&&$('#ws-tools-pane'))new ResizeObserver(()=>{if(S.open&&S.mode==='dock')applyMode()}).observe($('#ws-tools-pane'));

/* phones: the sheet stays above the on-screen keyboard */
function keyboardFit(){
  const vv=window.visualViewport;
  if(S.mode!=='sheet'||!vv){panel.style.removeProperty('--pn-kb');panel.style.removeProperty('--pn-vh');return}
  const kb=Math.max(0,innerHeight-vv.height-vv.offsetTop);
  panel.style.setProperty('--pn-kb',Math.round(kb)+'px');
  panel.style.setProperty('--pn-vh',Math.round(vv.height)+'px');
  panel.classList.toggle('has-kb',kb>80);
}
if(window.visualViewport){visualViewport.addEventListener('resize',()=>{keyboardFit();if(S.open&&S.mode==='sheet')keepCaretVisible()});visualViewport.addEventListener('scroll',keyboardFit)}
function keepCaretVisible(){
  const r=selRange();if(!r)return;
  const rect=(r.getClientRects()[0])||blockOf(r.startContainer)?.getBoundingClientRect();if(!rect)return;
  const box=scroller.getBoundingClientRect();
  if(rect.bottom>box.bottom-12)scroller.scrollTop+=rect.bottom-box.bottom+24;
  else if(rect.top<box.top+8)scroller.scrollTop-=box.top-rect.top+24;
}
MO.sheet(panel,{enabled:()=>S.mode==='sheet',handle:'.pn-grab,.pn-head',scroller:()=>({scrollTop:1}),scrim,close:()=>{panel.style.transform='';close()}});

/* ---------------------------------------------------------------- popovers (Aa, ⋯) */
let savedRange=null;
const keepSel=()=>{const r=selRange();if(r)savedRange=r.cloneRange()};
const restoreSel=()=>{if(savedRange&&!selRange()){const s=getSelection();s.removeAllRanges();s.addRange(savedRange)}};
function togglePop(pop,from){
  const wasOpen=!pop.hidden;
  closePops();
  if(wasOpen)return;
  keepSel();
  pop.hidden=false;from.setAttribute('aria-expanded','true');pop._from=from;
  placePop(pop,from);
  if(pop===menu){$('#pn-words',panel).textContent=T('mynotes.words',{count:words(current())});$('[role="menuitem"]',menu).focus()}
  else syncFormat();
  MO.present(pop);
}
function placePop(pop,from){
  const p=panel.getBoundingClientRect(),b=from.getBoundingClientRect();
  pop.style.left=pop.style.top=pop.style.bottom=pop.style.right='';
  const w=pop.offsetWidth||260;
  const left=clamp(8,b.left-p.left+b.width/2-w/2,p.width-w-8);
  pop.style.left=left+'px';
  if(S.mode==='sheet')pop.style.bottom=(p.bottom-b.top+8)+'px';
  else pop.style.top=(b.bottom-p.top+6)+'px';
}
function closePops(){
  [fmtPop,menu].forEach(p=>{if(!p.hidden){p.hidden=true;p._from&&p._from.setAttribute('aria-expanded','false')}});
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.pn-pop,[data-act="format"],[data-act="more"]'))closePops()},true);
menu.addEventListener('keydown',e=>{
  const items=$$('[role="menuitem"]',menu),i=items.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();items[e.key==='Home'?0:items.length-1].focus()}
  else if(e.key==='Tab'){closePops()}
});
menu.addEventListener('click',async e=>{
  const b=e.target.closest('[data-menu]');if(!b)return;
  const what=b.dataset.menu,html=current();
  closePops();
  const name=(titleOf(html)||T('mynotes.title')).replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,60)||'notes';
  if(what==='copy'){
    const text=toText(html);
    try{
      if(navigator.clipboard&&window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);
      else await navigator.clipboard.writeText(text);
    }catch(x){try{await navigator.clipboard.writeText(text)}catch(y){}}
    flash(T('mynotes.copied'));
  }else if(what==='txt'||what==='md'){
    const blob=new Blob([what==='md'?toMarkdown(html):toText(html)],{type:what==='md'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name+'.'+what;document.body.append(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
  }else if(what==='clear'){
    if(await confirmClear()){setEditor('');changed();S.lastPut=0;save();announce(T('mynotes.saved'))}
  }
  ed.focus({preventScroll:true});
});
function flash(m){const st=$('.pn-meta__state',panel);st.textContent=m;announce(m);setTimeout(metaRender,1600)}
function confirmClear(){
  return new Promise(resolve=>{
    const box=document.createElement('div'),bg=document.createElement('div');
    bg.className='ws-sheet-scrim pn-confirm-scrim';
    box.className='ws-addsheet st-confirm pn-confirm';
    box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','pn-cf-h');box.setAttribute('aria-describedby','pn-cf-b');
    box.innerHTML=`<h2 class="st-confirm__h" id="pn-cf-h">${esc(T('mynotes.clear_h'))}</h2><p class="st-confirm__b" id="pn-cf-b">${esc(T('mynotes.clear_b'))}</p><div class="st-confirm__acts"><button class="ghost-btn" type="button" data-c="no">${esc(T('app.cancel'))}</button><button class="btn btn--sm pn-danger" type="button" data-c="yes">${esc(T('mynotes.clear_ok'))}</button></div>`;
    document.body.append(bg,box);
    const end=yes=>{MO.dismiss(box,bg,()=>{box.remove();bg.remove()});resolve(yes)};
    box.addEventListener('click',e=>{const c=e.target.closest('[data-c]');if(c)end(c.dataset.c==='yes')});
    bg.addEventListener('click',()=>end(false));
    box.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end(false)}
      if(e.key==='Tab'){const bs=$$('button',box);if(e.shiftKey&&document.activeElement===bs[0]){e.preventDefault();bs[1].focus()}else if(!e.shiftKey&&document.activeElement===bs[1]){e.preventDefault();bs[0].focus()}}
    });
    $('[data-c="no"]',box).focus();
    MO.present(box,bg);
  });
}

/* ---------------------------------------------------------------- formatting */
function exec(cmd,val){try{return document.execCommand(cmd,false,val)}catch(e){return false}}
function selectedItems(){
  const r=selRange();if(!r)return [];
  const all=$$('li',ed).filter(li=>r.intersectsNode(li));
  return all.filter(li=>!all.some(o=>o!==li&&li.contains(o)));
}
function inside(tag){const r=selRange();if(!r)return null;let n=r.startContainer;while(n&&n!==ed){if(n.nodeName===tag)return n;n=n.parentNode}return null}
function toggleChecklist(){
  if(!selRange())caretToEnd(ed.lastElementChild||ed);
  let items=selectedItems();
  if(items.length&&items.every(li=>li.hasAttribute('data-checked'))){
    // checklist off: back to plain lines
    exec(items[0].parentNode.nodeName==='OL'?'insertOrderedList':'insertUnorderedList');
  }else if(items.length&&items.every(li=>li.parentNode.nodeName==='UL')){
    items.forEach(li=>{if(!li.hasAttribute('data-checked'))li.setAttribute('data-checked','false')});
  }else{
    if(items.length&&items[0].parentNode.nodeName==='OL')exec('insertOrderedList');
    exec('insertUnorderedList');
    selectedItems().forEach(li=>{if(!li.hasAttribute('data-checked'))li.setAttribute('data-checked','false')});
  }
  scrub();decorate();changed();syncFormat();
}
function unwrap(el){const p=el.parentNode;while(el.firstChild)p.insertBefore(el.firstChild,el);p.removeChild(el)}
function fmt(kind){
  ed.focus({preventScroll:true});restoreSel();
  if(!selRange())caretToEnd(ed.lastElementChild||ed);
  if(kind==='h1'||kind==='h2'||kind==='p'){
    const q=inside('BLOCKQUOTE');
    if(selectedItems().length)exec(selectedItems()[0].parentNode.nodeName==='OL'?'insertOrderedList':'insertUnorderedList');
    exec('formatBlock','<'+kind+'>');
    if(q&&kind!=='p'&&q.isConnected){const o=caretOffset();unwrap(q);setCaret(o)}
  }else if(kind==='ul'){
    const items=selectedItems();
    if(items.length&&items.every(li=>li.hasAttribute('data-checked'))&&items[0].parentNode.nodeName==='UL')items.forEach(li=>li.removeAttribute('data-checked'));
    else exec('insertUnorderedList');
  }else if(kind==='ol'){
    const items=selectedItems();
    exec('insertOrderedList');
    items.forEach(li=>li.isConnected&&li.removeAttribute('data-checked'));
  }else if(kind==='quote'){
    const q=inside('BLOCKQUOTE');
    if(q){const o=caretOffset();unwrap(q);setCaret(o)}
    else exec('formatBlock','<blockquote>');
  }else if(kind==='code'){
    const c=inside('CODE'),r=selRange();
    if(c){const o=caretOffset();unwrap(c);setCaret(o)}
    else if(r&&!r.collapsed)exec('insertHTML','<code>'+esc(r.toString())+'</code>');
  }else exec(kind);
  scrub();decorate();changed();syncFormat();
}
fmtPop.addEventListener('click',e=>{const b=e.target.closest('[data-fmt]');if(b)fmt(b.dataset.fmt)});
fmtPop.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();const f=fmtPop._from;closePops();f&&f.focus()}});
function syncFormat(){
  const r=selRange();
  const blk=r?blockOf(r.startContainer):null;
  const st=c=>{try{return document.queryCommandState(c)}catch(e){return false}};
  const items=r?selectedItems():[];
  const isCheck=items.length>0&&items.every(li=>li.hasAttribute('data-checked'));
  const on={
    h1:!!blk&&blk.nodeName==='H1',h2:!!blk&&blk.nodeName==='H2',p:!!blk&&blk.nodeName==='P',
    bold:r?st('bold'):false,italic:r?st('italic'):false,underline:r?st('underline'):false,strikeThrough:r?st('strikeThrough'):false,
    ul:items.length>0&&!isCheck&&items[0].parentNode.nodeName==='UL',ol:items.length>0&&items[0].parentNode.nodeName==='OL',
    quote:!!inside('BLOCKQUOTE'),code:!!inside('CODE')
  };
  $$('[data-fmt]',fmtPop).forEach(b=>b.setAttribute('aria-pressed',String(!!on[b.dataset.fmt])));
  $('[data-act="checklist"]',panel).setAttribute('aria-pressed',String(isCheck));
}
document.addEventListener('selectionchange',()=>{if(selRange()){keepSel();syncFormat()}onSelection()});

/* ---------------------------------------------------------------- editor events */
let composing=false,enterInfo=null;
ed.addEventListener('compositionstart',()=>{composing=true});
ed.addEventListener('compositionend',()=>{composing=false;changed()});
ed.addEventListener('keydown',e=>{
  if(e.isComposing||composing||e.keyCode===229)return; // IME (Hindi, Marathi…): never steal its keys
  const mod=isMac?e.metaKey:e.ctrlKey;
  if(mod&&!e.altKey){
    const k=e.key.toLowerCase();
    if(!e.shiftKey&&(k==='b'||k==='i'||k==='u')){e.preventDefault();fmt(k==='b'?'bold':k==='i'?'italic':'underline');return}
    if(e.shiftKey&&(e.code==='Digit7'||e.code==='Digit8')){e.preventDefault();fmt(e.code==='Digit7'?'ol':'ul');return}
    if(e.shiftKey&&e.code==='Digit9'){e.preventDefault();toggleChecklist();return}
    if(e.key==='Enter'){const li=blockOf(selRange()?.startContainer);if(li&&li.nodeName==='LI'&&li.hasAttribute('data-checked')){e.preventDefault();toggleItem(li)}return}
  }
  if(e.key==='Enter'&&!e.shiftKey){
    const r=selRange(),li=r&&blockOf(r.startContainer);
    const check=li&&li.nodeName==='LI'&&li.hasAttribute('data-checked');
    if(check&&r.collapsed&&!(li.textContent||'').trim()&&!li.querySelector('ul,ol')){e.preventDefault();enterInfo=null;uncheckLine(li);return}
    enterInfo=check?{li,was:li.getAttribute('data-checked')}:null;
  }
  if(e.key==='Backspace'&&!mod){
    const r=selRange();if(!r||!r.collapsed)return;
    const li=blockOf(r.startContainer);
    if(li&&li.nodeName==='LI'&&li.hasAttribute('data-checked')){
      const x=document.createRange();x.selectNodeContents(li);x.setEnd(r.startContainer,r.startOffset);
      if(!x.toString().trim()&&!x.cloneContents().querySelector('br')){
        e.preventDefault();
        uncheckLine(li);
      }
    }
  }
});
ed.addEventListener('input',e=>{
  if(e.isComposing||composing){return}
  const t=e.inputType||'';
  if(t==='insertParagraph'&&enterInfo){
    const r=selRange(),cur=r&&blockOf(r.startContainer),{li,was}=enterInfo;enterInfo=null;
    if(cur&&cur.nodeName==='LI'&&cur!==li){
      if(li.isConnected&&!(li.textContent||'').trim()){li.setAttribute('data-checked','false');cur.setAttribute('data-checked',was)}
      else cur.setAttribute('data-checked','false');
    }
  }
  if(t==='insertText'&&e.data===' ')shortcut();
  if(t.startsWith('insertFrom')||t.startsWith('delete')||t.startsWith('format'))scrub();
  else if(needsScrub())scrub();
  changed();
  if(S.mode==='sheet')keepCaretVisible();
});
/* Markdown-style starts: "- " bullets, "1. " numbers, "[] " checklist, "# " heading */
function shortcut(){
  const r=selRange();if(!r||!r.collapsed)return;
  const blk=blockOf(r.startContainer);if(!blk||blk.nodeName==='LI'||blk.closest('blockquote')||blk.parentNode!==ed)return;
  const x=document.createRange();x.selectNodeContents(blk);x.setEnd(r.startContainer,r.startOffset);
  const before=x.toString().replace(/ /g,' ');
  const kind=/^[-*•] $/.test(before)?'ul':/^1[.)] $/.test(before)?'ol':/^\[ ?\] $/.test(before)?'check':/^\[[xX]\] $/.test(before)?'checked':/^# $/.test(before)?'h2':null;
  if(!kind)return;
  x.deleteContents();
  const tag=kind==='ol'?'ol':kind==='h2'?'h2':'ul';
  let target;
  if(tag==='h2'){target=document.createElement('h2');while(blk.firstChild)target.append(blk.firstChild);blk.replaceWith(target)}
  else{
    target=document.createElement('li');
    if(kind==='check'||kind==='checked')target.setAttribute('data-checked',kind==='checked'?'true':'false');
    while(blk.firstChild)target.append(blk.firstChild);
    const prev=blk.previousElementSibling;
    const isCheck=kind==='check'||kind==='checked',lastLi=prev&&prev.lastElementChild;
    if(prev&&prev.nodeName===tag.toUpperCase()&&lastLi&&lastLi.hasAttribute('data-checked')===isCheck){prev.append(target);blk.remove()}
    else{const list=document.createElement(tag);list.append(target);blk.replaceWith(list)}
  }
  if(!(target.textContent||'').trim()&&!target.querySelector('br'))target.append(document.createElement('br'));
  decorate();
  const c=document.createRange();c.selectNodeContents(target);c.collapse(true);
  const cb=target.querySelector('.pn-cb');if(cb)c.setStartAfter(cb),c.collapse(true);
  const sel=getSelection();sel.removeAllRanges();sel.addRange(c);
}
/* a checklist line back to a plain line (Backspace at its start, Enter on an empty one) */
function uncheckLine(li){
  const list=li.parentNode,p=document.createElement('p');
  li.querySelector('.pn-cb')?.remove();
  while(li.firstChild)p.append(li.firstChild);
  if(!(p.textContent||'').trim()&&!p.querySelector('br'))p.append(document.createElement('br'));
  const after=[...list.children].slice([...list.children].indexOf(li)+1);
  li.remove();
  if(after.length){const rest=document.createElement(list.nodeName);after.forEach(n=>rest.append(n));list.after(rest)}
  list.after(p);
  if(!list.children.length)list.remove();
  const c=document.createRange();c.selectNodeContents(p);c.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(c);
  decorate();changed();
}
function toggleItem(li){
  li.setAttribute('data-checked',li.getAttribute('data-checked')==='true'?'false':'true');
  decorate();changed();
}
ed.addEventListener('mousedown',e=>{if(e.target.closest('.pn-cb'))e.preventDefault()});
ed.addEventListener('click',e=>{const cb=e.target.closest('.pn-cb');if(cb){e.preventDefault();toggleItem(cb.parentNode)}});
ed.addEventListener('keydown',e=>{
  const cb=e.target.closest&&e.target.closest('.pn-cb');
  if(cb&&(e.key===' '||e.key==='Enter')){e.preventDefault();e.stopPropagation();toggleItem(cb.parentNode);requestAnimationFrame(()=>cb.isConnected&&cb.focus())}
},true);
/* paste: only the allowed subset (or plain text); never raw HTML or styles from Word or websites */
ed.addEventListener('paste',e=>{
  const dt=e.clipboardData;if(!dt)return;
  e.preventDefault();
  const html=dt.getData('text/html'),text=dt.getData('text/plain');
  const clean=html?sanitize(html):'';
  if(bytes(current())+bytes(clean||esc(text))>MAX_BYTES){S.tooLong=true;metaRender();announce(T('mynotes.too_long'));return}
  if(clean&&!isBlank(clean))exec('insertHTML',clean);
  else if(text)exec('insertText',text);
  scrub(true);changed();
});
ed.addEventListener('drop',e=>{
  const dt=e.dataTransfer;if(!dt||![...dt.types].some(t=>t==='text/html'||t==='text/plain'))return;
  e.preventDefault();
  const pos=document.caretRangeFromPoint?document.caretRangeFromPoint(e.clientX,e.clientY):null;
  if(pos){const s=getSelection();s.removeAllRanges();s.addRange(pos)}
  const clean=sanitize(dt.getData('text/html')||'');
  if(clean&&!isBlank(clean))exec('insertHTML',clean);else exec('insertText',dt.getData('text/plain')||'');
  scrub(true);changed();
});
ed.addEventListener('focusout',e=>{if(!panel.contains(e.relatedTarget))flush(false)});

/* keyboard: Alt+N toggles, Esc closes (popover first), Tab stays inside the phone sheet */
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyN'){
    if(!S.sid||fab.hidden)return;
    e.preventDefault();
    if(S.open&&!panel.contains(document.activeElement)&&S.mode!=='sheet'){focusEditor(false);return}
    toggle();return;
  }
  if(!S.open)return;
  if(e.key==='Escape'&&panel.contains(document.activeElement)||e.key==='Escape'&&(!fmtPop.hidden||!menu.hidden)){
    if(document.querySelector('.pn-confirm'))return;
    e.preventDefault();e.stopPropagation();
    if(!fmtPop.hidden||!menu.hidden){const f=(!fmtPop.hidden?fmtPop:menu)._from;closePops();(f||ed).focus();return}
    close();return;
  }
  if(e.key==='Tab'&&S.mode==='sheet'&&panel.contains(document.activeElement)){
    const f=$$('button:not([hidden]),[contenteditable="true"],[tabindex="0"]',panel).filter(x=>x.offsetParent!==null&&!x.closest('[hidden]'));
    if(!f.length)return;
    if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus()}
    else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus()}
  }
},true);

/* save when the tab is hidden or the page goes away (keepalive), recheck when it comes back */
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(S.dirty)writeDraft();flush(true)}else recheck()});
addEventListener('pagehide',()=>{if(S.dirty){writeDraft();flush(true)}});
addEventListener('focus',()=>recheck());

/* ---------------------------------------------------------------- "Add to notes" from the content */
const SOURCES=[['#brief-host .brief-doc','mynotes.from_brief'],['#report-host .rp-doc','mynotes.from_report'],['.ch-msg--ai','mynotes.from_chat'],['.fc-face--back','mynotes.from_flash']];
let pick=null,pillT=0;
const coarse=()=>{try{return matchMedia('(pointer: coarse)').matches}catch(e){return false}};
function sourceOf(node){
  const el=node&&(node.nodeType===1?node:node.parentElement);if(!el)return null;
  for(const [sel,key] of SOURCES){const c=el.closest(sel);if(c)return {el:c,key}}
  return null;
}
function onSelection(){
  clearTimeout(pillT);
  pillT=setTimeout(()=>{
    const s=getSelection();
    if(!S.sid||!s||s.isCollapsed||!s.rangeCount){hidePill();return}
    const r=s.getRangeAt(0),text=s.toString().trim();
    if(text.length<2||panel.contains(r.commonAncestorContainer)){hidePill();return}
    const a=sourceOf(s.anchorNode),f=sourceOf(s.focusNode);
    if(!a||!f||a.el!==f.el){hidePill();return}
    pick={text:text.slice(0,20000),key:a.key};
    const rects=[...r.getClientRects()].filter(x=>x.width&&x.height),box=r.getBoundingClientRect(),lastBox=rects.length?rects[rects.length-1]:box;
    pill.hidden=false;
    const w=pill.offsetWidth,h=pill.offsetHeight;
    // above the selection; on touch screens below it, clear of the browser's own copy/paste bar
    let top=coarse()?lastBox.bottom+14:box.top-h-10;
    if(top<8)top=lastBox.bottom+10;
    if(top+h>innerHeight-8)top=Math.max(8,box.top-h-10);
    const cx=coarse()?(lastBox.left+lastBox.right)/2:(box.left+box.right)/2;
    pill.style.left=clamp(8,cx-w/2,innerWidth-w-8)+'px';
    pill.style.top=top+'px';
  },coarse()?350:120);
}
function hidePill(){pill.hidden=true;pick=null}
pill.addEventListener('mousedown',e=>e.preventDefault());
pill.addEventListener('click',()=>{if(pick){const p=pick;hidePill();addQuote(p.text,T(p.key));getSelection().removeAllRanges()}});
addEventListener('scroll',()=>{if(!pill.hidden)hidePill()},true);

async function addQuote(text,label){
  if(!S.sid)return;
  if(!S.open)open({focus:false});
  for(let i=0;i<40&&!S.loaded;i++)await new Promise(ok=>setTimeout(ok,100));
  if(!S.loaded)return;
  if(S.min){S.min=false;applyMode()}
  const paras=String(text).replace(/\r/g,'').split(/\n{2,}/).map(p=>p.trim()).filter(Boolean);
  const body=paras.map(p=>`<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('');
  const q=document.createElement('blockquote');
  q.innerHTML=`${body}<p><em>${esc(label)}</em></p>`;
  const after=document.createElement('p');after.innerHTML='<br>';
  // an empty last line is reused; the quote goes after everything written so far
  const last=ed.lastElementChild;
  if(last&&last.nodeName==='P'&&!(last.textContent||'').trim()&&ed.children.length>1)last.remove();
  if(ed.children.length===1&&!(ed.textContent||'').trim()){ed.innerHTML=''}
  ed.append(q,after);
  decorate();changed();
  focusEditor(false);caretToEnd(after);
  q.classList.add('is-new');setTimeout(()=>q.classList.remove('is-new'),1400);
  requestAnimationFrame(()=>{const qr=q.getBoundingClientRect(),sr=scroller.getBoundingClientRect();scroller.scrollTo({top:scroller.scrollTop+qr.top-sr.top-24,behavior:MO.reduced()?'auto':'smooth'})});
  announce(T('mynotes.added'));
}

/* reopen after a reload when it was open on this computer */
document.addEventListener('edusion:session',()=>{if(ui.open&&!S.open&&!isPhone())setTimeout(()=>{if(S.sid&&!S.open)open({focus:false})},300)},{once:true});
if(window.__edusionNoteId&&ui.open&&!isPhone())setTimeout(()=>open({focus:false}),300);
window.EdusionNotes={open,close,toggle,add:addQuote,state:()=>({sid:S.sid,open:S.open,mode:S.mode,dirty:S.dirty,saving:S.saving,base:S.base,conflict:!!S.conflict,loaded:S.loaded})};
})();
