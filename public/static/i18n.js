/* Edusion: browser side of i18n.
   Reads the page's JSON data block (#edusion-i18n: {lang, locale, speech, strings}) and exposes
   window.EdusionI18n.t(key, vars) with {placeholders} and _one/_other plural keys (Intl.PluralRules),
   the same rules as src/i18n/index.ts. Loaded in <head> before a11y.js. */
(function(){
'use strict'
var data={};
try{var el=document.getElementById('edusion-i18n');if(el)data=JSON.parse(el.textContent||'{}')}catch(e){data={}}
var lang=data.lang||document.documentElement.lang||'en';
var locale=data.locale||lang;
var S=data.strings||{};
var pr,nf;
try{pr=new Intl.PluralRules(locale)}catch(e){pr={select:function(n){return n===1?'one':'other'}}}
try{nf=new Intl.NumberFormat(locale)}catch(e){nf={format:function(n){return String(n)}}}
function num(n){return nf.format(n)}
function look(key,count){
  if(typeof count==='number'){
    var f=pr.select(count);
    if(S[key+'_'+f]!==undefined)return S[key+'_'+f];
    if(S[key+'_other']!==undefined)return S[key+'_other'];
  }
  if(S[key]!==undefined)return S[key];
  return S[key+'_other'];
}
function t(key,vars){
  var s=look(key,vars&&vars.count);
  if(s===undefined)return key;
  if(!vars)return s;
  return s.replace(/\{(\w+)\}/g,function(w,name){
    var v=vars[name];
    if(v===undefined||v===null)return w;
    return typeof v==='number'?num(v):String(v);
  });
}
/* true when a key exists (server error keys, stored source errors) */
function has(key){return typeof key==='string'&&S[key]!==undefined}
/* "3 minutes ago" etc. */
function ago(date){
  var d=new Date(date),s=(d.getTime()-Date.now())/1000;
  if(!isFinite(s))return '';
  var u=[['year',31536000],['month',2592000],['week',604800],['day',86400],['hour',3600],['minute',60],['second',1]];
  for(var i=0;i<u.length;i++){if(Math.abs(s)>=u[i][1]||u[i][0]==='second'){
    try{return new Intl.RelativeTimeFormat(locale,{numeric:'auto'}).format(Math.round(s/u[i][1]),u[i][0])}catch(e){return d.toLocaleString()}
  }}
  return '';
}
window.EdusionI18n={lang:lang,locale:locale,speech:data.speech||'en-US',names:data.names||{},t:t,has:has,num:num,ago:ago};

/* language disclosure (<details class="lang-switch">): Esc closes and returns focus, a click outside closes */
document.addEventListener('keydown',function(e){
  if(e.key!=='Escape')return;
  var open=document.querySelector('details.lang-switch[open]');
  if(!open)return;
  open.removeAttribute('open');
  var s=open.querySelector('summary');if(s)s.focus();
});
document.addEventListener('click',function(e){
  var all=document.querySelectorAll('details.lang-switch[open]');
  for(var i=0;i<all.length;i++)if(!all[i].contains(e.target))all[i].removeAttribute('open');
});
})();
