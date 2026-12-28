import {helpContext,tourPages} from './tour-model.mjs';
import {practice,hasLesson} from './tour-practice.mjs';
import {tourSteps} from './tour-steps.mjs';

function node(tag,cls,text){
 const n=document.createElement(tag);
 n.className=cls;
 if(text)n.textContent=text;
 return n;
}
function button(text,action,cls=''){
 const b=node('button',cls,text);
 b.type='button';b.onclick=action;return b;
}
function visible(selector){
 return Array.from(document.querySelectorAll(selector)).find(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
}
export function mountTour(account){
 const path=location.pathname.slice(1),portal=path==='portal.html';
 const current=()=>helpContext(account,path,location.hash,
  portal?document.querySelector('#workshopEditor .ws-tabs [aria-current="page"]')?.dataset.index:null);
 const interactive=HTMLScriptElement.supports?.('importmap')&&typeof structuredClone==='function';
 const canPractise=ctx=>interactive&&ctx&&hasLesson(ctx.key,ctx.permissions);
 const css=node('link','');css.rel='stylesheet';css.href='/platform/tour.css';document.head.append(css);

 // The help button is the only entry point. Never restore an exercise on load.
 function start(){
  const ctx=current();
  if(!ctx||document.querySelector('.sb-lesson[open],.sb-guide[open]'))return;
  if(canPractise(ctx)){practice(ctx);return;}
  const steps=tourSteps(ctx.key,ctx.permissions,Boolean(visible('#editor>.editor-heading')));
  if(steps.length)guide(ctx.key,steps);
 }
 function helpButton(){
  const help=button('?',start,'sb-help');
  help.title='Hilfe zu diesem Bereich';help.setAttribute('aria-label','Hilfe');
  return help;
 }
 function updateHeaders(){
  const enabled=Boolean(current());
  for(const header of document.querySelectorAll('.dw-header,.portal-header,#editor>.editor-heading')){
   const existing=header.querySelector('.sb-help');
   if(!enabled){existing?.remove();continue;}
   if(existing)continue;
   const lang=header.querySelector('.sb-language'),help=helpButton();
   if(lang)lang.after(help);else header.append(help);
  }
 }
 updateHeaders();
 if(portal){
  // Portal navigation replaces the editor without a page load.
  const main=document.getElementById('main');
  if(main)new MutationObserver(updateHeaders).observe(main,{childList:true,subtree:true});
  return;
 }
 if(path==='technik.html')window.addEventListener('hashchange',updateHeaders);
 // A modal editor covers the page header. Its own help button leaves the
 // current form, focus and unsaved input intact while practising.
 if(canPractise(current())){
  for(const close of document.querySelectorAll('#offerDrawer .close-drawer,#plantDrawer .close-drawer,#partDrawer .close-drawer,#closeReport,#closeDocument,#closeCustomer')){
   const help=helpButton();help.classList.add('sb-editor-help');close.before(help);
  }
 }
}

function guide(key,steps){
 let step=0;
 const dialog=node('dialog','sb-guide');
 dialog.dataset.uiText='';dialog.setAttribute('aria-labelledby','sb-guide-title');
 dialog.setAttribute('aria-describedby','sb-guide-body');
 const ring=node('div','sb-guide-ring'),panel=node('section','sb-guide-panel');
 const title=node('h2',''),copy=node('p',''),count=node('span',''),top=node('div','sb-guide-row');
 const progress=node('progress',''),actions=node('div','sb-guide-actions');
 title.id='sb-guide-title';copy.id='sb-guide-body';title.tabIndex=-1;
 const close=button('Schliessen',end,'sb-guide-close');
 const prev=button('Zurück',()=>move(-1)),next=button('Weiter',()=>move(1),'sb-guide-next');
 progress.max=steps.length;
 top.append(node('strong','',tourPages[key][0]),count);actions.append(close,prev,next);
 panel.append(top,progress,title,copy,actions);dialog.append(ring,panel);
 document.body.append(dialog);
 let frame=0,target;
 const layout=()=>{
  if(!dialog.open)return;
  const w=innerWidth,h=innerHeight,gap=16;
  const a=panel.getBoundingClientRect();
  const rect=target?.isConnected&&target.getBoundingClientRect();
  const focus=rect&&rect.width&&rect.height&&rect.bottom>0&&rect.right>0&&rect.top<h&&rect.left<w;
  ring.hidden=!focus;
  dialog.classList.toggle('sb-guide-centred',!focus);
  let x=(w-a.width)/2,y=(h-a.height)/2;
  if(focus){
   Object.assign(ring.style,{left:rect.left-4+'px',top:rect.top-4+'px',width:rect.width+8+'px',height:rect.height+8+'px'});
   x=rect.left+(rect.width-a.width)/2;
   if(rect.bottom+gap+a.height<=h-8)y=rect.bottom+gap;
   else if(rect.top-gap-a.height>=8)y=rect.top-gap-a.height;
   else if(rect.right+gap+a.width<=w-8)x=rect.right+gap;
   else if(rect.left-gap-a.width>=8)x=rect.left-gap-a.width;
   else y=rect.top<h/2?h-a.height-gap:gap;
  }
  panel.style.left=Math.max(8,Math.min(x,w-a.width-8))+'px';
  panel.style.top=Math.max(8,Math.min(y,h-a.height-8))+'px';
 };
 const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(layout);};
 const observer=new ResizeObserver(schedule);observer.observe(panel);
 function update(){
  const [selector,heading,body]=steps[step];
  count.textContent=(step+1)+' / '+steps.length;
  title.textContent=heading;copy.textContent=body;
  progress.value=step+1;
  prev.hidden=step===0;
  next.textContent=step===steps.length-1?'Fertig':'Weiter';
  if(target)observer.unobserve(target);
  target=visible(selector);
  if(target){
   observer.observe(target);
   const rect=target.getBoundingClientRect();
   if(rect.top<0||rect.bottom>innerHeight)target.scrollIntoView({block:'center',behavior:'instant'});
  }
  layout();title.focus({preventScroll:true});
 }
 function end(){
  if(!dialog.open)return;
  observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('pagehide',end);
  window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);
  dialog.close();dialog.remove();
 }
 function move(direction){
  if(step+direction<0)return;
  if(step+direction>=steps.length){end();return;}
  step+=direction;update();
 }
 dialog.oncancel=e=>{e.preventDefault();end();};
 dialog.addEventListener('keydown',e=>{
  e.stopPropagation();
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}
 });
 window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
 window.addEventListener('pagehide',end,{once:true});
 dialog.showModal();update();
}
