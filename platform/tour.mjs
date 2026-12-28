import {account,api} from './client.mjs';
import {contextChapter,introChapters,tourPages} from './tour-model.mjs';
import {practice,hasLesson} from './tour-practice.mjs';
import {tourSteps} from './tour-steps.mjs';
import {uiText} from '../ui/locale-text.mjs';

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
export function mountTour(){
 if(!account?.user||account.user.mustChangePassword)return;
 const allowed=introChapters(account),path=location.pathname.slice(1),dashboard=path==='index.html';
 const section=()=>document.querySelector('#portalNav [aria-current="page"]')?.dataset.section||new URLSearchParams(location.search).get('section');
 const here=()=>contextChapter(path,location.hash,section(),allowed);
 const editor=()=>Boolean(visible('#editor>.editor-heading'));
 const interactive=HTMLScriptElement.supports?.('importmap')&&typeof structuredClone==='function';
 const canPractise=key=>interactive&&allowed.includes(key)&&hasLesson(key,account.permissions);
 const storageKey='sb.tour.'+JSON.stringify([account.user.id,account.company?.id,account.support?.id]);
 const css=node('link','');css.rel='stylesheet';css.href='/platform/tour.css';document.head.append(css);
 let active=null,manual=false,context={};
 function start(){
  if(active)return;
  manual=true;context={};
  if(dashboard)show(allowed,0,0,true);
  else if(here())show([here()],0,0,false);
 }
 for(const header of document.querySelectorAll('.dw-header,.portal-header,#editor>.editor-heading')){
  const help=button('?',start,'sb-help');
  help.title=dashboard?'Gesamte Tour starten':'Hilfe zu diesem Bereich';
  help.setAttribute('aria-label','Hilfe');
  const lang=header.querySelector('.sb-language');
  if(lang)lang.after(help);else header.append(help);
 }
 // Native modal editors cover the page header. The practice dialog sits
 // above them and leaves the current form, focus and unsaved input intact.
 if(canPractise(here())){
  for(const close of document.querySelectorAll('#offerDrawer .close-drawer,#plantDrawer .close-drawer,#partDrawer .close-drawer,#closeReport,#closeDocument,#closeCustomer')){
   const help=button('?',start,'sb-help sb-editor-help');
   help.setAttribute('aria-label','Hilfe');help.title='Hilfe zu diesem Bereich';
   close.before(help);
  }
 }
 // Only a single, short-lived handover lives in the tab. Progress across logins
 // belongs to the user and company on the server. Never trust a stored URL.
 function navigate(keys,index,step){
  const key=keys[index],url=new URL('/'+tourPages[key][1],location.origin);
  if(key===here()||canPractise(key)){show(keys,index,step,true);return;}
  try{
   sessionStorage.setItem(storageKey,JSON.stringify({keys,index,step,expires:Date.now()+90000}));
  }catch{
   // Private browsing can disable storage. Continue with the same guidance in place.
   show(keys,index,step,true,true);return;
  }
  if(path==='technik.html'&&url.pathname===location.pathname){
   window.addEventListener('hashchange',()=>requestAnimationFrame(resume),{once:true});
   location.hash=url.hash;
  }else location.assign(url);
 }
 function resume(){
  let state;
  try{
   state=JSON.parse(sessionStorage.getItem(storageKey));sessionStorage.removeItem(storageKey);
  }catch{return false;}
  if(!state||state.expires<Date.now()||!Array.isArray(state.keys)||!Number.isInteger(state.index)||
     !Number.isInteger(state.step)||state.keys.length>allowed.length+24)return false;
  const key=state.keys[state.index],keys=allowed.filter(k=>state.keys.includes(k));
  if(!keys.includes(key)||key!==here())return false;
  show(keys,keys.indexOf(key),state.step,true);return true;
 }
 function show(keys,index,step,full,inline=false){
  if(active||!keys.length)return;
  const key=keys[index],steps=tourSteps(key,account.permissions,editor()&&!full);
  if(!steps.length)return;
  if(canPractise(key)){
   function exit(){
    active=null;context={};
    if(full&&!dashboard)location.assign('/index.html');
   }
   const change=direction=>()=>{
    if(index+direction>=keys.length){exit();return;}
    active=null;navigate(keys,index+direction,direction<0?-1:0);
   };
   active=practice({key,permissions:account.permissions,context,position:index+1,count:keys.length,full,exit,back:change(-1),advance:change(1)});
   return;
  }
  const dialog=active=node('dialog','sb-guide');
  dialog.dataset.uiText='';dialog.setAttribute('aria-labelledby','sb-guide-title');
  dialog.setAttribute('aria-describedby','sb-guide-body');
  const ring=node('div','sb-guide-ring'),panel=node('section','sb-guide-panel');
  const title=node('h2',''),copy=node('p',''),chapter=node('strong',''),count=node('span',''),top=node('div','sb-guide-row');
  const progress=node('progress',''),actions=node('div','sb-guide-actions');
  title.id='sb-guide-title';copy.id='sb-guide-body';title.tabIndex=-1;
  const skip=button('Überspringen',()=>end(true),'sb-guide-skip');
  const skipChapter=button('Bereich überspringen',()=>finishChapter(),'sb-guide-jump');
  skipChapter.hidden=!full||index===keys.length-1||key==='dashboard';
  const prev=button('Zurück',()=>move(-1)),next=button('Weiter',()=>move(1),'sb-guide-next');
  const choice=node('select','sb-guide-choice');
  choice.setAttribute('aria-label','Übung auswählen');
  choice.append(new Option('Gesamte Tour',''));
  if(key==='dashboard')for(const id of keys.filter(canPractise))choice.append(new Option(tourPages[id][0],id));
  choice.onchange=()=>{next.textContent=choice.value?'Übung starten':'Weiter';};
  top.append(chapter,count);actions.append(skip,prev,next);
  panel.append(top,progress,title,copy,choice,actions,skipChapter);dialog.append(ring,panel);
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
  const update=()=>{
   const [selector,heading,body]=steps[step];
   const last=step===steps.length-1;
   choice.hidden=step!==0||choice.options.length<2;
   chapter.textContent=tourPages[key]?.[0]||'Firmenportal';
   count.textContent=full?uiText('Bereich')+' '+(index+1)+' / '+keys.length:(step+1)+' / '+steps.length;
   title.textContent=heading;copy.textContent=body;
   progress.max=keys.length;progress.value=index+(step+1)/steps.length;
   prev.hidden=index===0&&step===0;
   next.textContent=!last?'Weiter':index===keys.length-1?'Fertig':'Nächster Bereich';
   if(target)observer.unobserve(target);
   target=inline?null:visible(selector);
   if(target)observer.observe(target);
   if(target){
    const rect=target.getBoundingClientRect();
    if(rect.top<0||rect.bottom>innerHeight)target.scrollIntoView({block:'center',behavior:'instant'});
   }
   layout();title.focus({preventScroll:true});
  };
  function end(finish){
   if(!dialog.open)return;
   observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('pagehide',onHide);
   window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);
   dialog.close();dialog.remove();active=null;
   if(finish)context={};
   if(finish&&full&&!dashboard)location.assign('/index.html');
  }
  function finishChapter(){
   end(false);navigate(keys,index+1,0);
  }
  function move(direction){
   if(!choice.hidden&&direction>0&&choice.value){
    const id=choice.value;
    if(!keys.includes(id)||!canPractise(id))return;
    end(false);show([id],0,0,false);return;
   }
   if(step+direction>=0&&step+direction<steps.length){step+=direction;update();return;}
   if(index+direction>=keys.length){end(true);return;}
   const nextIndex=index+direction;
   if(nextIndex<0)return;
   end(false);navigate(keys,nextIndex,direction<0?-1:0);
  }
  dialog.oncancel=e=>{e.preventDefault();end(true);};
  dialog.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.target!==choice&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}
  });
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
  const onHide=()=>end(false);
  window.addEventListener('pagehide',onHide,{once:true});
  step=step<0?steps.length-1:Math.min(step,steps.length-1);
  dialog.showModal();update();
 }
 const ready=async()=>{
  if(manual||resume()||!dashboard||account.support||!allowed.length)return;
  try{
   const {chapters}=await api('/company/workspace/tour',{method:'POST',body:{},timeoutMs:7000});
   const keys=allowed.filter(k=>chapters.includes(k));
   if(!keys.length||manual||document.querySelector('dialog[open]'))return;
   if(keys[0]==='dashboard')show(keys,0,0,true);else navigate(keys,0,0);
  }catch{/* Help is always available, even if progress could not be loaded. */}
 };
 if(document.readyState==='complete')requestAnimationFrame(ready);
 else window.addEventListener('load',()=>requestAnimationFrame(ready),{once:true});
}
