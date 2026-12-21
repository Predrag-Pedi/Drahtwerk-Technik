import {api,can,serverMode} from './client.mjs';
import {swissDay} from './model.mjs';
import {icon} from './tool-icons.mjs';
import {calendarDays,addDays,shiftMonth,fieldKinds,validDay} from './planning-model.mjs';
import {periodLabel,weekView,monthView,legend,noTeam,esc,orderName} from './planning-view.mjs';
import {openBooking,openTeam} from './planning-editor.mjs';

const $ = id=>document.getElementById(id);
const base='/company/planning', writable=serverMode && can('planning',true);
const small=matchMedia('(max-width: 720px)');
const params=new URLSearchParams(location.search);
let day=swissDay(), month=params.get('view')==='lieferplan', orderId=params.get('order')||'';
let state=null, busy=false, sequence=0, initial=true, firstVacant='';
const sortStaff = data=>data.staff.sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name,'de-CH',{numeric:true}));
function receive(data) {
  sortStaff(data);
  state=data;
  const person=$('person').value;
  $('person').innerHTML='<option value="">Alle Mitarbeitenden</option><option value="none">Ohne Zuteilung</option>'+
    state.staff.map(p=>`<option value="${p.id}" translate="no">${esc(p.name)}</option>`).join('');
  $('person').value=state.staff.some(p=>p.id===person)||person==='none'?person:'';
  const order=state.orders.find(o=>o.id===orderId);
  if (initial && order?.deliveryDate && order.status!=='cancelled') {
    day=order.deliveryDate;
    month=true;
  }
  initial=false;
  if (!order) orderId='';
  $('orderFilter').hidden=!order;
  if (order) $('orderFilter').innerHTML=`<a href="/auftraege.html?id=${encodeURIComponent(order.id)}" translate="no">${esc(orderName(order))}</a><button id="resetOrder">Alle Aufträge ${icon('x')}</button>`;
  $('team').hidden=$('create').hidden=!writable;
  $('planStatus').textContent='';
  render();
}

function render() {
  if (!state) return;
  const days=calendarDays(day,month),today=swissDay(), person=$('person').value;
  const q=$('query').value.toLocaleLowerCase().trim();
  const people=new Map(state.staff.map(p=>[p.id,p]));
  const all=state.events.filter(e=>e.start<=days.at(-1) && e.end>=days[0])
    .sort((a,b)=>a.start.localeCompare(b.start)||a.from.localeCompare(b.from)||a.title.localeCompare(b.title));
  const events=all.filter(e=>(!month||fieldKinds.includes(e.kind)) && (!orderId||orderId===e.orderId) &&
    (!person || (person==='none'?!e.staffIds.length:e.staffIds.includes(person))) &&
    (!q||[e.title,e.number,e.project,e.location].some(v=>v.toLocaleLowerCase().includes(q))));
  const staff=state.staff.filter(p=>(!person || p.id===person) && (p.active || events.some(e=>e.staffIds.includes(p.id))));
  const visible=month?events.filter(e=>e.start<shiftMonth(day,1)&&e.end>=day.slice(0,7)+'-01'):events;
  const vacant=visible.filter(e=>!e.staffIds.length);
  firstVacant=vacant[0]?.start;
  const count=vacant.length;
  const mobile=small.matches;
  $('week').setAttribute('aria-pressed',String(!month));
  $('month').setAttribute('aria-pressed',String(month));
  $('create').lastElementChild.textContent=month?'Termin planen':'Einsatz planen';
  $('person').querySelector('[value="none"]').hidden=!month;
  $('jump').value=day;
  $('period').innerHTML=periodLabel(days,day,month);
  const summary=month?`<span><b>${visible.length}</b> <span>Termine</span></span>`:
    `<span><b>${staff.length}</b> <span>Mitarbeitende</span></span><span><b>${visible.length-count}</b> <span>Einsätze</span></span>`;
  $('summary').innerHTML=summary+(count?`<button data-vacant><b>${count}</b> <span>Ohne Zuteilung</span>${icon('next')}</button>`:'');
  const view={days,day,today,staff,events,people,writable,mobile,all};
  const grid=$('calendar').querySelector('.week-grid');
  const scroll=grid?.scrollLeft||0,top=grid?.scrollTop||0;
  $('calendar').innerHTML=month?monthView(view):!state.staff.some(p=>p.active)&&!staff.length?noTeam(writable):weekView(view);
  if (!month) $('calendar').querySelector('.week-grid')?.scrollTo(scroll,top);
  $('legend').innerHTML=legend(month);
}

async function load(quiet=false) {
  if (busy || document.querySelector('dialog[open]')) return;
  const n=++sequence;
  try {
    if (!serverMode) throw Error('Bitte am Firmenserver anmelden.');
    const data=await api(base,{timeoutMs:15000});
    if (n!==sequence || busy || document.querySelector('dialog[open]')) return;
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
  const edit=previous?.revision>0;
  busy=true;
  sequence++;
  try {
    const data=await api(base+'/'+collection+(edit?'/'+previous.id:''),{
      method:!value?'DELETE':edit?'PUT':'POST',
      body:{value,revision:previous?.revision||0,...extra},timeoutMs:20000
    });
    if (collection==='events' && value) {
      if (!fieldKinds.includes(value.kind)) month=false;
      if (!value.staffIds.length) month=true;
      const dates=calendarDays(day,month);
      if (value.start>dates.at(-1)||value.end<dates[0]||small.matches||month&&value.start.slice(0,7)!==day.slice(0,7)) day=value.start;
      if (orderId && value.orderId!==orderId) clearOrder();
      if (!value.staffIds.includes($('person').value)) $('person').value='';
      $('query').value='';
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
$('back').onclick=()=>move(-1);
$('forward').onclick=()=>move(1);
$('today').onclick=()=>{day=swissDay();render();};
$('jump').onchange=({target})=>{if (validDay(target.value)&&target.validity.valid) {day=target.value;render();}};
$('week').onclick=()=>switchPlan(false);
$('month').onclick=()=>switchPlan(true);
$('person').onchange=render;
$('query').oninput=render;
$('refresh').onclick=()=>load();
$('create').onclick=()=>edit();
$('team').onclick=()=>openTeam({state,save});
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
  const data=button.dataset;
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
