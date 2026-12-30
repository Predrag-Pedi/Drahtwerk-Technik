import {validateWeek} from './planning-shifts.mjs';
// Calendar dates are Swiss civil days. UTC arithmetic keeps DST out of week boundaries.
export const kinds = {work:'Projektarbeit', delivery:'Lieferung', assembly:'Montage', conversion:'Umbau', holiday:'Ferien', compensation:'Kompensation', school:'Berufsschule', military:'Militär', sick:'Krankheit', accident:'Unfall', training:'Weiterbildung', away:'Abwesenheit'};
export const vehicleUses={reservation:'Reservation',pickup:'Materialabholung',visit:'Baustellenbesuch',service:'Service',inspection:'MFK',tyres:'Reifenwechsel',block:'Gesperrt'};
export const fieldKinds = ['delivery','assembly','conversion'];
export const activities = {build:'Aufbau',wiring:'Verdrahtung',test:'Prüfen',delivery:'Lieferung',deliveryAssembly:'Lieferung & Montage'};
export const activityKind = key=>key==='delivery'||key==='deliveryAssembly'?'delivery':'work';
export const colours = [
  '#2563eb','#008473','#8b50ce','#c65712','#be3674','#057cae','#56841c','#ae4343','#506384','#714738',
  '#3447a7','#118245','#d144b4','#ba8000','#d02748','#089bb5','#82a528','#7644ed','#55646b','#dd783d'
];
export const isAway = kind => ['holiday','compensation','school','military','sick','accident','training','away','publicDay'].includes(kind);
export const validColour = value=>typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
export function nextColour(used) {
  const spare=colours.find(c=>!used.has(c));
  if (spare) return spare;
  // Continue around the hue circle when importing more than twenty accounts.
  for (let i=0; i<360;i++) {
    const hue=(i*137.508)%360;
    const rgb=[0,240,120].map(offset=>{
      const k=(hue+offset)%360/60;
      return Math.round(132-85*Math.max(-1,Math.min(k-1,3-k,1))).toString(16).padStart(2,'0');
    });
    const colour='#'+rgb.join('');
    if (!used.has(colour)) return colour;
  }
  return colours[used.size%colours.length];
}
export function darkInk(colour) {
  const channels=colour.slice(1).match(/../g).map(hex=>parseInt(hex,16)/255)
    .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722>0.179;
}
const dayMs = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0,10);
export const validDay = day => typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) && iso(day)===day;
export const addDays = (day,n) => iso(Date.parse(day)+n*dayMs);
export const durationDays = ({start,end})=>1+Math.round((Date.parse(end)-Date.parse(start))/dayMs);
// A work week created with the weekday shortcut is safe to move as a unit.
// Long-running series and recurring absences stay in the series editor.
export const movableWeek=e=>e.kind==='work'&&e.weekdays&&durationDays(e)<=7;
export function shiftBooking(event,edge,days) {
  let {start,end}=event;
  if (!Number.isInteger(days)||!['start','end','move'].includes(edge)||(event.linked&&edge!=='move')) return {start,end};
  const from=Date.parse(start), to=Date.parse(end), delta=days*dayMs;
  const min=Date.parse('1000-01-01'),max=Date.parse('9998-12-31');
  if (edge==='start') start=iso(Math.max(min,Math.min(to,from+delta)));
  else if (edge==='end') end=iso(Math.min(max,Math.max(from,to+delta)));
  else {
    const shift=Math.min(max-to,Math.max(min-from,delta));
    start=iso(from+shift);
    end=iso(to+shift);
    if(movableWeek(event)){
      const n=shift/dayMs;
      return {start,end,weekdays:event.weekdays.map(w=>((w+n)%7+7)%7).sort(),
        except:(event.except||[]).map(day=>addDays(day,n))};
    }
  }
  return {start,end};
}
export const monday = day => addDays(day,-((new Date(day).getUTCDay()+6)%7));
export function weekNumber(day) {
  const thursday = addDays(monday(day),3);
  const firstWeek = monday(thursday.slice(0,4)+'-01-04');
  return 1+Math.floor((Date.parse(thursday)-Date.parse(firstWeek))/(7*dayMs));
}
export function shiftMonth(day,n) {
  const date = new Date(day.slice(0,7)+'-01');
  return iso(date.setUTCMonth(date.getUTCMonth()+n));
}
export function calendarDays(day,month=false) {
  const from = monday(month ? day.slice(0,7)+'-01' : day);
  const until = month ? shiftMonth(day,1) : addDays(from,7);
  const weeks = Math.ceil((Date.parse(until)-Date.parse(from))/(7*dayMs));
  return Array.from({length:weeks*7},(_,i)=>addDays(from,i));
}

// A dated departure is inclusive. Older inactive records have no known end date.
export const availableOn = (p,day)=>(!p.firstDay||day>=p.firstDay)&&(p.lastDay ? day<=p.lastDay : p.active!==false);
export const beforeEntry=(event,firstDay)=>!!firstDay&&event.start<firstDay&&
  !!firstOccurrence(event,undefined,{start:event.start,end:addDays(firstDay,-1)});
export function afterDeparture(event,lastDay) {
  if (!lastDay||event.end<=lastDay) return false;
  return !!firstOccurrence(event,undefined,{start:addDays(lastDay,1),end:event.end});
}
export function validateStaff(value) {
  const name = field(value.name,160);
  if (!name) invalid('Bitte einen Namen eingeben.');
  if (!validColour(value.colour)) invalid('Bitte eine Farbe auswählen.');
  if (typeof value.active!=='boolean') invalid('Ungültiger Mitarbeiterstatus.');
  const lastDay=field(value.lastDay,10);
  if (lastDay && (!validDay(lastDay)||lastDay<'1000-01-01'||lastDay>'9998-12-31')) invalid('Letzten Arbeitstag prüfen.');
  const firstDay=field(value.firstDay,10),groupId=field(value.groupId,64);
  if(firstDay&&(!validDay(firstDay)||firstDay<'1000-01-01'||firstDay>'9998-12-31'||(!value.active&&lastDay&&lastDay<firstDay)))
    invalid('Eintritt und letzten Arbeitstag prüfen.');
  const week=value.week==null?null:validateWeek(value.week);
  return {...(groupId?{groupId}:{}),...(firstDay?{firstDay}:{}),...(week?{week}:{}),name, role:field(value.role,80), colour:value.colour.toLowerCase(), active:value.active, userId:field(value.userId,160),
    ...(!value.active&&lastDay?{lastDay}:{})};
}
function invalid(message) { throw Object.assign(Error(message),{status:400}); }
function field(value='',limit=150) {
  if (typeof value!=='string' || value.length>limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) invalid('Ungültiger Text.');
  return value.trim();
}
export function validateBooking(value,staff,previous,holidays=new Map()) {
  const {kind,start,end,from='',to='',staffIds,linked=false} = value;
  const orderId = field(value.orderId,200);
  const title = field(value.title)|| (isAway(kind)?kinds[kind]:'');
  if (typeof kind!=='string'||(kind!=='vehicle'&&!Object.hasOwn(kinds,kind)) || typeof linked!=='boolean') invalid('Ungültige Einsatzart.');
  const activity=field(value.activity,32);
  if (activity && (!Object.hasOwn(activities,activity)||activityKind(activity)!==kind)) invalid('Tätigkeit und Einsatzart prüfen.');
  if (linked && (!orderId || kind!=='delivery' || start!==end)) invalid('Lieferdatum des Auftrags prüfen.');
  if (kind!=='vehicle' && !title && !orderId && !activity) invalid('Auftrag auswählen oder Bezeichnung eingeben.');
  if (!validDay(start) || !validDay(end) || end<start || start<'1000-01-01' || end>'9998-12-31') invalid('Zeitraum prüfen.');
  const time = t => typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if ((from!=='' || to!=='') && (!time(from) || !time(to) || (from>=to&&(kind!=='vehicle'||start===end)))) invalid('Die Endzeit muss nach der Startzeit liegen.');
  if (!Array.isArray(staffIds) || staffIds.length!==new Set(staffIds).size ||
      staffIds.some(id=>!staff.some(p=>p.id===id && (p.active || p.lastDay || previous?.staffIds.includes(id))))) invalid('Mitarbeiterauswahl prüfen.');
  if (!staffIds.length && kind!=='vehicle' && !fieldKinds.includes(kind)) invalid('Mindestens eine Person auswählen.');
  if (isAway(kind) && orderId) invalid('Abwesenheiten haben keinen Auftrag.');
  const result={kind,title,orderId,linked,start,end,from,to,staffIds,location:field(value.location,200),notes:field(value.notes,2000)};
  if (activity) result.activity=activity;
  if(value.plantId) {
    if(!orderId)invalid('Anlage und Auftrag prüfen.');
    result.plantId=field(value.plantId,200);
  }
  for(const [key,limit] of Object.entries({statusId:64,vehicleId:64,contact:150,phone:60,arrival:5,equipment:300})) {
    const text=field(value[key],limit);
    if(text)result[key]=text;
  }
  for(const key of ['fieldCount','weight']) {
    const n=value[key];
    if(n===undefined||n==='')continue;
    if(!Number.isFinite(n)||n<=0||n>10000000||(key==='fieldCount'&&!Number.isInteger(n)))invalid('Felder und Gewicht prüfen.');
    result[key]=n;
  }
  if(kind==='vehicle'){
    if(!result.vehicleId||staffIds.length||orderId||value.weekdays!==undefined||
       typeof value.vehicleUse!=='string'||!Object.hasOwn(vehicleUses,value.vehicleUse))
      invalid('Fahrzeug und Reservationsart prüfen.');
    result.vehicleUse=value.vehicleUse;
  }
  if(!fieldKinds.includes(kind)&&((result.vehicleId&&kind!=='vehicle')||result.statusId||result.contact||result.phone||result.arrival||result.equipment||result.fieldCount||result.weight))
    invalid('Lieferdetails nur bei Ausseneinsätzen verwenden.');
  if(result.arrival&&(!time(result.arrival)||!from||result.arrival<from||result.arrival>to))invalid('Ankunft muss zwischen Abfahrt und Ende liegen.');
  if (value.weekdays!==undefined) {
    const days=value.weekdays, except=value.except??[];
    if (linked || !Array.isArray(days)||!days.length||days.length>7||days.some(d=>!Number.isInteger(d)||d<0||d>6)||
      new Set(days).size!==days.length) invalid('Bitte gültige Wochentage auswählen.');
    if (!Array.isArray(except)||except.some(d=>!validDay(d)||d<start||d>end)) invalid('Ausnahmen müssen im gewählten Zeitraum liegen.');
    Object.assign(result,{weekdays:[...days].sort(),except:[...new Set(except)].sort(),skipHolidays:value.skipHolidays!==false});
    if (!firstOccurrence(result,holidays)) invalid('Kein passender Tag im gewählten Zeitraum.');
  }
  if (staff.some(p=>staffIds.includes(p.id)&&beforeEntry(result,p.firstDay)))
    invalid('Der Einsatz liegt vor dem Eintritt einer ausgewählten Person.');
  if (staff.some(p=>p.lastDay&&staffIds.includes(p.id)&&afterDeparture(result,p.lastDay)))
    invalid('Der Einsatz liegt nach dem letzten Arbeitstag einer ausgewählten Person.');
  return result;
}

// A time range applies on each selected date. Adjacent shifts do not overlap.
export const weekday = day=>(new Date(day).getUTCDay()+6)%7;
export function occurs(e,day,holidays) {
  return e.start<=day&&day<=e.end&&(!e.weekdays||(e.weekdays.includes(weekday(day))&&
    !e.except?.includes(day)&&!(e.skipHolidays&&holidays?.get(day)?.part==='full')));
}
// Only look at the seven possible weekday offsets, then skip exceptional dates by week.
export function firstOccurrence(a,holidays,b=a) {
  const first=a.start>b.start?a.start:b.start,last=a.end<b.end?a.end:b.end;
  if (!validDay(first)||!validDay(last)||last<first) return;
  if (!a.weekdays&&!b.weekdays) return first;
  let result;
  for(let i=0;i<7;i++) {
    const day=addDays(first,i);
    if(day>last||result&&day>=result) break;
    const w=weekday(day);
    if(a.weekdays&&!a.weekdays.includes(w)||b.weekdays&&!b.weekdays.includes(w))continue;
    for(let d=day;d<=last&&(!result||d<result);) {
      if(occurs(a,d,holidays)&&occurs(b,d,holidays)){result=d;break;}
      if (Date.parse(last)-Date.parse(d)<7*dayMs) break;
      d=addDays(d,7);
    }
  }
  return result;
}
// A stand-alone fleet reservation runs continuously, including the nights.
// A delivery's departure and end, in contrast, apply on each booked day.
function duringReservation(a,b,holidays) {
  if(!a.start||!a.end||a.start>b.end||b.start>a.end)return false;
  if(b.kind==='vehicle')return a.start+(a.from||'00:00')<b.end+(b.to||'24:00')&&
    b.start+(b.from||'00:00')<a.end+(a.to||'24:00');
  const start=a.from&&b.to&&a.from>=b.to?addDays(a.start,1):a.start;
  const end=a.to&&a.to<=(b.from||'00:00')?addDays(a.end,-1):a.end;
  return !!firstOccurrence({start,end},holidays,b);
}
export function overlaps(a,b,holidays) {
  if(a.kind==='vehicle')return duringReservation(a,b,holidays);
  if(b.kind==='vehicle')return duringReservation(b,a,holidays);
  return a.start<=b.end && b.start<=a.end && (a.from||'00:00')<(b.to||'24:00') && (b.from||'00:00')<(a.to||'24:00')
    && (!a.weekdays&&!b.weekdays || !!firstOccurrence(a,holidays,b));
}
export function conflicts(booking,events,holidays) {
  return events.filter(other=>other.id!==booking.id && booking.staffIds.some(id=>other.staffIds.includes(id)) &&
    overlaps(booking,other,holidays));
}

// Restrict a recurring entry to its visible runs without changing the stored rule.
export function visibleRuns(events,days,holidays) {
  const runs=[];
  for(const event of events) {
    if(event.start>days.at(-1)||event.end<days[0]) continue;
    if(!event.weekdays){runs.push(event);continue;}
    let current;
    for(const day of days) {
      if(!occurs(event,day,holidays)){current=null;continue;}
      if(!current) {current={...event,start:day,end:day};runs.push(current);}
      else current.end=day;
    }
  }
  return runs;
}
