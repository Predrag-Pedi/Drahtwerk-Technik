import {api,can,serverMode,localScope} from './client.mjs';
import {swissDay} from './model.mjs';
import {icon} from './tool-icons.mjs';
import {calendarDays,addDays,shiftMonth,fieldKinds,validDay,firstOccurrence,visibleRuns} from './planning-model.mjs';
import {calendarOf,publicEvents,weekLoad} from './planning-hours.mjs';
import {openHours,openHolidays} from './planning-settings.mjs';
import {capacityView,periodLabel,weekView,monthView,legend,noTeam,esc,orderName} from './planning-view.mjs';
import {enableDrag} from './planning-drag.mjs';
import {openBooking,openTeam,adjustBooking} from './planning-editor.mjs';

const $ = id=>document.getElementById(id);
const base='/company/planning', writable=serverMode && can('planning',true);
const small=matchMedia('(max-width: 720px)');
const params=new URLSearchParams(location.search);
let day=swissDay(), month=params.get('view')==='lieferplan', orderId=params.get('order')||'';
let state=null, busy=false, sequence=0, initial=true, firstVacant='';
const compactKey=localScope()+'planning.compact';
const focusKey=localScope()+'planning.focus';
let compact;
try { compact=JSON.parse(localStorage.getItem(compactKey)); } catch {}
const sortStaff = data=>data.staff.sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name,'de-CH',{numeric:true}));
function receive(data) {
  sortStaff(data);
  state=data;
  const person=$('person').value;
  $('person').innerHTML='<option value="">Alle Mitarbeitenden</option><option value="none">Ohne Zuteilung</option>'+
    state.staff.map(p=>`<option value="${p.id}" translate="no">${esc(p.name)}</option>`).join('');
  const selectMine=state.own || (initial&&!writable&&!orderId&&state.myStaffId);
  $('person').value=selectMine?state.myStaffId:(state.staff.some(p=>p.id===person)||person==='none'?person:'');
  $('person').hidden=state.own;
  $('mine').hidden=!state.myStaffId;
  $('mine').disabled=state.own;
  const order=state.orders.find(o=>o.id===orderId);
  if (initial && order?.deliveryDate && order.status!=='cancelled') {
    day=order.deliveryDate;
    month=true;
  }
  initial=false;
  if (!order) orderId='';
  $('orderFilter').hidden=!order;
  if (order) $('orderFilter').innerHTML=`<a href="/auftraege.html?id=${encodeURIComponent(order.id)}" translate="no">${esc(orderName(order))}</a><button id="resetOrder">Alle Aufträge ${icon('x')}</button>`;
  $('planSettings').hidden=$('create').hidden=!writable;
  $('planStatus').textContent='';
  render();
}

function render() {
  if (!state) return;
  drag.cancel();
  const days=calendarDays(day,month),today=swissDay(), person=$('person').value;
  const q=$('query').value.toLocaleLowerCase().trim();
  const people=new Map(state.staff.map(p=>[p.id,p]));
  const calendar=calendarOf(state);
  const publicDays=publicEvents(calendar,state.staff.map(p=>p.id)).filter(e=>days.includes(e.start));
  const all=visibleRuns(state.events,days,calendar.holidays)
    .sort((a,b)=>a.start.localeCompare(b.start)||a.from.localeCompare(b.from)||a.title.localeCompare(b.title));
  const includes=v=>(v||'').toLocaleLowerCase().includes(q);
  const matches=new Set(state.staff.filter(p=>q&&(includes(p.name)||includes(p.role))).map(p=>p.id));
  const matchesJob=e=>[e.title,e.number,e.project,e.location].some(includes);
  const events=all.filter(e=>(!month||fieldKinds.includes(e.kind)) && (!orderId||orderId===e.orderId) &&
    (!person || (person==='none'?!e.staffIds.length:e.staffIds.includes(person))) &&
    (!q||e.staffIds.some(id=>matches.has(id))||matchesJob(e)));
  const assigned=new Set(events.flatMap(e=>e.staffIds));
  const byJob=new Set(q?events.filter(matchesJob).flatMap(e=>e.staffIds):[]);
  const staff=state.staff.filter(p=>(!person || p.id===person) && (p.active || assigned.has(p.id)) &&
    (!q||matches.has(p.id)||byJob.has(p.id)));
  const visible=month?events.filter(e=>e.start<shiftMonth(day,1)&&e.end>=day.slice(0,7)+'-01'):events;
  const vacant=visible.filter(e=>!e.staffIds.length);
  firstVacant=vacant[0]?.start;
  const count=vacant.length;
  const mobile=small.matches;
  $('mine').setAttribute('aria-pressed',String(!!person&&person===state.myStaffId));
  const dense=compact??(state.staff.filter(p=>p.active).length>=12);
  $('dense').hidden=month||mobile||state.own;
  $('dense').setAttribute('aria-pressed',String(dense));
  $('calendar').classList.toggle('is-compact',!!dense&&!mobile&&!state.own);
  $('dragHint').hidden=month||!writable||!events.some(e=>!e.weekdays);
  $('dragHint').textContent=mobile?'Am rechten Rand nach unten oder oben ziehen, um die Dauer zu ändern.':'Am Rand ziehen, um die Dauer zu ändern. In der Mitte ziehen, um den Einsatz zu verschieben.';
  $('week').setAttribute('aria-pressed',String(!month));
  $('month').setAttribute('aria-pressed',String(month));
  const createLabel=month?'Termin planen':'Einsatz planen';
  $('create').lastElementChild.textContent=createLabel;
  $('create').setAttribute('aria-label',createLabel);
  $('create').title=createLabel;
  $('person').querySelector('[value="none"]').hidden=!month;
  $('jump').value=day;
  $('period').innerHTML=periodLabel(days,day,month);
  const total=(n,one,many)=>n===1?`<span><b>1</b> <span>${one}</span></span>`:`<span><b>${n}</b> <span>${many}</span></span>`;
  const summary=month?total(visible.length,'Termin','Termine'):
    total(staff.length,'Person','Mitarbeitende')+total(visible.length-count,'Einsatz','Einsätze');
  $('summary').innerHTML=summary+(count?`<button data-vacant><b>${count}</b> <span>Ohne Zuteilung</span>${icon('next')}</button>`:'');
  const load=month?null:weekLoad(staff,state.events,days,calendar);
  const capacity=$('capacity');
  capacity.hidden=month||!staff.length;
  capacity.innerHTML=capacity.hidden?'':capacityView(load,people,days,capacity.querySelector('details')?.open,!state.schedule);
  const view={days,day,today,staff,events:month?events:events.concat(publicDays).sort((a,b)=>a.start.localeCompare(b.start)),
    people,writable,mobile,all:all.concat(publicDays),canMoveDelivery:can('orders',true),load,calendar};
  const grid=$('calendar').querySelector('.week-grid');
  const scroll=grid?.scrollLeft||0,top=grid?.scrollTop||0;
  $('calendar').innerHTML=state.own&&!state.myStaffId?
    '<div class="plan-empty"><strong>Dein Benutzerkonto ist noch keiner Person im Plan zugeordnet.</strong></div>':month?monthView(view):!state.staff.some(p=>p.active)&&!staff.length?noTeam(writable):weekView(view);
  if (!month) $('calendar').querySelector('.week-grid')?.scrollTo(scroll,top);
  $('legend').innerHTML=legend(month);
}

async function load(quiet=false) {
  if (busy || drag.active || document.querySelector('dialog[open]')) return;
  const n=++sequence;
  try {
    if (!serverMode) throw Error('Bitte am Firmenserver anmelden.');
    const data=await api(base,{timeoutMs:15000});
    if (n!==sequence || busy || drag.active || document.querySelector('dialog[open]')) return;
    if (quiet && state && !$('planStatus').textContent) {
      sortStaff(data);
      if (JSON.stringify(data)===JSON.stringify(state)) return;
    }
    receive(data);
  } catch(err) {
    if (n!==sequence) return;
    $('planStatus').textContent=err.message;
    if (err.status===403) location.reload();
  }
}
async function save(collection,previous,value,extra={}) {
  if (busy) throw Error('Speichern läuft …');
  const edit=previous?.revision>0&&!['schedule','holidays'].includes(collection);
  busy=true;
  sequence++;
  try {
    const data=await api(base+'/'+collection+(edit?'/'+previous.id:''),{
      method:collection==='import'?'POST':!value?'DELETE':edit?'PUT':'POST',
      body:{value,revision:previous?.revision||0,...extra},timeoutMs:20000
    });
    if (collection==='events' && value) {
      if (!fieldKinds.includes(value.kind)) month=false;
      if (!value.staffIds.length) month=true;
      const dates=calendarDays(day,month);
      const first=firstOccurrence(value,calendarOf(data).holidays)||value.start;
      if(first>dates.at(-1)||value.end<dates[0]||(!edit&&value.weekdays)||
         (!value.weekdays&&(small.matches||month&&first.slice(0,7)!==day.slice(0,7))))day=first;
      if (orderId && value.orderId!==orderId) clearOrder();
      if (!value.staffIds.includes($('person').value)) $('person').value='';
      if (!edit) $('query').value='';
    }
    const {savedId,...snapshot}=data;
    receive(snapshot);
    return {...state,savedId};
  } finally {busy=false;}
}
function clearOrder() {
  orderId='';
  $('orderFilter').hidden=true;
  history.replaceState(null,'',location.pathname);
}
function switchPlan(deliveries) {
  month=deliveries;
  if (!month && $('person').value==='none') $('person').value='';
  render();
}
function move(n) {
  const next=month?shiftMonth(day,n):addDays(day,7*n);
  if (next>='1000-01-01' && next<='9998-12-31') day=next;
  render();
}
function edit({event,date=day,staffId}={}) {
  if (!state || (!event&&!writable)) return;
  const person=staffId||$('person').value;
  const staffIds=state.staff.some(p=>p.active&&p.id===person)?[person]:[];
  openBooking({state,save,event,writable,defaults:{kind:month?'delivery':'work',start:date,end:date,staffIds,orderId}});
}
for (const el of document.querySelectorAll('[data-icon]')) el.outerHTML=icon(el.dataset.icon);

// Resize the existing board in place so the selected week, filters and scroll
// position survive the switch. This also works on tablets without Fullscreen API.
const focusButton=$('planFocus'),manageButton=$('managePlan');
function setPlanFocus(active) {
  document.body.classList.toggle('plan-focus',active);
  const label=active?'Fokusmodus beenden':'Plan vergrössern';
  focusButton.setAttribute('aria-pressed',String(active));
  focusButton.setAttribute('aria-label',label);
  focusButton.title=label;
  focusButton.innerHTML=icon(active?'shrink':'expand')+'<span>'+label+'</span>';
}
try { if (localStorage.getItem(focusKey)==='true') setPlanFocus(true); } catch {}
focusButton.onclick=()=>{
  const active=!document.body.classList.contains('plan-focus');
  setPlanFocus(active);
  try { localStorage.setItem(focusKey,String(active)); } catch {}
};
const optionsOpen=()=>manageButton.getAttribute('aria-expanded')==='true';
manageButton.onclick=()=>manageButton.setAttribute('aria-expanded',String(!optionsOpen()));
function closeOptions() { if (optionsOpen()) manageButton.setAttribute('aria-expanded','false'); }
document.addEventListener('click',e=>{
  if (!manageButton.contains(e.target)) closeOptions();
});
document.addEventListener('focusin',e=>{
  if (!$('planSettings').contains(e.target)) closeOptions();
});
document.addEventListener('keydown',e=>{
  if (e.defaultPrevented||e.repeat||e.isComposing||drag.active||document.querySelector('dialog[open]')||
      document.body.classList.contains('suite-menu-open')) return;
  if (e.key==='Escape'&&optionsOpen()) {
    closeOptions();
    manageButton.focus();
    return;
  }
  if (e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,select,textarea,[contenteditable]')) return;
  if ((e.shiftKey&&e.key.toLowerCase()==='f')||(e.key==='Escape'&&document.body.classList.contains('plan-focus'))) {
    e.preventDefault();
    focusButton.click();
  }
});
$('back').onclick=()=>move(-1);
$('forward').onclick=()=>move(1);
$('today').onclick=()=>{day=swissDay();render();};
$('jump').onchange=({target})=>{if (validDay(target.value)&&target.validity.valid) {day=target.value;render();}};
$('week').onclick=()=>switchPlan(false);
$('month').onclick=()=>switchPlan(true);
const drag=enableDrag($('calendar'),{
  find:id=>!busy&&writable&&state.events.find(e=>e.id===id),
  drop:async(event,range,staffId)=>{
    try {
      $('planStatus').textContent='';
      await adjustBooking({state,save,event,range,staffId});
    } catch (error) {
      $('planStatus').textContent=error.message;
    }
  }
});
$('mine').onclick=()=>{
  $('person').value=$('person').value===state.myStaffId?'':state.myStaffId;
  $('query').value='';
  render();
};
$('dense').onclick=()=>{
  compact=$('dense').getAttribute('aria-pressed')!=='true';
  try { localStorage.setItem(compactKey,JSON.stringify(compact)); } catch {}
  render();
};
$('person').onchange=render;
$('query').oninput=render;
$('refresh').onclick=()=>load();
$('create').onclick=()=>edit();
$('team').onclick=()=>openTeam({state,save});
$('hours').onclick=()=>openHours({state,save});
$('holidays').onclick=()=>openHolidays({state,save,day});
$('orderFilter').onclick=e=>{if(e.target.closest('#resetOrder')) {clearOrder();render();}};
$('summary').onclick=e=>{
  if (!e.target.closest('[data-vacant]')) return;
  if (firstVacant && !month) day=firstVacant;
  $('person').value=$('person').value==='none'?'':'none';
  switchPlan(true);
};
$('calendar').onclick=e=>{
  const button=e.target.closest('button');
  if (!button || busy) return;
  if (button.classList.contains('stack-more')) {
    const stack=button.previousElementSibling;
    const atEnd=stack.scrollTop+stack.clientHeight>=stack.scrollHeight-1;
    stack.scrollTop=atEnd?0:stack.scrollTop+stack.clientHeight;
    return;
  }
  const data=button.dataset;
  if(data.public&&writable)openHolidays({state,save,day:data.public});
  if (data.event) edit({event:state.events.find(item=>item.id===data.event)});
  if (data.add) edit({date:data.add,staffId:data.for});
  if (data.day) {
    day=data.day;
    if (!small.matches&&writable) edit({date:day});
    else render();
  }
  if (data.staff||'team' in data) openTeam({state,save,id:data.staff});
};
small.addEventListener('change',render);
document.addEventListener('schaltbase-languagechange',render);
window.addEventListener('focus',()=>load(true));
setInterval(()=>{if (!document.hidden) load(true);},60000);
load();
