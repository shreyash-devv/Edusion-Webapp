/* Edusion workspace: which layout the panels use, set before first paint (loaded right after <div id="ws">).
   phone  (< 768px): one column; a Sources | Learn | Tools switch under the top bar (Tools = the Study tools
          panel as a page; Learn has a switcher pill that opens the same tiles in a sheet)
   tablet (768–1023px, or a zoomed desktop that is effectively that narrow): both side panels are icon rails
          that open over the page
   desk   (>= 1024px): Sources | main | Study tools side by side; each side panel folds to a rail and the
          choice is remembered in this browser. When the main column would get too narrow, a panel folds
          on its own (not remembered), so the page never gets cramped.
   app.js calls EdusionLayout.apply() on resize and when the notes sidebar opens or closes,
   and EdusionLayout.fit(which) after the person opens a panel. */
(function(){
'use strict';
var ws=document.getElementById('ws');
if(!ws)return;
var MIN_MAIN=460,keep=null;
function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
function layout(){
  var w=window.innerWidth,html=document.documentElement;
  if(w<768)return 'phone';
  if(w<1024||html.classList.contains('a11y-w900'))return 'tablet';
  return 'desk';
}
function pref(which){return get('edusion.pane.'+which)==='0'?'rail':'open'}
/* the same widths as ios.css (.ws-pane--src / --tools, plus the 12px gutter; a rail is 76px) */
function clamp(min,v,max){return Math.min(max,Math.max(min,v))}
function mainWidth(){
  var w=window.innerWidth,body=document.getElementById('ws-body');
  var side=body?(body.classList.contains('sidebar-collapsed')?60:264):(get('edusion.sidebarCollapsed')==='true'?60:264);
  var src=ws.getAttribute('data-src')==='open'?clamp(272,w*0.22,330)+12:76;
  var tools=ws.getAttribute('data-tools')==='open'?clamp(260,w*0.2,300)+12:76;
  return w-side-src-tools;
}
/* fold panels until the main column has room; the one just opened (which) stays open */
function fit(which){
  if(which)keep=which;
  if(ws.getAttribute('data-layout')!=='desk')return;
  /* study tools fold first; sources (where work starts) only when the page is really tight */
  var order=keep==='tools'?['src']:keep==='src'?['tools']:['tools','src'];
  for(var i=0;i<order.length;i++){
    if(mainWidth()>=(order[i]==='src'&&keep!=='tools'?MIN_MAIN-80:MIN_MAIN))break;
    ws.setAttribute('data-'+order[i],'rail');
  }
}
function apply(){
  var next=layout(),prev=ws.getAttribute('data-layout'),before=[ws.getAttribute('data-src'),ws.getAttribute('data-tools')].join();
  ws.setAttribute('data-layout',next);
  /* phones show Sources and Tools as full views of their own (Sources | Learn | Tools), never as rails */
  if(next!=='desk'&&prev===next)return false; // tablet overlays stay as they are while resizing
  ws.setAttribute('data-src',next==='desk'?pref('src'):next==='phone'?'open':'rail');
  ws.setAttribute('data-tools',next==='desk'?pref('tools'):next==='phone'?'open':'rail');
  fit();
  return prev!==next||before!==[ws.getAttribute('data-src'),ws.getAttribute('data-tools')].join();
}
apply();
/* the notes sidebar's remembered folded state, before first paint (app.js moves it onto #ws-body at boot and
   then drops both classes); .sb-still keeps that first paint from animating */
var root=document.documentElement;
root.classList.add('sb-still');
if(get('edusion.sidebarCollapsed')==='true'&&window.innerWidth>900)root.classList.add('sb-rail');
window.EdusionLayout={apply:apply,fit:fit,layout:layout};
})();
