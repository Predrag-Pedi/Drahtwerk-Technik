import {overlaps,isAway,occurs,validColour,addDays,availableOn,movableWeek,firstOccurrence} from './planning-model.mjs';

const invalid=message=>{throw Object.assign(Error(message),{status:400});};
const label=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f]/.test(v)?v.trim():invalid('Ungültiger Text.');
export function validateResources(data) {
  const result={};
  for(const key of ['groups','statuses','vehicles']) {
    const list=data?.[key];
    if(!Array.isArray(list)||list.length>300)invalid('Liste prüfen.');
    const ids=new Set(),names=new Set();
    result[key]=list.map(item=>{
      const name=label(item?.name,80),id=label(item?.id,64);
      if(!name||!/^[a-zA-Z0-9_-]+$/.test(id)||ids.has(id))invalid('Name und Kennung prüfen.');
      ids.add(id);
      const row={id,name};
      if(key==='statuses') {
        if(!validColour(item.colour))invalid('Bitte eine Farbe auswählen.');
        row.colour=item.colour;
        row.done=item.done===true;
      }
      if(key==='vehicles') {
        row.plate=label(item.plate,30);
        row.purpose=label(item.purpose??'',120);
        if(!row.plate)invalid('Kennzeichen eingeben.');
        row.retired=item.retired===true;
      }
      const unique=(row.plate||name).toLowerCase().replace(/\s+/g,'');
      if(names.has(unique))invalid('Name oder Kennzeichen bereits vorhanden.');
      names.add(unique);
      return row;
    });
  }
  return result;
}
export const vehicleConflict=(event,others,holidays)=>event.vehicleId&&others.find(e=>
  e.id!==event.id&&e.vehicleId===event.vehicleId&&overlaps(event,e,holidays));

export const plantConflict=(event,others,holidays)=>event.kind==='delivery'&&event.plantId&&others.find(other=>
  other.id!==event.id&&other.kind==='delivery'&&other.orderId===event.orderId&&
  other.plantId===event.plantId&&firstOccurrence(event,holidays,other));

// Compare only the same installation. An order-wide check also covers a partial delivery.
export function deliveryHints(event,events,tracked=false,holidays) {
  if(event.kind!=='delivery'||!event.orderId)return [];
  const same=events.filter(e=>e.kind==='work'&&e.orderId===event.orderId&&
    (!e.plantId||!event.plantId||e.plantId===event.plantId));
  const late=e=>{
    if(e.end<event.start||!event.start)return false;
    const start=e.to&&event.from&&e.to>event.from?event.start:addDays(event.start,1);
    return !!firstOccurrence(e,holidays,{start,end:e.end});
  };
  const hints=[];
  if(same.some(e=>e.activity==='test'&&late(e)))hints.push('Prüfung nach der Lieferung');
  else if((tracked||same.some(e=>e.activity))&&!same.some(e=>e.activity==='test'))hints.push('Keine Prüfung eingeplant');
  if(same.some(e=>['build','wiring'].includes(e.activity)&&late(e)))hints.push('Fertigung nach der Lieferung');
  return hints;
}

// Keep a shared appointment together. A single person's work can be split off.
export function transfer(event,fromId,toId,range,mode) {
  if(!event.staffIds.includes(fromId)||!toId||isAway(event.kind)||event.weekdays&&!movableWeek(event))
    invalid('Mitarbeiterauswahl prüfen.');
  if(fromId!==toId&&event.staffIds.includes(toId))invalid('Bereits zugeteilt.');
  if(mode==='add')return {...event,staffIds:[...new Set([...event.staffIds,toId])]};
  if(mode==='copy') {
    const copy={...event,...range,linked:false,staffIds:[toId]};
    for(const key of ['id','revision','vehicleId','statusId'])delete copy[key];
    return copy;
  }
  if(mode!=='move')invalid('Ungültige Auswahl.');
  const split=event.kind==='work'&&event.staffIds.length>1&&range.start!==event.start;
  return {...event,...range,staffIds:split?[toId]:event.staffIds.map(id=>id===fromId?toId:id)};
}

// Copy just the visible project work. Never duplicate absences, school or a delivery.
// Clip spans at both week boundaries and respect the source and target calendars.
export function weekCopies(sources,staff,monday,target,calendar) {
  const result=[],byId=new Map(staff.map(p=>[p.id,p]));

  for(const source of sources) {
    if(source.kind!=='work')continue;
    const staffIds=source.staffIds.filter(id=>byId.has(id));
    if(!staffIds.length)continue;
    const chunks=new Map();
    for(let i=0;i<7;i++) {
      const date=addDays(monday,i),dest=addDays(target,i);
      if(!occurs(source,date,calendar.holidays)||calendar.holidays.get(date)?.part==='full'||calendar.holidays.get(dest)?.part==='full')continue;
      const ids=staffIds.filter(id=>{
        const p=byId.get(id);
        return availableOn(p,dest)&&(source.from||!!(p.week||calendar.week)[i]);
      });
      if(!ids.length)continue;
      const key=ids.join(','),last=chunks.get(key);
      if(last&&addDays(last.end,1)===dest) {last.end=dest;continue;}
      const v={...source,start:dest,end:dest,staffIds:ids};
      for(const k of ['id','revision','weekdays','skipHolidays','except'])delete v[k];
      chunks.set(key,v);
      result.push(v);
    }
  }
  return result;
}
