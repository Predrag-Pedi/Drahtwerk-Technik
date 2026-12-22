import {weekday,validDay,occurs,isAway,durationDays} from './planning-model.mjs';

const fail=message=>{throw Object.assign(Error(message),{status:400});};
const time=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
export const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const hours=n=>Number((n/60).toFixed(2))+' h';
export const defaultShift=()=>({from:'07:30',pause:'12:00',resume:'13:00',to:'16:30'});
export const defaultWeek=()=>Array.from({length:7},(_,i)=>i<5?defaultShift():null);
export const netMinutes=s=>s?minutes(s.to)-minutes(s.from)-(s.pause?minutes(s.resume)-minutes(s.pause):0):0;
export const weekTotal=week=>week.reduce((n,s)=>n+netMinutes(s),0);
export function validateWeek(week) {
  if(!Array.isArray(week)||week.length!==7||!week.some(Boolean)) fail('Mindestens einen Arbeitstag wählen.');
  return week.map(s=>{
    if(s===null) return null;
    if(!s||!time(s.from)||!time(s.to)||s.from>=s.to||
      ((s.pause||s.resume)&&(!time(s.pause)||!time(s.resume)||s.from>=s.pause||s.pause>=s.resume||s.resume>=s.to)))
      fail('Arbeitsbeginn, Pause und Arbeitsende prüfen.');
    return {from:s.from,to:s.to,pause:s.pause||'',resume:s.resume||''};
  });
}
// Keep individual shift starts and breaks. Allocate the requested total to the minute.
export function distribute(week,total) {
  const count=week.filter(Boolean).length;
  if(!count||!Number.isSafeInteger(total)||total<count)fail('Wochenstunden prüfen.');
  let extra=total%count;
  return validateWeek(week.map(s=>{
    if(!s)return null;
    const to=minutes(s.from)+Math.floor(total/count)+(extra>0?1:0)+(s.pause?minutes(s.resume)-minutes(s.pause):0);
    if(extra>0)extra--;
    return {...s,to:clock(to)};
  }));
}

export function validateYear(value) {
  const year=value?.year;
  if(!Number.isInteger(year)||year<1000||year>9998||!Array.isArray(value.days)||value.days.length>366)
    fail('Feiertagsjahr prüfen.');
  const region=value.region||'',name=value.name||'';
  if(typeof region!=='string'||(region&&!/^CH-[A-Z]{2}(?:-[A-ZÄÖÜ0-9]+)*$/.test(region))||region.length>60||
     typeof name!=='string'||name.length>220)fail('Region prüfen.');
  const dates=new Set();
  const days=value.days.map(d=>{
    if(!validDay(d?.date)||Number(d.date.slice(0,4))!==year||typeof d.label!=='string'||!d.label.trim()||
       d.label.length>120||!['full','am','pm'].includes(d.part)) fail('Datum und Bezeichnung der Feiertage prüfen.');
    if(dates.has(d.date))fail('Ein Feiertag ist doppelt erfasst.');
    dates.add(d.date);
    return {date:d.date,label:d.label.trim(),part:d.part};
  }).sort((a,b)=>a.date.localeCompare(b.date));
  return {year,region,name:name.trim(),days};
}
export function calendarOf(state) {
  const week=state.schedule?.week||defaultWeek();
  return {week,holidays:new Map((state.years||[]).flatMap(y=>y.days.map(d=>[d.date,d])))};
}
function parts(s) {
  if(!s)return [];
  if(s.pause)return [[minutes(s.from),minutes(s.pause)],[minutes(s.resume),minutes(s.to)]];
  const middle=minutes(s.from)+Math.floor(netMinutes(s)/2);
  return [[minutes(s.from),middle],[middle,minutes(s.to)]];
}
export function publicEvents(calendar,staffIds) {
  const list=[];
  for(const {date,label,part} of calendar.holidays.values()) {
    const s=calendar.week[weekday(date)],ranges=parts(s);
    const from=part==='pm'?clock(ranges[1]?.[0]??720):'';
    const to=part==='am'?clock(ranges[0]?.[1]??720):'';
    list.push({id:'public-'+date,kind:'publicDay',title:label,orderId:'',project:'',number:'',location:'',notes:'',
      start:date,end:date,from,to,part,staffIds});
  }
  return list;
}
function intersect([a,b],[c,d]) {return [Math.max(a,c),Math.min(b,d)];}
const length=([start,end])=>Math.max(0,end-start);
const span=e=>[e.from?minutes(e.from):0,e.to?minutes(e.to):1440];
function mergedLength(ranges) {
  let sum=0,until=0;
  for (const [a,b] of ranges.filter(r=>length(r)>0).sort((a,b)=>a[0]-b[0])) {
    sum+=Math.max(0,b-Math.max(a,until));
    until=Math.max(until,b);
  }
  return sum;
}
export function jobMinutes(event,shift,week) {
  // Explicit time spans include overtime. Only the unpaid portion of a break is removed.
  if(event.from&&event.to) return length(span(event))-(shift?.pause?
    length(intersect(span(event),[minutes(shift.pause),minutes(shift.resume)])):0);
  if(shift)return netMinutes(shift);
  // A deliberate single-day assignment on a rest day still consumes time.
  return event.start===event.end||event.weekdays?Math.round(weekTotal(week)/week.filter(Boolean).length):0;
}

// Count weekdays arithmetically even for long projects. One entry represents all assigned people.
export function weekdayCounts(event,holidays) {
  const counts=Array(7).fill(0);
  const n=durationDays(event),day=weekday(event.start);
  if(!Number.isFinite(n)||n<1||!validDay(event.start)||!validDay(event.end))return counts;
  for(let i=0;i<7;i++) {
    const w=(day+i)%7;
    if(!event.weekdays||event.weekdays.includes(w))
      counts[w]=Math.floor(n/7)+Number(i<n%7);
  }
  const omit=new Set(event.except||[]);
  if(event.skipHolidays)for(const d of holidays.values())if(d.part==='full')omit.add(d.date);
  for(const d of omit)if(d>=event.start&&d<=event.end&&event.weekdays?.includes(weekday(d)))
    counts[weekday(d)]--;
  return counts;
}
export function plannedMinutes(event,{week,holidays}) {
  if(isAway(event.kind)||!event.staffIds.length)return 0;
  return weekdayCounts(event,holidays).reduce((total,n,w)=>total+n*jobMinutes(event,week[w],week),0)*event.staffIds.length;
}

export function dailyLoad(events,date,calendar) {
  const shift=calendar.week[weekday(date)],intervals=parts(shift);
  const target=netMinutes(shift),holiday=calendar.holidays.get(date);
  const closed=holiday?intervals.filter((_,i)=>holiday.part==='full'||holiday.part===(i?'pm':'am')):[];
  const unavailable=[...closed];
  let planned=0;
  for (const e of events) {
    if(!occurs(e,date,calendar.holidays)) continue;
    if(isAway(e.kind)) {
      if(e.kind!=='publicDay')for(const r of intervals)unavailable.push(intersect(r,span(e)));
    } else planned+=jobMinutes(e,shift,calendar.week);
  }
  const lost=mergedLength(unavailable),publicTime=mergedLength(closed);
  return {target,publicTime,absent:lost-publicTime,available:target-lost,planned,remaining:target-lost-planned};
}
const zero=()=>({target:0,publicTime:0,absent:0,available:0,planned:0,remaining:0});
function add(sum,item){for(const key of Object.keys(sum))sum[key]+=item[key];}
export function weekLoad(staff,events,days,calendar) {
  const totals=zero(),people=new Map();
  let overloaded=0;
  const inWeek=events.filter(e=>e.end>=days[0]&&e.start<=days.at(-1));
  for(const p of staff) {
    const mine=inWeek.filter(e=>e.staffIds.includes(p.id)),sum=zero();
    const dates=new Map();
    for(const date of days) {
      const load=p.lastDay&&date>p.lastDay?zero():dailyLoad(mine,date,calendar);
      dates.set(date,load);
      add(sum,load);
      if(load.remaining<0)overloaded++;
    }
    add(totals,sum);
    people.set(p.id,{...sum,dates});
  }
  return {...totals,people,overloaded};
}

export function suggestions(dates,region) {
  if (!region)return [];
  const result=new Map();
  for (const item of dates) {
    const matched=item.codes.filter(code=>code===region||region.startsWith(code+'-'));
    if(!item.all&&!matched.length)continue;
    const score=Math.max(0,...matched.map(code=>code.length));
    if(!result.has(item.date)||result.get(item.date).score<score)
      result.set(item.date,{date:item.date,label:item.label,part:item.part,optional:item.optional,score});
  }
  return [...result.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
