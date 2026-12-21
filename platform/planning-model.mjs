// Calendar dates are Swiss civil days. UTC arithmetic keeps DST out of week boundaries.
export const kinds = {work:'Projektarbeit', delivery:'Lieferung', assembly:'Montage', conversion:'Umbau', away:'Abwesenheit'};
export const fieldKinds = ['delivery','assembly','conversion'];
export const colours = ['#2563eb','#008473','#8b50ce','#c65712','#be3674','#057cae','#56841c','#ae4343','#506384','#714738'];
const dayMs = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0,10);
export const validDay = day => typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) && iso(day)===day;
export const addDays = (day,n) => iso(Date.parse(day)+n*dayMs);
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

export function validateStaff(value) {
  const name = field(value.name,100);
  if (!name) invalid('Bitte einen Namen eingeben.');
  if (!colours.includes(value.colour)) invalid('Bitte eine Farbe auswählen.');
  if (typeof value.active!=='boolean') invalid('Ungültiger Mitarbeiterstatus.');
  return {name, role:field(value.role,80), colour:value.colour, active:value.active};
}
function invalid(message) { throw Object.assign(Error(message),{status:400}); }
function field(value='',limit=150) {
  if (typeof value!=='string' || value.length>limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) invalid('Ungültiger Text.');
  return value.trim();
}
export function validateBooking(value,staff,previous) {
  const {kind,start,end,from='',to='',staffIds,linked=false} = value;
  const orderId = field(value.orderId,200);
  const title = field(value.title);
  if (!Object.hasOwn(kinds,kind) || typeof linked!=='boolean') invalid('Ungültige Einsatzart.');
  if (linked && (!orderId || kind!=='delivery' || start!==end)) invalid('Lieferdatum des Auftrags prüfen.');
  if (!title && !orderId) invalid('Auftrag auswählen oder Bezeichnung eingeben.');
  if (!validDay(start) || !validDay(end) || end<start || start<'1000-01-01' || end>'9998-12-31') invalid('Zeitraum prüfen.');
  const time = t => typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if ((from!=='' || to!=='') && (!time(from) || !time(to) || from>=to)) invalid('Die Endzeit muss nach der Startzeit liegen.');
  if (!Array.isArray(staffIds) || staffIds.length!==new Set(staffIds).size ||
      staffIds.some(id=>!staff.some(p=>p.id===id && (p.active || previous?.staffIds.includes(id))))) invalid('Mitarbeiterauswahl prüfen.');
  if (!staffIds.length && !fieldKinds.includes(kind)) invalid('Mindestens eine Person auswählen.');
  if (kind==='away' && orderId) invalid('Abwesenheiten haben keinen Auftrag.');
  return {kind,title,orderId,linked,start,end,from,to,staffIds,location:field(value.location,200),notes:field(value.notes,2000)};
}

// A time range applies on each selected date. Adjacent shifts do not overlap.
export function overlaps(a,b) {
  return a.start<=b.end && b.start<=a.end && (a.from||'00:00')<(b.to||'24:00') && (b.from||'00:00')<(a.to||'24:00');
}
export function conflicts(booking,events) {
  return events.filter(other=>other.id!==booking.id && overlaps(booking,other) &&
    booking.staffIds.some(id=>other.staffIds.includes(id)));
}
