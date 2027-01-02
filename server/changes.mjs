import {isDeepStrictEqual} from 'node:util';
import {fail} from './security.mjs';
import {queueOffers} from './bexio-queue.mjs';
import {enqueueFiling} from './filing-queue.mjs';
import {differences} from './change-details.mjs';
import {kinds,isAway} from '../platform/planning-model.mjs';
import {permissionLabels} from '../platform/model.mjs';

export const defaultDays=14;
export function noticeDays(value){
 if(!Number.isSafeInteger(value)||value<0||value>3650)fail(400,'Bitte eine gültige Anzeigedauer wählen.');
 return value;
}

const tools={...Object.fromEntries(Object.keys(permissionLabels).map(key=>[key,key])),catalog:'offers'};
const areas={cad:'cad',cadTemplates:'cad',orders:'orders',reports:'reports',customers:'customers',heat:'heat',heatTemplate:'heat',
 planningEvents:'planning',planningStaff:'planning',planningCalendar:'planning',
 inventoryItems:'inventory',inventoryOrders:'inventory',inventorySettings:'inventory'};

const title=v=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,100):'';
const stamp=v=>/^\d{4}-\d\d-\d\d$/.test(v)?v.split('-').reverse().join('.'):'';
function eventLabel(value) {
 const kind=value.kind==='vehicle'?'Fahrzeugreservation':isAway(value.kind)?'Abwesenheit':Object.hasOwn(kinds,value.kind)?kinds[value.kind]:'Einsatz';
 return [kind,stamp(value.start)].filter(Boolean).join(' · ');
}

// All callers run after permission and revision checks in the same transaction
// as the actual write. Only the authenticated session supplies the author.
export function logChange(db,s,clock,tool,key,subject,details){
 if(!details.length)return;
 db.prepare('INSERT INTO tool_changes(company_id,tool,record_key,actor,changed_at,subject,details) VALUES (?,?,?,?,?,?,?)')
  .run(s.company.id,tool,key,s.user.id,clock(),title(subject),JSON.stringify(details));
}

export function recordChanges(db,s,clock,area,id,raw,value,restoredId){
 const before=raw==null?undefined:JSON.parse(raw);
 const emit=(tool,key,subject,details)=>logChange(db,s,clock,tool,key,subject,details);
 function document(tool,key,subject,old,next,announceCreation=false){
  if(restoredId)return emit(tool,key,subject,[{field:subject,action:'restored'}]);
  if(old==null&&!announceCreation)return;
  const details=next==null?[{field:subject,action:'removed'}]:old==null?[{field:subject,action:'added'}]:differences(tool,old,next);
  emit(tool,key,subject,details);
 }
 if(area==='offers'){
  if(id==='offers'){
   // The API persists all offers in one row. Pair by ID, never by index
   // and never attribute the collection's last editor to every document.
   const offers=arr=>new Map((Array.isArray(arr)?arr:[]).filter(d=>typeof d?.id==='string'&&d.id).map(d=>[d.id,d]));
   const next=offers(value);
   if(restoredId)return document('offers',restoredId,title(next.get(restoredId)?.number)||'Offerte');
   for(const [key,old] of offers(before)){
    const current=next.get(key);
    if(isDeepStrictEqual(old,current))continue;
    document('offers',key,title(current?.number||old.number)||'Offerte',old,current);
   }
  }else if(id==='ownCatalog'||id==='catalog'){
   emit('catalog',id,'Artikelstamm',differences('catalog',{items:before||[]},{items:value||[]}));
  }
  return;
 }
 if(!Object.hasOwn(areas,area))return;
 const tool=areas[area],row=value||before||{};
 const subjects={
  planningCalendar:id==='resources'?'Gruppen, Status und Fahrzeuge':id==='week'?'Arbeitszeiten':'Feiertage '+(row.year||''),
  planningStaff:title(row.name)||'Team',planningEvents:eventLabel(row),inventorySettings:'Lagereinstellungen',
  inventoryOrders:'Lagerauszug '+title(row.number),inventoryItems:title(row.article)||title(row.name),
  heatTemplate:'Berechnungsvorlage',
 };
 const subject=subjects[area]||title(row.number)||title(row.name)||title(row.title)||permissionLabels[tool];
 const grouped=tool==='planning'||tool==='inventory'||area==='heatTemplate'||area==='cadTemplates';
 document(tool,grouped?area+':'+id:id,subject,before,value,grouped);
}

// Use the same writer for orders (including changes from planning or stock),
// planning, inventory and generic records. No parallel client-side audit call.
export function saveTrackedRecord(db,s,clock,area,id,old,value,data,revision,restoredId){
 db.prepare(`INSERT INTO records VALUES (?,?,?,?,?,?,?) ON CONFLICT(company_id,area,id) DO UPDATE SET
    data=excluded.data,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
   .run(s.company.id,area,id,data,revision,s.user.id,new Date(clock()).toISOString());
 if(!s.support&&area==='offers'&&id==='offers')queueOffers(db,s.company.id,old?.data,value,clock());
 if(!s.support)enqueueFiling(db,s.company.id,area,id,old?.data,value);
 if(area!=='inventoryMovements'&&area!=='documentSettings')
  recordChanges(db,s,clock,area,id,old?.data,value,restoredId);
}

const pageSize=20;
export function changeHistory({db,s,method,url,requireArea,clock}){
 if(method!=='GET')fail(405,'Methode nicht erlaubt.');
 const params=url.searchParams,tool=params.get('tool'),key=params.get('id'),cursor=params.get('before');
 if(!Object.hasOwn(tools,tool))fail(404,'Unbekannter Bereich.');
 requireArea(s,tools[tool]);
 if(key!==null&&(!key||key.length>300)||cursor!==null&&(!/^[1-9]\d*$/.test(cursor)||!Number.isSafeInteger(Number(cursor))))fail(400,'Ungültige Auswahl.');
 const days=s.company.changeNoticeDays??defaultDays,now=clock();
 const conditions=['c.company_id=?','c.tool=?'],args=[s.company.id,tool];
 if(key!==null){conditions.push('c.record_key=?');args.push(key);}
 if(days){conditions.push('c.changed_at>?');args.push(now-days*86400000);}
 if(cursor!==null){conditions.push('c.id<?');args.push(Number(cursor));}
 const own=tool==='planning'&&s.permissions.planning==='own';
 if(own){
  // A personal login sees only appointments still assigned to that account.
  // No staff, team, holiday or previously assigned booking history is exposed.
  conditions.push(`EXISTS (SELECT 1 FROM records e JOIN json_each(e.data,'$.staffIds') a
   JOIN records p ON p.company_id=e.company_id AND p.area='planningStaff' AND p.id=a.value
   WHERE e.company_id=c.company_id AND e.area='planningEvents' AND c.record_key LIKE 'planningEvents:%'
   AND e.id=substr(c.record_key,length('planningEvents:')+1)
   AND p.data ->> '$.userId'=?)`);
  args.push(s.user.id);
 }
 const rows=db.prepare(`SELECT c.id,c.changed_at AS at,c.subject,c.details,
   CASE WHEN u.deleted_at IS NOT NULL THEN 'Entfernter Benutzer'
        WHEN u.role='developer' OR u.company_id=c.company_id THEN u.name ELSE 'Ehemaliger Benutzer' END AS author
   FROM tool_changes c LEFT JOIN users u ON u.id=c.actor
   WHERE ${conditions.join(' AND ')} ORDER BY c.id DESC LIMIT ?`).all(...args,pageSize+1);
 const more=rows.length>pageSize;
 if(more)rows.pop();
 for(const row of rows){
  row.details=JSON.parse(row.details);
  if(own){
   row.subject='Einsatz';
   row.details=row.details.map(({field,action})=>({field:action==='added'||action==='removed'?'Einsatz':field,action}));
  }
 }
 return {days,now,entries:rows,next:more?rows.at(-1).id:null};
}
