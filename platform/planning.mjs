import {personalWeek,printedWeek,maintenance} from './planning-week.mjs';
import {mountRecycle} from './recycle.mjs';
import {changeNotice} from './change-notice.mjs';
import {findStaff} from './planning-finder.mjs';
import {openReservation} from './planning-vehicle.mjs';
import {openResources} from './planning-team.mjs';
import {openWeekCopy} from './planning-copy.mjs';
import {rangeDays,previewWeeks,fleetView,deliveryList,deliveryPanel} from './planning-overviews.mjs';
import {api,can,serverMode,localScope} from './client.mjs';
import {swissDay} from './model.mjs';
import {icon} from './tool-icons.mjs';
import {addDays,shiftMonth,fieldKinds,validDay,firstOccurrence,visibleRuns,availableOn,activities,vehicleUses} from './planning-model.mjs';
import {uiText} from '../ui/locale-text.mjs';
import {calendarOf,publicEvents,weekLoad} from './planning-hours.mjs';
import {openHours,openHolidays} from './planning-settings.mjs';
import {fmt,capacityView,periodLabel,weekView,monthView,legend,noTeam,esc,orderName} from './planning-view.mjs';
import {enableDrag} from './planning-drag.mjs';
import {openBooking,bookingCopy,openTeam,openStaffFilter,adjustBooking} from './planning-editor.mjs';

const $ = id=>document.getElementById(id);
const base='/company/planning', writable=serverMode && can('planning',true);
const small=matchMedia('(max-width: 720px)');
const params=new URLSearchParams(location.search);
let day=swissDay(), month=params.get('view')==='lieferplan', orderId=params.get('order')||'';
let state=null, busy=false, sequence=0, initial=true, firstVacant='';
let vacantOnly=false,fleet=false,activePanel='';
let personal=params.get('view')==='me'&&!orderId;
if(personal&&params.get('day')&&validDay(params.get('day')))day=params.get('day');
let employeeMode='week',deliveryMode='month';
const currentMode=()=>fleet||personal?'week':month?deliveryMode:employeeMode;
const monthRange=range=>range==='month'||range==='list';
const periods={week:'Woche',two:'2 Wochen',four:'4 Wochen',month:'Monat',list:'Liste'};
const renderModes=()=>{
  const options=month?['month','week','list']:['week','two','four','month'];
  $('periodMode').innerHTML=options.map(key=>`<option value="${key}">${periods[key]}</option>`).join('');
  $('periodMode').value=currentMode();
  $('periodMode').hidden=fleet||personal;
};
const searches={week:'',month:'',fleet:''};
const searchKey=()=>fleet?'fleet':month?'month':'week';
const compactKey=localScope()+'planning.compact';
const focusKey=localScope()+'planning.focus';
let compact;
try { compact=JSON.parse(localStorage.getItem(compactKey)); } catch {}
function sortStaff(data) {
  data.resources??={groups:[],statuses:[],vehicles:[],revision:0};
  const today=swissDay();
  const position=new Map((data.layout?.order||[]).map((id,i)=>[id,i]));
  if(data.layout)data.layout.collapsed=data.layout.collapsed.filter(id=>!id||data.resources.groups.some(g=>g.id===id));
  data.staff.sort((a,b)=>(position.get(a.id)??Infinity)-(position.get(b.id)??Infinity)||Number(availableOn(b,today))-Number(availableOn(a,today))||a.name.localeCompare(b.name,'de-CH',{numeric:true}));
}
function chosenStaff() {
  if (month) return null;
  if (personal||state.own) return [state.myStaffId];
  if (state.visibleStaff!==undefined) return state.visibleStaff;
  return !writable&&!orderId&&state.myStaffId?[state.myStaffId]:null;
}
function receive(data) {
  sortStaff(data);
  state=data;
  if(!state.myStaffId)personal=false;
  changeNotice($('orderFilter'),'planning');
  if(state.own&&fleet)fleet=month=false;
  if(!data.accounts&&lastUndo)showUndo(null);
  const order=state.orders.find(o=>o.id===orderId);
  if (initial && order?.deliveryDate && order.status!=='cancelled') {
    day=order.deliveryDate;
    month=true;
  }
  initial=false;
  if (!order) orderId='';
  $('orderFilter').hidden=!order;
  if (order) $('orderFilter').innerHTML=`<a href="/auftraege.html?id=${encodeURIComponent(order.id)}" translate="no">${esc(orderName(order))}</a><button id="resetOrder">Alle Aufträge ${icon('x')}</button>`;

  $('planStatus').textContent='';
  render();
}

function render() {
  if (!state) return;
  drag.cancel();
  const range=currentMode(),overview=!month&&range!=='week';
  renderModes();
  $('orderFilter').hidden=fleet||!orderId;
  $('personal').hidden=!state.myStaffId;
  $('personal').setAttribute('aria-pressed',String(personal));
  $('query').closest('.plan-filters').hidden=personal;
  $('planSettings').hidden=$('create').hidden=personal||!writable;
  const changed=state.alerts?.dates||[];
  $('weekAlerts').hidden=!changed.length;
  $('weekAlerts').innerHTML=changed.length?`<strong>Dein Einsatzplan hat sich geändert</strong>${changed.map(d=>`<button data-change="${d}">${fmt(d)}</button>`).join('')}<button data-read>Als gelesen markieren</button>`:'';

  const days=rangeDays(day,range),today=swissDay(),ids=chosenStaff(),selected=ids&&new Set(ids);
  const q=$('query').value.toLocaleLowerCase().trim();
  const people=new Map(state.staff.map(p=>[p.id,p]));
  const calendar=calendarOf(state);
  const publicDays=month?[]:publicEvents(calendar,[]).filter(e=>days.includes(e.start)).map(e=>({
    ...e,staffIds:state.staff.filter(p=>availableOn(p,e.start)).map(p=>p.id)
  }));
  const fleetItems=new Map(state.resources.vehicles.map(v=>[v.id,v]));
  const statuses=new Map(state.resources.statuses.map(t=>[t.id,t]));
  const all=visibleRuns(state.events,days,calendar.holidays)
    .filter(e=>e.kind!=='vehicle'||fleet&&!(e.end===days[0]&&e.to==='00:00'))
    .map(e=>({...e,vehicle:fleetItems.get(e.vehicleId),status:statuses.get(e.statusId)}))
    .sort((a,b)=>a.start.localeCompare(b.start)||a.from.localeCompare(b.from)||a.title.localeCompare(b.title));
  const includes=v=>(v||'').toLocaleLowerCase().includes(q);
  const matches=new Set(state.staff.filter(p=>q&&(includes(p.name)||includes(p.role))).map(p=>p.id));
  const matchesJob=e=>[e.title,e.number,...(e.deliveryNotes||[]).map(n=>n.number),e.project,e.plantName,e.vehicle?.name,e.vehicle?.plate,e.vehicle?.purpose,e.status?.name,e.location,uiText(activities[e.activity]||vehicleUses[e.vehicleUse])].some(includes);
  // A search selects vehicles, never a subset of their reservations.
  const fleetMatches=new Set(all.filter(e=>e.vehicleId&&(!q||matchesJob(e)||e.staffIds.some(id=>matches.has(id)))).map(e=>e.vehicleId));
  const events=fleet?all.filter(e=>fleetMatches.has(e.vehicleId)):all.filter(e=>(!month||fieldKinds.includes(e.kind)) && (!orderId||orderId===e.orderId) &&
    (!selected||e.staffIds.some(id=>selected.has(id))) && (!vacantOnly||!e.staffIds.length) &&
    (!q||e.staffIds.some(id=>matches.has(id))||matchesJob(e)));
  const assigned=new Set(events.flatMap(e=>e.staffIds));
  const byJob=new Set(q?events.filter(matchesJob).flatMap(e=>e.staffIds):[]);
  const staff=state.staff.filter(p=>(!selected||selected.has(p.id)) && (days.some(d=>availableOn(p,d))||assigned.has(p.id)) &&
    (!q||matches.has(p.id)||byJob.has(p.id)));
  const visible=monthRange(range)?events.filter(e=>e.start<shiftMonth(day,1)&&e.end>=day.slice(0,7)+'-01'):events;
  const vacant=visible.filter(e=>!e.staffIds.length);
  firstVacant=vacant[0]?.start;
  const count=vacant.length;
  const mobile=small.matches;
  $('mine').hidden=month||!state.myStaffId;
  $('mine').disabled=state.own;
  $('mine').setAttribute('aria-pressed',String(ids?.length===1&&ids[0]===state.myStaffId));
  $('person').hidden=month||state.own||!state.staff.length;
  $('person').classList.toggle('filtered',!!ids);
  const filterLabel=$('person').querySelector('span');
  const single=ids?.length===1&&people.get(ids[0]);
  filterLabel.translate=!single;
  filterLabel.textContent=single?single.name:ids?uiText('Auswahl')+' · '+ids.length:'Alle Mitarbeitenden';
  const dense=compact??(state.staff.filter(p=>days.some(d=>availableOn(p,d))).length>=12);
  $('dense').hidden=personal||month||mobile||state.own||overview;
  $('fleet').hidden=state.own;
  $('fleet').setAttribute('aria-pressed',String(fleet));
  $('copyWeek').hidden=personal||month||overview;
  $('copyWeek').onclick=()=>{
    const shown=state.layout?.grouped&&state.resources.groups.length?
      staff.filter(p=>!state.layout.collapsed.includes(p.groupId||'')):staff;
    const visible=new Set(events.filter(e=>shown.some(p=>e.staffIds.includes(p.id))).map(e=>e.id));
    openWeekCopy({day,state,save,staff:shown,visible});
  };
  $('dense').setAttribute('aria-pressed',String(dense));
  $('calendar').classList.toggle('is-compact',!!dense&&!mobile&&!state.own);
  $('dragHint').hidden=personal||overview||!writable||!events.some(e=>!e.weekdays);
  $('dragHint').textContent=month?'Termin auf einen anderen Tag ziehen und vor dem Speichern prüfen.':mobile?'Am rechten Rand nach unten oder oben ziehen, um die Dauer zu ändern.':'Am Rand ziehen, um die Dauer zu ändern. In der Mitte ziehen, um den Einsatz zu verschieben.';
  $('week').setAttribute('aria-pressed',String(!month&&!personal));
  $('month').setAttribute('aria-pressed',String(month&&!fleet));
  $('findFree').hidden=personal||fleet||state.own||!state.staff.length;
  const createLabel=fleet?'Fahrzeug reservieren':month?'Termin planen':'Einsatz planen';
  $('create').lastElementChild.textContent=createLabel;
  $('create').setAttribute('aria-label',createLabel);
  $('create').title=createLabel;
  $('jump').value=day;
  $('period').innerHTML=range==='two'||range==='four'?
    `<span translate="no">${fmt(days[0])} – ${fmt(days.at(-1),{day:'numeric',month:'short',year:'numeric'})}</span>`:
    periodLabel(days,day,monthRange(range));
  const total=(n,one,many)=>n===1?`<span><b>1</b> <span>${one}</span></span>`:`<span><b>${n}</b> <span>${many}</span></span>`;
  const summary=month?total(visible.length,'Termin','Termine'):
    total(staff.length,'Person','Mitarbeitende')+total(visible.length-count,'Einsatz','Einsätze');
  $('summary').innerHTML=fleet?summary:summary+(vacantOnly?`<button data-vacant>Alle Termine ${icon('x')}</button>`:
    count?`<button data-vacant><b>${count}</b> <span>Ohne Zuteilung</span>${icon('next')}</button>`:'');
  const load=month||overview?null:weekLoad(staff,state.events,days,calendar);
  const capacity=$('capacity');
  capacity.hidden=personal||month||overview||!staff.length;
  capacity.innerHTML=capacity.hidden?'':capacityView(load,people,days,capacity.querySelector('details')?.open,!state.schedule);
  const view={days,day,today,staff,range,changed,query:q,groups:state.resources.groups,layout:personal?null:state.layout,
    vehicles:state.resources.vehicles,raw:state.events,events:month?events:events.concat(publicDays).sort((a,b)=>a.start.localeCompare(b.start)),
    people,writable,mobile,all:all.concat(publicDays),canMoveDelivery:can('orders',true),load,calendar};
  $('summary').hidden=personal;
  $('printWeek').hidden=month||overview||!staff.some(p=>!view.layout?.grouped||!view.groups.length||!view.layout.collapsed.includes(p.groupId||''));
  $('printWeek').onclick=()=>{
    $('weekPrint').innerHTML=printedWeek(view);
    document.body.classList.add('print-week');
    window.print();
  };
  const grid=$('calendar').querySelector('.week-grid,.fleet-grid');
  const scroll=grid?.scrollLeft||0,top=grid?.scrollTop||0;
  const hints=$('deliveryHints');
  const hintTop=$('deliveryRows')?.scrollTop||0;
  hints.innerHTML=fleet?maintenance(view):month&&!state.own?deliveryPanel({visible,state,today,calendar,orderId,query:q,writable,active:activePanel}):'';
  hints.hidden=!hints.innerHTML;
  if($('deliveryRows'))$('deliveryRows').scrollTop=hintTop;
  let content;
  if(state.own&&!state.myStaffId)content='<div class="plan-empty"><strong>Dein Benutzerkonto ist noch keiner Person im Plan zugeordnet.</strong></div>';
  else if(personal)content=personalWeek(view);
  else if(fleet)content=fleetView(view);
  else if(month)content=range==='month'?monthView(view):deliveryList(view);
  else if(!state.staff.length)content=noTeam(writable);
  else content=overview?previewWeeks(view):weekView(view);
  $('calendar').innerHTML=content;
  if(personal&&changed.includes(day)&&!$('calendar').scrollTop){
    $('calendar').querySelector('[data-date="'+day+'"]')?.scrollIntoView({block:'nearest'});
  }
  if (!month||fleet) $('calendar').querySelector('.week-grid,.fleet-grid')?.scrollTo(scroll,top);
  $('legend').hidden=personal||fleet||overview;
  $('legend').innerHTML=legend(month,state.resources.statuses);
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
  const edit=previous?.revision>0&&!['schedule','holidays','resources'].includes(collection);
  busy=true;
  sequence++;
  try {
    const data=await api(base+'/'+collection+(edit?'/'+previous.id:''),{
      method:collection==='view'?'PUT':collection==='import'?'POST':!value?'DELETE':edit?'PUT':'POST',
      body:collection==='view'?value:{value,revision:previous?.revision||0,...extra},timeoutMs:20000
    });
    if (collection==='view'&&!extra.keepSearch) {
      $('query').value='';
      $('calendar').querySelector('.week-grid')?.scrollTo(0,0);
    }
    if(collection==='copy-week')day=value.target;
    if (collection==='events' && value) {
      if(personal&&!value.staffIds.includes(state.myStaffId))personal=false;
      if(value.kind==='vehicle')month=fleet=true;
      else if (!fieldKinds.includes(value.kind)) month=fleet=false;
      if (fleet&&!value.vehicleId)fleet=false;
      if (!value.staffIds.length) month=true;
      const dates=rangeDays(day,currentMode());
      const first=firstOccurrence(value,calendarOf(data).holidays)||value.start;
      if(first>dates.at(-1)||value.end<dates[0]||(!edit&&value.weekdays)||
         (!value.weekdays&&(small.matches||month&&first.slice(0,7)!==day.slice(0,7))))day=first;
      if (!fleet && orderId && value.orderId!==orderId) clearOrder();
      vacantOnly=false;
      if (!edit) $('query').value='';
    }
    const {savedId,undo,...snapshot}=data;
    if(collection!=='view')showUndo(undo,collection,previous,value);
    receive(snapshot);
    return {...state,savedId};
  } finally {busy=false;}
}
let lastUndo,undoTimer;
function showUndo(handle,collection,previous,value) {
  clearTimeout(undoTimer);
  lastUndo=handle;
  $('undoBar').hidden=!handle;
  if(!handle)return;
  const action=collection==='copy-week'?'Woche kopiert':!value?'Eintrag gelöscht':previous?.revision?'Änderung gespeichert':'Eintrag gespeichert';
  const entry=value||previous;
  const details=entry.start&&[fmt(entry.start),entry.title||state.orders.find(o=>o.id===entry.orderId)?.number||
    state.resources.vehicles.find(v=>v.id===entry.vehicleId)?.name].filter(Boolean).join(' · ');
  $('undoLabel').innerHTML=`<b>${uiText(action)}</b>${details?` <span translate="no">· ${esc(details)}</span>`:''}`;
  undoTimer=setTimeout(()=>showUndo(null),handle.ttl);
}
$('hideUndo').onclick=()=>showUndo(null);
$('undoChange').onclick=async()=>{
  if(!lastUndo||busy)return;
  try {await save('undo',null,{token:lastUndo.token});}
  catch(error){
    if(error.status===409){
      showUndo(null);
      await load();
    }
    $('planStatus').textContent=error.message;
  }
};
function clearOrder() {
  orderId='';
  $('orderFilter').hidden=true;
  history.replaceState(null,'',location.pathname);
}
function switchPlan(deliveries,unassigned=false,vehicles=false,self=false,focusDay=swissDay()) {
  if(!personal)searches[searchKey()]=$('query').value;
  if(self) {
    if(orderId)clearOrder();
    day=focusDay;
  }else if(personal)history.replaceState(null,'',location.pathname);
  personal=self;
  activePanel='';
  fleet=vehicles;
  month=deliveries;
  vacantOnly=unassigned;
  $('query').value=personal||unassigned?'':searches[searchKey()];
  $('calendar').scrollTop=0;
  render();
}
function move(n) {
  const range=currentMode();
  const next=monthRange(range)?shiftMonth(day,n):addDays(day,n*rangeDays(day,range).length);
  if (next>='1000-01-01' && next<='9998-12-31') day=next;
  render();
}
function reserve(draft,event) {
  if(!state.resources.vehicles.some(v=>!v.retired)&&!event){
    openResources({state,save,key:'vehicles',done:next=>{
      if(next.resources.vehicles.some(v=>!v.retired))reserve(draft);
    }});
    return;
  }
  openReservation({state,draft,event,save,writable,delivery:trip=>
    openBooking({state,save,writable,defaults:{kind:'delivery',staffIds:[],...trip}})});
}
function edit({event,date=day,staffId,vehicleId}={}) {
  if (!state || (!event&&!writable)) return;
  if(event?.kind==='vehicle')return reserve(event,event);
  if(!event&&fleet)return reserve({vehicleId,start:date,end:date});
  const chosen=chosenStaff();
  const person=staffId||(chosen?.length===1?chosen[0]:'');
  const staffIds=state.staff.some(p=>availableOn(p,date)&&p.id===person)?[person]:[];
  openBooking({state,save,event,writable,defaults:{kind:month?'delivery':'work',start:date,end:date,staffIds,orderId:fleet?'':orderId,vehicleId}});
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
  if(e.target.closest('input,select,textarea,[contenteditable]'))return;
  if(lastUndo&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='z'){
    e.preventDefault();
    $('undoChange').click();
    return;
  }
  if(e.ctrlKey||e.altKey||e.metaKey)return;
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
$('personal').onclick=()=>switchPlan(false,false,false,true);
$('weekAlerts').onclick=async e=>{
  const data=e.target.closest('button')?.dataset;
  if(!data||busy)return;
  if(data.change){switchPlan(false,false,false,true,data.change);return;}
  if('read' in data){
    try{
      await api(base+'/alerts',{method:'PUT',body:{token:state.alerts.token}});
      await load();
    }catch(error){await load();$('planStatus').textContent=error.message;}
  }
};
window.addEventListener('afterprint',()=>{
  document.body.classList.remove('print-week');
  $('weekPrint').replaceChildren();
});
$('month').onclick=()=>switchPlan(true);
$('fleet').onclick=()=>switchPlan(true,false,true);
$('periodMode').onchange=()=>{
  if(month)deliveryMode=$('periodMode').value;else employeeMode=$('periodMode').value;
  $('calendar').scrollTop=0;
  render();
};
$('editStatuses').onclick=()=>openResources({state,save,key:'statuses'});
$('editVehicles').onclick=()=>openResources({state,save,key:'vehicles'});
$('findFree').onclick=()=>findStaff({day,state,writable,plan:range=>
  openBooking({state,save,writable,defaults:{kind:month?'delivery':'work',orderId,fromFinder:true,...range}})});
$('deliveryHints').onclick=e=>{
  const button=e.target.closest('button');
  if(!button||busy)return;
  const data=button.dataset;
  if('service' in data&&fleet&&writable){
    const start=day<swissDay()?swissDay():day;
    reserve({start,end:start,vehicleUse:'service'});
  }
  if(data.panel){
    activePanel=activePanel===data.panel?'':data.panel;
    render();
    $('deliveryRows').scrollTop=0;
    $('deliveryHints').querySelector(`[data-panel="${data.panel}"]`)?.focus({preventScroll:true});
  }
  if(data.event)edit({event:state.events.find(item=>item.id===data.event)});
  if(data.pending&&writable)openBooking({state,save,writable,defaults:{
    kind:'delivery',start:day,end:day,staffIds:[],orderId:data.pending,plantId:data.plant
  }});
};
const drag=enableDrag($('calendar'),{
  find:id=>!busy&&writable&&state.events.find(e=>e.id===id),
  trip:(event,range,vehicleId,copy)=>{
    if(event.kind==='vehicle')return reserve({...event,...range,vehicleId},copy?null:event);
    if(copy){
      if(event.orderId&&!can('orders'))return;
      openBooking({state,save,writable,defaults:{...bookingCopy(event),...range}});
    } else {
      openBooking({state,save,writable,event,moved:{...range,vehicleId:vehicleId||event.vehicleId}});
    }
  },
  drop:async(event,range,staffId,targetId,copy)=>{
    try {
      $('planStatus').textContent='';
      await adjustBooking({state,save,event,range,staffId,targetId,copy});
    } catch (error) {
      $('planStatus').textContent=error.message;
    }
  }
});
const persistStaff=(staffIds,layout)=>save('view',null,{staffIds,layout});
$('mine').onclick=async()=>{
  try { await persistStaff($('mine').getAttribute('aria-pressed')==='true'?null:[state.myStaffId]); }
  catch(error) { $('planStatus').textContent=error.message; }
};
$('dense').onclick=()=>{
  compact=$('dense').getAttribute('aria-pressed')!=='true';
  try { localStorage.setItem(compactKey,JSON.stringify(compact)); } catch {}
  render();
};
$('person').onclick=()=>openStaffFilter(state,chosenStaff(),persistStaff);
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
  switchPlan(true,!vacantOnly);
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
  if('fleetSettings' in data&&writable)$('editVehicles').click();
  if('group' in data&&state.layout) {
    const ids=new Set(state.layout.collapsed);
    if(ids.has(data.group))ids.delete(data.group);else ids.add(data.group);
    save('view',null,{staffIds:chosenStaff(),layout:{...state.layout,collapsed:[...ids]}},{keepSearch:true})
      .catch(e=>{$('planStatus').textContent=e.message;});
    return;
  }
  if(data.week){day=data.week;employeeMode='week';render();return;}
  if(data.public&&writable)openHolidays({state,save,day:data.public});
  if (data.event) edit({event:state.events.find(item=>item.id===data.event)});
  if (data.add) edit({date:data.add,staffId:data.for,vehicleId:data.vehicle});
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

mountRecycle($('copyWeek'),'planningEvents',()=>load());
