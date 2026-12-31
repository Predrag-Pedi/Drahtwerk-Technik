import {swissDay} from '../platform/model.mjs';
import {eligible,formatDocumentNumber,numberAreas,numberScope,scoped,validateNumberSetting} from '../platform/number-format.mjs';
import {fail,text} from './security.mjs';
import {checkLeaderNumbers,leadersFor} from './project-leaders.mjs';

const normal=value=>String(value??'').trim().toLowerCase();
function usedNumbers(db,company,kind){
 // Type and delivery numbers only exist as permanent reservations, never as manual order numbers.
 if(kind==='plant'||kind==='delivery')return new Set();
 const rows=kind==='offer'
  ? db.prepare("SELECT data FROM records WHERE company_id=? AND area='offers' AND id='offers'").get(company)
  : null;
 const offers=rows?JSON.parse(rows.data):[];
 if(!Array.isArray(offers))fail(409,'Gespeicherte Offerten konnten nicht gelesen werden.');
 const numbers=kind==='offer'?offers.map(d=>d?.number):
  db.prepare("SELECT data ->> '$.number' AS number FROM records WHERE company_id=? AND area=?").all(company,numberAreas[kind]).map(r=>r.number);
 return new Set(numbers.map(normal));
}
function resolveLeader(db,company,setting,leaderId){
 if(setting.mode==='plain')return null;
 checkLeaderNumbers(db,company,setting);
 const leader=leadersFor(db,company).find(l=>l.id===leaderId);
 if(!eligible(setting,leader))fail(400,'Bitte einen aktiven Projektleiter mit den erforderlichen Nummern wählen.');
 return leader;
}
export function numberingService({db,clock,settings,write,atomic,body,json,requireArea,freshSession,manager}){
 const reserved=db.prepare('SELECT number FROM document_numbers WHERE company_id=? AND kind=? AND document_id=?');
 const occupied=db.prepare('SELECT 1 FROM document_numbers WHERE company_id=? AND kind=? AND number=? COLLATE NOCASE');
 const series=db.prepare('SELECT next FROM document_series WHERE company_id=? AND kind=? AND scope=?');
 function calculate(company,kind,setting,leader,count,source){
  const year=swissDay(new Date(clock())).slice(0,4),scope=numberScope(setting,year,leader);
  const start=scope?series.get(company,kind,scope)?.next??setting.next:setting.next;
  const used=usedNumbers(db,company,kind),results=[];
  let serial=start;
  if(source){
   const original=db.prepare('SELECT d.serial,n.number FROM number_details d JOIN document_numbers n USING(company_id,kind,document_id) WHERE d.company_id=? AND d.kind=? AND d.document_id=?').get(company,'offer',source.id);
   if(original&&original.number!==source.number)fail(409,'Die Offertennummer passt nicht zum gespeicherten Nummernkreis.');
   // Legacy offers have no allocation metadata. Only use an unambiguous terminal numeric block.
   const legacy=source.number.match(/(?:^|[ ./_-])(\d{1,10})$/);
   if(!original&&!legacy)fail(409,'Die Laufnummer dieser Offerte ist nicht eindeutig. Bitte die Übernahme in den Dokumentvorlagen ausschalten.');
   serial=original?.serial??Number(legacy[1]);
  }
  for(let attempt=0;attempt<100000&&results.length<count;attempt++,serial++){
   if(serial>9999999999||(setting.mode!=='plain'&&serial>=10**setting.digits))break;
   const number=formatDocumentNumber(setting,year,leader,serial);
   if(used.has(normal(number))||occupied.get(company,kind,number)){
    if(source)fail(409,'Diese Auftragsnummer ist bereits vergeben. Die Offerte wurde nicht umgewandelt.');
    continue;
   }
   results.push({number,serial});
  }
  return {scope,results,start};
 }

 // Caller owns the same transaction as the order, stock booking or reservation.
 function allocate(s,kind,id,leaderId,offer,autoReport=false){
  const company=s.company.id,prior=reserved.get(company,kind,id);
  if(prior)return prior.number;
  const config=settings(company).value,setting=config[kind];
  if(!setting.enabled){
   if(kind!=='report'||!autoReport)return null;
   // Legacy companies without a report series keep their date prefix. Allocate
   // centrally instead of guessing a random suffix in the browser.
   const day=swissDay(new Date(clock())).replaceAll('-','');
   const prefix='R-'+day+'-',scope='fallback:'+day,used=usedNumbers(db,company,kind);
   let serial=series.get(company,kind,scope)?.next||1,number;
   do{number=prefix+String(serial++).padStart(5,'0');}
   while(used.has(normal(number))||occupied.get(company,kind,number));
   db.prepare('INSERT INTO document_numbers(company_id,kind,number,document_id) VALUES (?,?,?,?)').run(company,kind,number,id);
   db.prepare('INSERT INTO document_series VALUES (?,?,?,?) ON CONFLICT(company_id,kind,scope) DO UPDATE SET next=excluded.next').run(company,kind,scope,serial);
   return number;
  }
  let leader=resolveLeader(db,company,setting,leaderId);
  if(setting.mode==='plain'&&leaderId&&['offer','order'].includes(kind)){
   leader=leadersFor(db,company).find(l=>l.id===leaderId);
   if(!leader)fail(400,'Projektleiter ist nicht mehr verfügbar. Bitte neu wählen.');
  }
  return assign(s,config,kind,[id],leader,setting.fromOffer?offer:null)[0];
 }
 // Only called for the freshly generated plant IDs inside the conversion transaction.
 function numberPlants(s,plants,leaderId){
  const config=settings(s.company.id).value;
  if(!config.plant.enabled)return;
  const leader=resolveLeader(db,s.company.id,config.plant,leaderId);
  const numbers=assign(s,config,'plant',plants.map(p=>p.id),leader);
  plants.forEach((plant,i)=>{plant.typeNumber=numbers[i];});
 }
 function assign(s,config,kind,ids,leader,source){
  const company=s.company.id,setting=config[kind];
  const {scope,results}=calculate(company,kind,setting,leader,ids.length,source);
  if(results.length!==ids.length)fail(409,'Nummernkreis ausgeschöpft. Bitte in den Dokumentvorlagen mehr Stellen wählen.');
  const reserve=db.prepare('INSERT INTO document_numbers(company_id,kind,number,document_id) VALUES (?,?,?,?)');
  const details=db.prepare('INSERT INTO number_details(company_id,kind,document_id,scope,serial,leader_id) VALUES (?,?,?,?,?,?)');
  results.forEach(({serial,number},i)=>{
   reserve.run(company,kind,number,ids[i]);
   details.run(company,kind,ids[i],scope,serial,leader?.id||null);
  });
  if(!setting.fromOffer){
   const next=results.at(-1).serial+1;
   if(scope)db.prepare('INSERT INTO document_series VALUES (?,?,?,?) ON CONFLICT(company_id,kind,scope) DO UPDATE SET next=excluded.next').run(company,kind,scope,next);
   else setting.next=next;
  }
  write(s,'documentSettings','settings',config);
  return results.map(r=>r.number);
 }
 async function handle({req,res,s,method,path}){
  const match=path.match(/^\/api\/company\/numbering\/(offer|order|customer|report|plant|delivery)(\/preview)?$/);
  if(!match)fail(404,'Unbekannter Nummernkreis.');
  const [,kind,preview]=match;
  const b=method==='POST'?await body(req,64000):null;
  const current=freshSession(req,s),company=current.company.id;
  const config=settings(company).value,setting=config[kind];
  if(preview&&method==='POST'){
   manager(current,kind);
   const draft=validateNumberSetting(kind,b.setting);
   const leader=resolveLeader(db,company,draft,b.leaderId);
   const {scope,results,start}=calculate(company,kind,draft,leader,draft.fromOffer?0:3);
   const last=db.prepare("SELECT n.number FROM document_numbers n LEFT JOIN number_details d USING(company_id,kind,document_id) WHERE n.company_id=? AND n.kind=? AND coalesce(d.scope,'')=? ORDER BY n.rowid DESC LIMIT 3").all(company,kind,scope).map(r=>r.number);
   return json(res,{last,next:results.map(r=>r.number),start});
  }
  requireArea(current,numberAreas[kind],true);
  if(method==='GET'){
   const required=(kind==='order'?[setting,config.plant]:[setting]).filter(v=>v.enabled&&v.mode!=='plain');
   const choose=required.length>0;
   const leaders=choose?leadersFor(db,company).filter(l=>required.every(v=>eligible(v,l))):
    ['offer','order'].includes(kind)?leadersFor(db,company):[];
   return json(res,{enabled:setting.enabled,choose,leaders,fromOffer:setting.fromOffer});
  }
  if(method==='POST'&&['report','customer'].includes(kind)){
   const id=text(b.id,100);
   if(!/^[a-zA-Z0-9_-]+$/.test(id))fail(400,'Ungültige ID.');
   json(res,atomic(()=>{
    if(db.prepare('SELECT 1 FROM records WHERE company_id=? AND area=? AND id=?').get(company,numberAreas[kind],id))fail(409,'Der Eintrag besteht bereits.');
    return {number:allocate(current,kind,id,b.leaderId)};
   }));return;
  }
  fail(405,'Methode nicht erlaubt.');
 }
 return {allocate,numberPlants,handle};
}

// Validate submitted numbers at the write boundary, including older browser tabs.
export function checkAssignedNumbers(db,company,area,id,value,old){
 const kind=area==='reports'?'report':area==='customers'?'customer':area==='offers'&&id==='offers'?'offer':null;
 if(!kind)return;
 const numbers=db.prepare('SELECT document_id,number FROM document_numbers WHERE company_id=? AND kind=?');
 const active=JSON.parse(db.prepare("SELECT data FROM records WHERE company_id=? AND area='documentSettings' AND id='settings'").get(company)?.data||'{}')[kind];
 if(kind==='offer'){
  if(!Array.isArray(value))return;
  const reserved=new Map(numbers.all(company,kind).map(r=>[r.document_id,r.number]));
  const existing=old?JSON.parse(old.data):[];
  const previous=new Set(Array.isArray(existing)?existing.map(o=>o?.id):[]);
  const seen=new Set();
  for(const d of value){
   if(!d||seen.has(d.id))fail(400,'Ungültige oder doppelte Offerten-ID.');
   seen.add(d.id);
   if(reserved.has(d.id)?reserved.get(d.id)!==d.number:active?.mode&&active.mode!=='plain'&&!previous.has(d.id))fail(409,'Die Offertennummer stimmt nicht mit der Vergabe überein.');
  }
 }else{
  const allocated=db.prepare('SELECT number FROM document_numbers WHERE company_id=? AND kind=? AND document_id=?').get(company,kind,id);
  if(allocated)value.numberAssigned=true;
  if(!allocated&&value.number&&(!old||JSON.parse(old.data).number!==value.number)&&
     db.prepare('SELECT 1 FROM document_numbers WHERE company_id=? AND kind=? AND number=? COLLATE NOCASE').get(company,kind,value.number))fail(409,'Diese Nummer ist bereits vergeben.');
  if(allocated?value.number!==allocated.number:!old&&active?.enabled)fail(409,'Die Nummer wird vom Betrieb vergeben. Bitte den Eintrag neu öffnen.');
 }
}
