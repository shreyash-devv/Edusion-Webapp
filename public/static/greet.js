/* Edusion: the greeting on an empty session page.
   Loaded right after the heading (no defer), so it runs before first paint, on the visitor's own clock
   (the server runs in UTC). The server's neutral line ("Welcome back, Emad") stays if this never runs. */
(function(){
'use strict';
var h=document.getElementById('ws-greet-h'),I=window.EdusionI18n;
if(!h)return;
function done(){h.classList.add('is-greeted')}
var hour=new Date().getHours();
/* 0–4 late night · 4–6 early · 6–12 morning · 12–17 afternoon · 17–21 evening · 21–24 night */
var band=hour<4?'late':hour<6?'early':hour<12?'morning':hour<17?'afternoon':hour<21?'evening':'night';
/* the emoji above the greeting follows the same clock: a wave by day, a sunrise early, a moon at night */
var emo=document.getElementById('ws-greet-emo'),pic=band==='late'||band==='night'?'moon':band==='early'?'sunrise':'';
if(emo&&pic)emo.setAttribute('src','/static/emoji/'+pic+'.webp');
if(!I||!I.has){done();return}
var name=h.getAttribute('data-name')||'';
var key;
if(name){
  var keys=[];
  for(var i=1;i<=4;i++)if(I.has('app.greet_'+band+'_'+i))keys.push('app.greet_'+band+'_'+i);
  key=keys[Math.floor(Math.random()*keys.length)];
}else key='app.greet_'+band+'_anon';
if(!key||!I.has(key)){done();return}
/* the name gets the serif accent: split the line around it */
var MARK='\u0001',parts=I.t(key,{name:MARK}).split(MARK);
h.textContent='';
parts.forEach(function(part,i){
  if(i>0){var n=document.createElement('span');n.className='serif-accent ws-greet__name';n.textContent=name;h.appendChild(n)}
  if(part)h.appendChild(document.createTextNode(part));
});
h.setAttribute('data-band',band);
done();
})();
