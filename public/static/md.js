/* Edusion AI text formatter: the ONE way AI-written text becomes HTML (or plain text).
   Models answer in a little Markdown (**bold**, `code`, "- " lists) and sometimes cram a sub-list into one string
   ("Key files include: - `index.js`: … - `App.js`: …"). This turns that into safe HTML at render time, so notes
   saved before this existed display cleanly too. Everything is HTML-escaped FIRST; only the tags made here are emitted.

     EdusionMD.html(text, {inlineFirst})  block HTML: <p>, <ul>/<ol>, <pre>. inlineFirst: the first paragraph is left
                                          unwrapped (so it can follow a bold lead inside a list item).
     EdusionMD.inline(text)               the same, but only <span>s: safe inside <p>, <button>, <h3>.
     EdusionMD.plain(text)                marks stripped: labels, titles, tooltips, screen-reader announcements.

   Loaded before app.js (plain script, no imports); also importable by the unit tests (tests/md.test.ts). */
(function(root){
'use strict';
const ESC={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>ESC[c]);
/* a code span becomes \u0000<n>\u0000 while the rest is parsed, so nothing inside code is ever formatted or split */
const PH=/\u0000(\d+)\u0000/g;
/* letters, combining marks (Devanagari vowel signs) and digits: "word" characters for _x_ and *x* boundaries */
const W='\\p{L}\\p{M}\\p{N}';
const RE={
  bold:/\*\*(?=\S)([\s\S]*?\S)\*\*/g,
  boldU:new RegExp(`(^|[^${W}_])__(?=\\S)([\\s\\S]*?\\S)__(?![${W}_])`,'gu'),
  em:new RegExp(`(^|[^${W}*\\\\])\\*(?=[^\\s*])([\\s\\S]*?[^\\s*])\\*(?![${W}*])`,'gu'),
  emU:new RegExp(`(^|[^${W}_])_(?=[^\\s_])([\\s\\S]*?[^\\s_])_(?![${W}_])`,'gu')
};
const LIST_LINE=/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;
const HEAD_LINE=/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

/* pull `code` and ``code`` spans out of one line of text */
function takeCode(s,codes){
  return s.replace(/(``?)(?!`)(.*?[^`])\1(?!`)/g,(m,ticks,body)=>{
    codes.push(ticks.length===2?body.trim():body);
    return `\u0000${codes.length-1}\u0000`;
  });
}

/* "Lead: - one - two" (or "- one - two", or "• one • two") → {lead, items}; null when the text is not a crammed list.
   Conservative on purpose: plain hyphens, "2-3", "ad-to-URL", "not HTML—it" and spaced dashes without a colon stay. */
function splitCrammed(s){
  let m=/^([\s\S]*?:)\s+-\s+(?=\S)/.exec(s)||/^()-\s+(?=\S)/.exec(s);
  let sep=/\s+-\s+(?=\S)/;
  if(!m){
    m=/^([\s\S]*?:)?\s*•\s*(?=\S)/.exec(s);
    sep=/\s+•\s*/;
    if(!m||(!m[1]&&(s.match(/•/g)||[]).length<2))return null;
  }
  const lead=(m[1]||'').trim();
  const items=s.slice(m[0].length).split(sep).map(x=>x.trim()).filter(Boolean);
  if(!items.length)return null;
  /* "Note: - x" with a single short item is still a list; a lead with no items is not */
  return {lead,items};
}

/* text → blocks: {t:'p',s} | {t:'h',s} | {t:'list',ordered,items:[{s,kids}]} | {t:'pre',code} */
function parse(raw,codes,depth=0){
  const text=String(raw??'').replace(/\r\n?/g,'\n').replace(/\u0000/g,'');
  const out=[];
  /* fenced code first; an unclosed fence just loses its marks */
  const parts=text.split(/```[^\n`]*\n?([\s\S]*?)```/);
  parts.forEach((chunk,i)=>{
    if(i%2){out.push({t:'pre',code:chunk.replace(/\n$/,'')});return}
    parseFlow(chunk.replace(/```[^\n`]*/g,''),codes,out,depth);
  });
  /* a whole string that is ONE list item ("- **Upload**: PDFs…", "1. Choose…") is just text: it already sits in a
     bullet of its own, so a nested one-item list would only add a second bullet. A number stays visible. */
  if(out.length===1&&out[0].t==='list'&&out[0].items.length===1&&!out[0].items[0].kids.length){
    const it=out[0].items[0],ordered=out[0].ordered;
    out.length=0;
    if(ordered)out.push({t:'p',s:it.marker+' '+it.s});
    else parseFlow(it.s,codes,out,depth+1);
  }
  return out;
}
function parseFlow(text,codes,out,depth){
  let para=[],list=null;
  const flushPara=()=>{
    if(!para.length)return;
    const s=para.join('\n').trim();para=[];
    if(!s)return;
    const cr=depth<2&&!s.includes('\n')?splitCrammed(s):null;
    if(cr){
      if(cr.lead)out.push({t:'p',s:cr.lead});
      out.push({t:'list',ordered:false,items:cr.items.map(x=>({s:x,kids:[]}))});
    }else out.push({t:'p',s});
  };
  const flushList=()=>{if(list){out.push(list);list=null}};
  text.split('\n').forEach(line0=>{
    const line=takeCode(line0,codes);
    if(!line.trim()){flushPara();flushList();return}
    const h=HEAD_LINE.exec(line);
    if(h){flushPara();flushList();out.push({t:'h',s:h[1]});return}
    const li=LIST_LINE.exec(line);
    /* "*text*" at a line start is emphasis, not a bullet: the marker needs a space after it (the regex demands \s+) */
    if(li){
      flushPara();
      const indent=li[1].replace(/\t/g,'  ').length,ordered=/\d/.test(li[2]);
      if(!list){list={t:'list',ordered,start:ordered?parseInt(li[2],10):1,items:[],base:indent}}
      const item={s:li[3],kids:[],marker:li[2]};
      const prev=list.items[list.items.length-1];
      if(prev&&indent>=list.base+2)prev.kids.push(item);else list.items.push(item);
      return;
    }
    if(list&&/^\s+\S/.test(line)){ // indented continuation of the last item
      const prev=list.items[list.items.length-1],tgt=prev.kids.length?prev.kids[prev.kids.length-1]:prev;
      tgt.s+=' '+line.trim();
      return;
    }
    flushList();
    para.push(line);
  });
  flushPara();flushList();
}

/* Em and en dashes read as machine-written, so saved AI text is rewritten at render time: a spaced " — " / " – "
   and a word—word em dash become ", " (": " for the first one in a short title-like line, so
   "CRISPR delivery vectors — why editing works" reads "CRISPR delivery vectors: why editing works").
   Hyphens ("ad-to-URL", "2-3") and unspaced en-dash ranges ("pp. 12–14") stay. Code spans are placeholders by now. */
const DASH=/[ \t ]*—[ \t ]*|[ \t ]+–[ \t ]+/g;
function undash(s,title){
  let first=!!title;
  return String(s).replace(DASH,(m,off,str)=>{
    const prev=str[off-1],next=str[off+m.length];
    if(off===0||prev==='\n'||prev==='('||prev==='[')return ''; // a dash that opens a line or a bracket
    if(next===undefined||next==='\n'||/[,.;:!?)\]]/.test(next))return ''; // a trailing dash
    if(first){first=false;return ': '}
    return ', ';
  });
}
/* short, one line, no sentence punctuation and no colon yet: a title, heading or label */
const titleLike=t=>{const s=String(t??'').trim();return s.length<=120&&!s.includes(':')&&!s.includes('\n')&&!/[.!?。।]$/.test(s)&&!/[.!?।]\s/.test(s)};

/* one run of text → inline HTML (escaped, then bold/italic, then code restored) */
function fmt(s,codes){
  let h=esc(undash(s,codes.title));
  h=h.replace(RE.bold,'<strong>$1</strong>').replace(RE.boldU,'$1<strong>$2</strong>');
  h=h.replace(RE.em,'$1<em>$2</em>').replace(RE.emU,'$1<em>$2</em>');
  h=h.replace(/\*\*+/g,''); // unmatched ** never shows
  h=h.replace(/\n/g,'<br>');
  return h.replace(PH,(m,n)=>`<code class="md-code">${esc(codes[n]??'')}</code>`);
}
function fmtPlain(s,codes){
  let t=undash(s,codes.title);
  t=t.replace(RE.bold,'$1').replace(RE.boldU,'$1$2').replace(RE.em,'$1$2').replace(RE.emU,'$1$2').replace(/\*\*+/g,'');
  return t.replace(PH,(m,n)=>codes[n]??'');
}

/* an item's text can itself be a crammed list ("Components: - a - b") */
function itemBlocks(item,codes,depth){
  const inner=[];
  parseFlow(item.s,codes,inner,depth+1);
  if(item.kids.length)inner.push({t:'list',ordered:false,items:item.kids});
  return inner;
}

function render(blocks,codes,mode,depth,inlineFirst){
  const span=mode==='inline';
  return blocks.map((b,i)=>{
    if(b.t==='p'){
      const h=fmt(b.s,codes);
      if(i===0&&inlineFirst)return h;
      return span?`<span class="md-p">${h}</span>`:`<p class="md-p">${h}</p>`;
    }
    if(b.t==='h')return span?`<span class="md-p md-h"><strong>${fmt(b.s,codes)}</strong></span>`:`<p class="md-p md-h"><strong>${fmt(b.s,codes)}</strong></p>`;
    if(b.t==='pre')return span?`<span class="md-pre"><code>${esc(b.code)}</code></span>`:`<pre class="md-pre"><code>${esc(b.code)}</code></pre>`;
    const lis=b.items.map(it=>{
      const inner=render(itemBlocks(it,codes,depth),codes,mode,depth+1,true);
      return span?`<span class="md-li" role="listitem">${inner}</span>`:`<li><div class="md-lb">${inner}</div></li>`;
    }).join('');
    const cls=`md-ul${b.ordered?' md-ol':''}`;
    if(span)return `<span class="${cls}" role="list">${lis}</span>`;
    /* an ordered list keeps its first number ("3. …" starts at 3), for the browser's numbers and the CSS counter alike */
    const st=b.ordered&&b.start>1?` start="${b.start}" style="counter-reset:md-ol ${b.start-1}"`:'';
    return `<${b.ordered?'ol':'ul'} class="${cls}"${st}>${lis}</${b.ordered?'ol':'ul'}>`;
  }).join('');
}
function renderPlain(blocks,codes,depth){
  return blocks.map(b=>{
    if(b.t==='pre')return b.code;
    if(b.t!=='list')return fmtPlain(b.s,codes).replace(/\s*\n\s*/g,' ');
    return b.items.map(it=>renderPlain(itemBlocks(it,codes,depth),codes,depth+1)).join('; ');
  }).join(' ').replace(/\s+/g,' ').trim();
}

/* codes also carries the call's title flag to fmt()/fmtPlain() */
const box=text=>{const codes=[];codes.title=titleLike(text);return codes};
function html(text,opts){const codes=box(text);return render(parse(text,codes),codes,'block',0,!!(opts&&opts.inlineFirst))}
function inline(text){const codes=box(text);return render(parse(text,codes),codes,'inline',0,true)}
function plain(text){const codes=box(text);return renderPlain(parse(text,codes),codes,0)}

const api={html,inline,plain,esc,undash:t=>undash(String(t??''),titleLike(t))};
root.EdusionMD=api;
})(typeof window!=='undefined'?window:globalThis);
