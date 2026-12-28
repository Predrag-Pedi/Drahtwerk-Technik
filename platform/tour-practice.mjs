import {practiceData,sampleOrder} from './tour-data.mjs';
import {lessonSteps,practiceTemplateKey} from './tour-lessons.mjs';
import {practiceTemplate,readyControl} from './tour-frame.mjs';
import {tourPages} from './tour-model.mjs';
import {uiText} from '../ui/locale-text.mjs';

export const hasLesson=(key,p)=>lessonSteps(key,p).length>0;
const controls='button,a,input,select,textarea,summary,[tabindex]';
const nextFrame=()=>new Promise(done=>requestAnimationFrame(done));

export function practice({key,permissions,context,position,count,full,exit,back,advance}){
 const steps=lessonSteps(key,permissions);
 const dialog=document.createElement('dialog');
 dialog.className='sb-lesson';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','lesson-heading');
 dialog.innerHTML=`
  <div class="lesson-top">
   <div><span class="lesson-badge">Übung</span><strong class="lesson-tool"></strong></div>
   <button type="button" class="lesson-exit">Tour beenden</button>
  </div>
  <div class="lesson-stage" aria-busy="true"></div>
  <section class="lesson-guide">
   <div class="lesson-content">
    <div class="lesson-info"><span class="lesson-area"></span><span class="lesson-count"></span></div>
    <progress></progress>
    <div aria-live="polite"><h2 id="lesson-heading" tabindex="-1"></h2><p class="lesson-text"></p></div>
    <p class="lesson-warning" role="alert" hidden></p>
    <button type="button" class="lesson-example" hidden>Beispiel einsetzen</button>
   </div>
   <ol class="lesson-outline" aria-hidden="true"></ol>
   <p class="lesson-safe">Nur Beispieldaten. Keine Buchung im Betrieb und keine Vergabe echter Nummern.</p>
   <div class="lesson-actions">
    <button type="button" class="lesson-back">Zurück</button>
    <button type="button" class="lesson-next">Weiter</button>
   </div>
   <button type="button" class="lesson-skip">Bereich überspringen</button>
  </section>`;
 const $=selector=>dialog.querySelector(selector);
 const stage=$('.lesson-stage'),title=$('h2'),text=$('.lesson-text'),warning=$('.lesson-warning'),
  next=$('.lesson-next'),example=$('.lesson-example'),prev=$('.lesson-back'),skip=$('.lesson-skip');
 $('.lesson-tool').textContent=tourPages[key][0];
 $('.lesson-area').textContent=full?uiText('Bereich')+' '+position+' / '+count:uiText('Schritt für Schritt');
 if(!full)$('.lesson-exit').textContent='Übung beenden';
 $('progress').max=steps.length;
 let index=0,frame,html,loading=true,failed=false,ended=false,controller;
 const answers=[];
 function close(done){
  if(ended)return;
  ended=true;controller?.abort();frame?.remove();dialog.close();dialog.remove();
  window.removeEventListener('pagehide',leave);
  done?.();
 }
 const leave=()=>close();
 window.addEventListener('pagehide',leave,{once:true});
 dialog.oncancel=e=>{e.preventDefault();close(exit);};
 $('.lesson-exit').onclick=()=>close(exit);
 skip.hidden=!full||position===count;
 skip.onclick=()=>close(advance);
 prev.onclick=()=>{
  if(loading)return;
  if(!index)close(back);
  else{index--;load();}
 };
 next.onclick=()=>{
  if(loading)return;
  if(failed){load();return;}
  const s=steps[index];
  if(s.kind==='click'){target(s.target).click();return;}
  if(s.kind==='edit'&&!record(s))return;
  proceed();
 };
 example.onclick=()=>{
  if(loading)return;
  const s=steps[index];
  populate(s.values);highlight();warning.hidden=true;next.focus();
 };
 function target(selector){return frame.contentDocument.querySelector(selector);}
 function populate(values){
  for(const [selector,value] of Object.entries(values)){
   const el=target(selector);
   el.value=value;
   for(const type of ['input','change'])el.dispatchEvent(new frame.contentWindow.Event(type,{bubbles:true}));
  }
 }
 function record(s){
  const values={};
  for(const [selector,sample] of Object.entries(s.values)){
   const el=target(selector),value=el.value.trim();
   if(!value||!el.validity.valid||s.match&&value!==sample||
     el.type==='number'&&Number(value)<=0||selector==='#orderState'&&value!=='progress'){
    el.focus();warning.textContent='Prüfe die markierten Felder oder setze das Beispiel ein.';warning.hidden=false;
    return false;
   }
   values[selector]=value;
  }
  answers[index]=values;
  return true;
 }
 function highlight(scroll=true){
  const doc=frame.contentDocument,s=steps[index];
  for(const el of doc.querySelectorAll('[data-practice-target]'))el.removeAttribute('data-practice-target');
  const fields=Object.keys(s.values||{});
  const active=fields.length?fields.map(target):[target(s.target)];
  if(!active[0])return;
  for(const el of active)if(el)el.dataset.practiceTarget='';
  for(const el of doc.querySelectorAll(controls)){
   if(active.includes(el)&&s.kind!=='view')el.removeAttribute('tabindex');
   else el.tabIndex=-1;
  }
  if(scroll){
   // In a narrow drawer the inputs stack. Anchor the group at the first
   // label so its name cannot disappear under the drawer heading.
   const stacked=active.length>1&&frame.contentWindow.innerWidth<=700;
   const anchor=stacked?active[0]:active[Math.floor(active.length/2)];
   anchor?.scrollIntoView({block:stacked||s.kind==='view'?'start':'center',inline:'nearest',behavior:'instant'});
  }
 }
 function allowed(el){
  const s=steps[index];
  if(loading||failed||!s||s.kind==='view')return false;
  return Object.keys(s.values||{[s.target]:true}).some(selector=>target(selector)?.contains(el));
 }
 function events(doc){
  const block=e=>{e.preventDefault();e.stopImmediatePropagation();};
  doc.addEventListener('click',e=>{
   const el=e.target.closest(controls);
   if(!el&&e.target.closest('label')?.control&&allowed(e.target.closest('label').control))return;
   if(!allowed(el||e.target)){block(e);return;}
   const s=steps[index];
   if(s.kind!=='click')return;
   // Order creation normally navigates to a real order. Hand the copy directly
   // to the next exercise, keeping even the example number in memory.
   if(s.convert){
    block(e);
    context.order=sampleOrder(frame.practice.records.offers[0]);
    target('#orderHint').textContent='AU-DEMO-01 · '+context.order.project+' · '+context.order.customer;
    target('#createOrder').disabled=true;
   }
   loading=true;
   queueMicrotask(()=>proceed());
  },true);
  doc.addEventListener('focusin',e=>{
   if(!allowed(e.target)&&e.target.matches('input,select,textarea'))e.target.blur();
  },true);
  doc.addEventListener('keydown',e=>{
   if(e.key==='Escape'){block(e);close(exit);}
   else if(e.key!=='Tab'&&!allowed(e.target))block(e);
   else if(e.key==='Enter'&&e.target.matches('input')){block(e);next.focus();}
  },true);
  doc.addEventListener('cancel',e=>{block(e);close(exit);},true);
  // Field editors can redraw themselves when a numeric input changes.
  doc.addEventListener('change',()=>queueMicrotask(()=>{if(!loading&&!failed&&!ended)highlight(false);}),true);
 }
 function proceed(){
  if(ended)return;
  if(++index===steps.length){
   if(key==='orders')context.order=structuredClone(frame.practice.order);
   close(advance);return;
  }
  present().catch(fail);
 }
 function fail(){
  if(ended)return;
  failed=true;loading=false;stage.setAttribute('aria-busy','false');
  frame?.remove();title.textContent='Übung nicht verfügbar';
  text.textContent='Versuche es erneut oder überspringe diesen Bereich.';
  next.disabled=false;next.textContent='Erneut versuchen';example.hidden=true;prev.hidden=true;
 }
 async function present(){
  const s=steps[index];
  loading=true;next.disabled=true;prev.disabled=true;example.disabled=true;warning.hidden=true;
  await nextFrame();
  if(ended)return;
  await readyControl(frame.contentDocument,s.target,controller.signal);
  if(ended)return;
  highlight();
  stage.setAttribute('aria-busy','false');
  $('.lesson-count').textContent=uiText('Schritt')+' '+(index+1)+' / '+steps.length;
  $('progress').value=index+1;
  const outline=$('.lesson-outline');
  outline.replaceChildren();
  for(let i=Math.max(0,index-1);i<Math.min(steps.length,index+3);i++){
   const row=document.createElement('li');
   row.dataset.number=i<index?'✓':String(i+1);
   row.classList.toggle('current',index===i);
   row.textContent=steps[i].title;
   outline.append(row);
  }
  $('.lesson-guide').scrollTop=0;
  title.textContent=s.title;text.textContent=s.text;
  prev.hidden=!index&&(!full||position===1);
  example.hidden=s.kind!=='edit';
  next.textContent=s.kind==='click'?'Vormachen':index<steps.length-1?'Weiter':position<count?'Nächster Bereich':'Fertig';
  loading=false;next.disabled=false;prev.disabled=false;example.disabled=false;
  title.focus({preventScroll:true});
 }
 async function load(){
  loading=true;failed=false;prev.disabled=true;next.disabled=true;example.hidden=true;warning.hidden=true;
  stage.setAttribute('aria-busy','true');title.textContent='Übung wird geladen …';text.textContent='';
  controller?.abort();controller=new AbortController();
  const {signal}=controller;
  try{
   html??=await practiceTemplate(key,permissions,signal);
   if(ended)return;
   frame=document.createElement('iframe');
   frame.title=tourPages[key][0]+' · '+uiText('Übung');
   const scope=key==='workshopTemplates'?{[practiceTemplateKey(permissions)]:'write'}:permissions;
   frame.practice={...practiceData(scope,context),tool:key};
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Zeitüberschreitung')),15000);
    const done=()=>{clearTimeout(timer);resolve();};
    frame.onload=done;signal.addEventListener('abort',done,{once:true});
    frame.srcdoc=html;stage.replaceChildren(frame);
   });
   if(ended)return;
   const doc=frame.contentDocument;
   // Rebuild only the isolated exercise when stepping back. Preserve the
   // user's previous input without ever replaying a click in the real tool.
   for(let i=0;i<index;i++){
    const s=steps[i],el=await readyControl(doc,s.target,signal);
    if(s.kind==='click'&&!s.convert)el.click();
    if(s.kind==='edit')populate(answers[i]||s.values);
    await nextFrame();
   }
   if(ended)return;
   events(doc);
   if(steps[index].kind==='edit'&&answers[index]){
    await readyControl(doc,steps[index].target,signal);
    populate(answers[index]);
   }
   await present();
  }catch{fail();}
 }
 document.body.append(dialog);dialog.showModal();load();
 return dialog;
}
