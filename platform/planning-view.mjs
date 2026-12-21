import {icon} from './tool-icons.mjs';
import {kinds,fieldKinds,overlaps,weekNumber,darkInk,isAway} from './planning-model.mjs';
import {uiText} from '../ui/locale-text.mjs';

export const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formats=new Map();
export function fmt(day,options={day:'numeric',month:'short'}) {
  const lang=document.documentElement.lang,key=lang+JSON.stringify(options);
  if (!formats.has(key)) formats.set(key,new Intl.DateTimeFormat(lang,{timeZone:'UTC',...options}));
  return formats.get(key).format(new Date(day));
}
export const title = e => e.title||e.project||e.number||kinds[e.kind];
export const onDay = (e,day) => e.start<=day && e.end>=day;
export const orderName = o => [o.number,o.project].filter(Boolean).join(' · ');
export const times = e => e.from ? e.from+'–'+e.to : '';
const symbols = {work:'orders',delivery:'truck',assembly:'rail',conversion:'dims',away:'calendar',holiday:'holiday'};
const initials = p=>p.name.split(/\s+/).slice(0,2).map(x=>/^\d+$/.test(x)?x.slice(-1):x[0]).join('').toUpperCase();
export const avatar = p=>`<span class="avatar" style="--person:${p.colour};--ink:${darkInk(p.colour)?'#000':'#fff'}" translate="no">${esc(initials(p))}</span>`;
export const personLabel = p=>avatar(p)+`<span class="person-label"><strong translate="no">${esc(p.name)}</strong>${p.role?`<small translate="no">${esc(p.role)}</small>`:''}${!p.active?'<small>Inaktiv</small>':''}</span>`;
const dateClass = (day,today,i)=> (day===today?' is-today':'')+(i%7>=5?' weekend':'');
const abbreviated = day=>fmt(day,{weekday:'short'}).replace(/\.$/,'');
const dateLabel = day=>fmt(day,{weekday:'long',day:'numeric',month:'long'});
const rangeLabel = e=>fmt(e.start)+(e.start===e.end?'':' – '+fmt(e.end));
const longTitle = (e,people)=>[uiText(kinds[e.kind]),rangeLabel(e),times(e),e.title!==kinds[e.kind]?e.title:'',orderName(e),e.location,people.map(p=>p.name).join(', ')].filter(Boolean).join(' · ');
const alert = '<span class="clash" title="Doppelbelegung" aria-label="Doppelbelegung">!</span>';
const collision = (e,others,first,last)=>others.some(o=>o.id!==e.id && o.end>=first && o.start<=last && overlaps(e,o));

export function periodLabel(days,day,month) {
  if (month) return fmt(day,{month:'long',year:'numeric'});
  const start=days[0], end=days[6];
  const a=start.slice(0,7)===end.slice(0,7) ? start.slice(8)+'.' : fmt(start);
  return `<b><span>KW</span> ${weekNumber(start)}</b><span translate="no">${a} – ${fmt(end,{day:'numeric',month:'short',year:'numeric'})}</span>`;
}

function card(e,people,clash,style='',compact=false,adjustable=false,mobile=false) {
  const name = title(e), label = kinds[e.kind], colour=people[0]?.colour||'var(--unfilled)';
  const time=compact?e.from:times(e);
  const showDates=!compact&&!time&&(isAway(e.kind)&&name===label||mobile&&e.start!==e.end&&e.kind==='work');
  const heading=showDates?rangeLabel(e):time;
  const sub=compact ? people.map(p=>p.name).join(', ') : (e.number!==name?e.number:'');
  const grips=adjustable&&!e.linked?'<span aria-hidden="true" class="grip" data-edge="start"></span><span aria-hidden="true" class="grip" data-edge="end"></span>':'';
  const ink=people.length&&darkInk(colour)?' bright':'';
  return `<button type="button" class="booking${ink} kind-${e.kind}${compact?' compact':''}${people.length?'':' vacant'}"
    ${adjustable?'data-adjustable':''} data-event="${esc(e.id)}" style="--person:${colour};${style}" title="${esc(longTitle(e,people))}">
    <span class="booking-top">${icon(symbols[e.kind])}<span>${heading?esc(heading)+' ':''}${!compact && heading?'':`<span>${label}</span>`}</span>${clash?alert:''}</span>
    <strong ${!isAway(e.kind)||e.title!==label?'translate="no"':''}>${esc(name)}</strong>${grips}
    ${sub?`<small translate="no">${esc(sub)}</small>`:compact&&!people.length?'<small>Ohne Zuteilung</small>':''}
  </button>`;
}

function empty(text,action,label) {
  return `<div class="plan-empty">${icon('calendar')}<strong>${text}</strong>${action?`<button class="primary" data-${action}>${label}</button>`:''}</div>`;
}

// One bar per assignment. Give overlapping date ranges separate lanes even for
// morning/afternoon shifts, but only flag a conflict when the times also overlap.
export function weekView({days,day,today,staff,events,writable,mobile,all,canMoveDelivery}) {
  const dates = mobile?[day]:days, last=dates.at(-1), first=dates[0];
  const header=`<div class="week-heading">${!mobile?'<strong>Mitarbeitende</strong>':''}${days.map((d,i)=>
    `<button class="week-day${dateClass(d,today,i)}" data-day="${d}" aria-pressed="${d===day}" title="${dateLabel(d)}"><span>${abbreviated(d)}</span><b>${Number(d.slice(8))}</b></button>`).join('')}</div>`;
  const labels=dates.map(dateLabel);
  const people = staff.map(p=>{
    const assigned=events.filter(e=>e.staffIds.includes(p.id) && e.end>=first && e.start<=last);
    const unfiltered=all.filter(e=>e.staffIds.includes(p.id));
    const lanes=[];
    const bars=assigned.map(e=>{
      const start=e.start<first?first:e.start;
      const end=e.end>last?last:e.end;
      let row=lanes.findIndex(d=>d<start);
      if (row<0) row=lanes.length;
      lanes[row]=end;
      const style=`grid-column:${dates.indexOf(start)+2}/span ${dates.indexOf(end)-dates.indexOf(start)+1};grid-row:${row+1}`;
      return card(e,[p],collision(e,unfiltered,first,last),style,false,writable&&(!e.linked||canMoveDelivery),mobile);
    });
    const count=Math.max(lanes.length,1);
    const identity=`<div class="person-head" style="grid-row:1/span ${count}">${writable?`<button data-staff="${p.id}">${personLabel(p)}</button>`:personLabel(p)}</div>`;
    const cells=dates.map((d,i)=>{
      const style=`grid-column:${i+2};grid-row:1/span ${count}`;
      const hidden=unfiltered.some(e=>onDay(e,d)&&!events.includes(e));
      const cls='day-slot'+dateClass(d,today,days.indexOf(d))+(hidden?' occupied':'');
      return writable&&p.active?`<button style="${style}" class="${cls}" data-add="${d}" data-for="${p.id}"
        aria-label="${esc(p.name)} · ${labels[i]} · ${uiText('Einsatz planen')}">${mobile&&!bars.length?(hidden?'<span>Belegt</span>':'<span>Frei</span>'):''}${icon('plus')}</button>`:
        `<div style="${style}" class="${cls}"></div>`;
    }).join('');
    return `<div class="week-row" data-row="${p.id}">${identity}${cells}${bars.join('')}</div>`;
  }).join('');
  return `<div class="week-grid">${header}${people||empty('Keine Mitarbeitenden in dieser Ansicht.')}</div>`;
}

export function monthView({days,day,today,events,people,writable,mobile,all}) {
  const rows=days.map(d=>events.filter(e=>onDay(e,d)));
  const details=(e,d)=>{
    const team=e.staffIds.map(id=>people.get(id));
    const clash=team.length && collision(e,all.filter(o=>o.staffIds.some(id=>e.staffIds.includes(id))),d,d);
    return card(e,team,clash,'',true);
  };
  const headings=days.slice(0,7).map(d=>`<strong>${abbreviated(d)}</strong>`).join('');
  const cells=days.map((d,i)=>{
    const entries=rows[i];
    const cls=dateClass(d,today,i)+(d.slice(0,7)!==day.slice(0,7)?' outside':'');
    const num=Number(d.slice(8));
    if (mobile) return `<button class="month-day${cls}" data-day="${d}" aria-pressed="${d===day}" aria-label="${dateLabel(d)} · ${entries.length}"><b>${num}</b><span>${entries.slice(0,4).map(e=>`<i style="--person:${people.get(e.staffIds[0])?.colour||'var(--unfilled)'}"></i>`).join('')}</span></button>`;
    return `<div class="month-day${cls}">${writable?`<button data-add="${d}" aria-label="${dateLabel(d)} · ${uiText('Termin planen')}"><b>${num}</b>${icon('plus')}</button>`:`<b>${num}</b>`}${entries.map(e=>details(e,d)).join('')}</div>`;
  }).join('');
  const agenda=mobile?`<div class="agenda"><strong>${dateLabel(day)}</strong>${events.filter(e=>onDay(e,day)).map(e=>details(e,day)).join('')||'<span>Keine Termine</span>'}${writable?`<button data-add="${day}">${icon('plus')}Termin planen</button>`:''}</div>`:'';
  return `<div class="month-grid">${headings}${cells}</div>${agenda}`;
}
export function legend(month) {
  return (month?fieldKinds:Object.keys(kinds)).map(key=>`<span>${icon(symbols[key])}${kinds[key]}</span>`).join('');
}
export const noTeam = writable=>empty('Noch keine Mitarbeitenden erfasst.',writable?'team':'','Mitarbeiter hinzufügen');
