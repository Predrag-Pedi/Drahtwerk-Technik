import {icon} from './tool-icons.mjs';
import {kinds,fieldKinds,overlaps,weekNumber,darkInk,isAway} from './planning-model.mjs';
import {hours} from './planning-hours.mjs';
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
export const times = e => e.part==='pm'?uiText('Nachmittag'):e.part==='am'?uiText('Vormittag'):e.from ? e.from+'–'+e.to : '';
const labels={...kinds,publicDay:'Feiertag'};
const symbols = {publicDay:'holiday',work:'orders',delivery:'truck',assembly:'rail',conversion:'dims',away:'calendar',holiday:'holiday'};
const initials = p=>p.name.split(/\s+/).slice(0,2).map(x=>/^\d+$/.test(x)?x.slice(-1):x[0]).join('').toUpperCase();
export const avatar = p=>`<span class="avatar" style="--person:${p.colour};--ink:${darkInk(p.colour)?'#000':'#fff'}" translate="no">${esc(initials(p))}</span>`;
export const personLabel = p=>avatar(p)+`<span class="person-label"><strong translate="no">${esc(p.name)}</strong>${p.role?`<small translate="no">${esc(p.role)}</small>`:''}${!p.active?'<small>Inaktiv</small>':''}</span>`;
const dateClass = (day,today,i,calendar)=> (day===today?' is-today':'')+(!calendar.week[i%7]?' weekend':'');
const abbreviated = day=>fmt(day,{weekday:'short'}).replace(/\.$/,'');
const dateLabel = day=>fmt(day,{weekday:'long',day:'numeric',month:'long'});
const rangeLabel = e=>fmt(e.start)+(e.start===e.end?'':' – '+fmt(e.end));
const longTitle = (e,people)=>[uiText(labels[e.kind]),rangeLabel(e),times(e),e.title!==kinds[e.kind]?e.title:'',orderName(e),e.location,people.map(p=>p.name).join(', ')].filter(Boolean).join(' · ');
const alert = '<span class="clash" title="Doppelbelegung" aria-label="Doppelbelegung">!</span>';
const collision = (e,others,first,last)=>others.some(o=>o.id!==e.id && !(isAway(e.kind)&&isAway(o.kind)&&(e.kind==='publicDay'||o.kind==='publicDay')) && o.end>=first && o.start<=last && overlaps(e,o));

export function periodLabel(days,day,month) {
  if (month) return fmt(day,{month:'long',year:'numeric'});
  const start=days[0], end=days[6];
  const a=start.slice(0,7)===end.slice(0,7) ? start.slice(8)+'.' : fmt(start);
  return `<b><span>KW</span> ${weekNumber(start)}</b><span translate="no">${a} – ${fmt(end,{day:'numeric',month:'short',year:'numeric'})}</span>`;
}

function card(e,people,clash,style='',compact=false,adjustable=false,mobile=false) {
  const name = title(e), label = labels[e.kind], colour=people[0]?.colour||'var(--unfilled)';
  const time=compact?e.from:times(e);
  const showDates=!compact&&!time&&(isAway(e.kind)&&name===label||mobile&&e.start!==e.end&&e.kind==='work');
  const heading=showDates?rangeLabel(e):time;
  const sub=compact ? people.map(p=>p.name).join(', ') : (e.number!==name?e.number:'');
  const grips=adjustable&&!e.linked?'<span aria-hidden="true" class="grip" data-edge="start"></span><span aria-hidden="true" class="grip" data-edge="end"></span>':'';
  const ink=people.length&&darkInk(colour)?' bright':'';
  return `<button type="button" class="booking${ink} kind-${e.kind}${compact?' compact':''}${people.length?'':' vacant'}"
    ${adjustable?'data-adjustable':''} ${e.kind==='publicDay'?`data-public="${e.start}"`:`data-event="${esc(e.id)}"`} style="--person:${colour};${style}" title="${esc(longTitle(e,people))}">
    <span class="booking-top">${icon(symbols[e.kind]||'calendar')}${e.weekdays?'<span class="is-repeat" aria-label="Serie">↻</span>':''}<span>${heading?esc(heading)+' ':''}${!compact && heading?'':`<span>${label}</span>`}</span>${clash?alert:''}</span>
    <strong ${!isAway(e.kind)||e.title!==label?'translate="no"':''}>${esc(name)}</strong>${grips}
    ${sub?`<small translate="no">${esc(sub)}</small>`:compact&&!people.length?'<small>Ohne Zuteilung</small>':''}
  </button>`;
}

function empty(text,action,label) {
  return `<div class="plan-empty">${icon('calendar')}<strong>${text}</strong>${action?`<button class="primary" data-${action}>${label}</button>`:''}</div>`;
}

// One bar per assignment. Give overlapping date ranges separate lanes even for
// morning/afternoon shifts, but only flag a conflict when the times also overlap.
export function weekView({days,day,today,staff,events,writable,mobile,all,canMoveDelivery,load,calendar}) {
  const dates = mobile?[day]:days, last=dates.at(-1), first=dates[0];
  const header=`<div class="week-heading">${!mobile?'<strong>Mitarbeitende</strong>':''}${days.map((d,i)=>
    `<button class="week-day${dateClass(d,today,i,calendar)}" data-day="${d}" aria-pressed="${d===day}" title="${dateLabel(d)}"><span>${abbreviated(d)}</span><b>${Number(d.slice(8))}</b></button>`).join('')}</div>`;
  const dateLabels=dates.map(dateLabel);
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
      return card(e,[p],collision(e,unfiltered,first,last),style,false,writable&&!e.weekdays&&e.kind!=='publicDay'&&(!e.linked||canMoveDelivery),mobile);
    });
    const count=Math.max(lanes.length,1);
    const loadRow=load.people.get(p.id);
    const cost=loadRow?`<small class="person-hours${loadRow.remaining<0?' over-limit':''}">${hours(loadRow.planned)} / ${hours(loadRow.available)}</small>`:'';
    const label=avatar(p)+`<span class="person-label"><strong translate="no">${esc(p.name)}</strong>${cost}${!p.active?'<small>Inaktiv</small>':''}</span>`;
    const identity=`<div class="person-head" title="${esc([p.name,p.role].filter(Boolean).join(' · '))}" style="grid-row:1/span ${count}">${writable?`<button data-staff="${p.id}">${label}</button>`:label}</div>`;
    const cells=dates.map((d,i)=>{
      const style=`grid-column:${i+2};grid-row:1/span ${count}`;
      const hidden=unfiltered.some(e=>onDay(e,d)&&!events.includes(e));
      const booked=loadRow?.dates.get(d);
      const cls='day-slot'+(d===today?' is-today':'')+(!calendar.week[days.indexOf(d)]?' weekend':'')+
        (hidden?' occupied':'')+(booked?.remaining<0?' over-day':'')+(unfiltered.some(e=>onDay(e,d))?' has-booking':'');
      return writable&&p.active?`<button style="${style}" class="${cls}" data-add="${d}" data-for="${p.id}"
        aria-label="${esc(p.name)} · ${dateLabels[i]} · ${uiText('Einsatz planen')}">${mobile&&!bars.length?(hidden?'<span>Belegt</span>':'<span>Frei</span>'):''}${icon('plus')}</button>`:
        `<div style="${style}" class="${cls}"></div>`;
    }).join('');
    return `<div class="week-row" data-row="${p.id}">${identity}${cells}${bars.join('')}</div>`;
  }).join('');
  return `<div class="week-grid">${header}${people||empty('Keine Mitarbeitenden in dieser Ansicht.')}</div>`;
}

export function monthView({days,day,today,events,people,writable,mobile,all,calendar}) {
  const rows=days.map(d=>events.filter(e=>onDay(e,d)));
  const details=(e,d)=>{
    const team=e.staffIds.map(id=>people.get(id));
    const clash=team.length && collision(e,all.filter(o=>o.staffIds.some(id=>e.staffIds.includes(id))),d,d);
    return card(e,team,clash,'',true);
  };
  const headings=days.slice(0,7).map(d=>`<strong>${abbreviated(d)}</strong>`).join('');
  const cells=days.map((d,i)=>{
    const entries=rows[i];
    const cls=dateClass(d,today,i,calendar)+(d.slice(0,7)!==day.slice(0,7)?' outside':'');
    const num=Number(d.slice(8)),holiday=calendar.holidays.get(d);
    if (mobile) return `<button class="month-day${cls}" data-day="${d}" aria-pressed="${d===day}" aria-label="${dateLabel(d)} · ${entries.length}"><b>${num}</b>${holiday?'<i class="public-mark"></i>':''}<span>${entries.slice(0,4).map(e=>`<i style="--person:${people.get(e.staffIds[0])?.colour||'var(--unfilled)'}"></i>`).join('')}</span></button>`;
    return `<div class="month-day${cls}">${writable?`<button data-add="${d}" aria-label="${dateLabel(d)} · ${uiText('Termin planen')}"><b>${num}</b>${icon('plus')}</button>`:`<b>${num}</b>`}${holiday?`<small class="public-label" translate="no">${esc(holiday.label)}</small>`:''}${entries.map(e=>details(e,d)).join('')}</div>`;
  }).join('');
  const agenda=mobile?`<div class="agenda"><strong>${dateLabel(day)}</strong>${calendar.holidays.has(day)?`<small class="public-label" translate="no">${esc(calendar.holidays.get(day).label)}</small>`:''}${events.filter(e=>onDay(e,day)).map(e=>details(e,day)).join('')||'<span>Keine Termine</span>'}${writable?`<button data-add="${day}">${icon('plus')}Termin planen</button>`:''}</div>`:'';
  return `<div class="month-grid">${headings}${cells}</div>${agenda}`;
}
export function legend(month) {
  return (month?fieldKinds:['work',...fieldKinds,'holiday','away','publicDay']).map(key=>`<span>${icon(symbols[key])}${labels[key]}</span>`).join('');
}
export const noTeam = writable=>empty('Noch keine Mitarbeitenden erfasst.',writable?'team':'','Mitarbeiter hinzufügen');

export function capacityView(load,people,days,opened,standard) {
  const stat=(name,n,warning=false)=>`<span class="capacity-stat${warning?' over-limit':''}"><span>${name}</span><b>${hours(n)}</b></span>`;
  const red=load.remaining<0;
  const used=load.available?Math.round(100*load.planned/load.available):load.planned?100:0;
  const entries=[...load.people].map(([id,sum])=>{
    const p=people.get(id);
    return `<tr><th translate="no">${esc(p.name)}</th>${days.map(d=>{
      const day=sum.dates.get(d);
      return `<td class="${day.remaining<0?'over-limit':''}">${hours(day.planned)}<small>${hours(day.available)}</small></td>`;
    }).join('')}<td class="${sum.remaining<0?'over-limit':''}"><b>${hours(sum.planned)}</b><small>${hours(sum.available)}</small></td></tr>`;
  }).join('');
  return `<details ${opened?'open':''}>
    <summary>
      <div class="capacity-title"><b>Wochenkapazität</b>${icon('down')}
        <div class="capacity-meter"><i style="width:${Math.min(100,used)}%" class="${red?'over':''}"></i></div>
      </div>
      ${standard?'<span class="capacity-default">Standardwoche (40 h)</span>':''}
      ${stat('Soll',load.target)}${stat('Feiertage',load.publicTime)}${stat('Absenzen',load.absent)}
      ${stat('Verfügbar',load.available)}${stat('Verplant',load.planned)}
      ${stat(red?'Überplant':'Frei',Math.abs(load.remaining),red)}
      ${load.overloaded?`<span class="over-notice"><b>${load.overloaded}×</b> <span>Tageslimit überschritten</span></span>`:''}
    </summary>
    <div class="capacity-details">
      <p>Oben stehen die verplanten Stunden, darunter die verfügbaren Stunden. Alle Einsätze der angezeigten Personen zählen mit.</p>
      <div class="capacity-scroll"><table><thead><tr><th>Mitarbeitende</th>${days.map(d=>`<th>${abbreviated(d)} ${+d.slice(8)}.</th>`).join('')}<th>Woche</th></tr></thead><tbody>${entries}</tbody></table></div>
    </div>
  </details>`;
}
