import {queueOrder} from './bexio-queue.mjs';
import {addProofFile,previousProofs,proofFiles} from './proof-files.mjs';
import {applySignatures,imageRequest,proofImages} from './proof-signing.mjs';
import {saveTrackedRecord} from './changes.mjs';
import {checkOrderTrips} from './planning-orders.mjs';
import {receiveMaterials} from '../platform/material-model.mjs';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {audit,saveObject} from './db.mjs';
import {validatedLayout,offerConditions,layoutDefaults} from '../platform/document-layout.mjs';
import {fail,text,rateLimit} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {swissDay} from '../platform/model.mjs';
import {validateOffer,totals} from '../offerten/core.mjs';
import {newProofs,proofKinds,proofsFor,validateProofs} from '../platform/proof-model.mjs';
import {validateOrderUpdate} from '../platform/document-model.mjs';
import {numberAreas,settingsWithDefaults,validateDocumentSettings} from '../platform/number-format.mjs';
import {deliveryService} from './deliveries.mjs';
import {numberingService} from './numbering.mjs';
import {checkLeaderNumbers,leadersFor} from './project-leaders.mjs';

export function documentsHandler({db,body,json,freshSession,requireArea,clock,inventory,planningView}){
 const record=(company,area,id)=>db.prepare('SELECT data,revision,updated_at FROM records WHERE company_id=? AND area=? AND id=?').get(company,area,id);
 const read=(company,area,id,fallback)=>{const r=record(company,area,id);return r?JSON.parse(r.data):fallback;};
 const settings=c=>({value:settingsWithDefaults(read(c,'documentSettings','settings',null)),revision:record(c,'documentSettings','settings')?.revision||0});
 function write(s,area,id,value){
  const old=record(s.company.id,area,id),data=JSON.stringify(value);
  if(companyStorageBytes(db,s.company.id)-(old?Buffer.byteLength(old.data):0)+Buffer.byteLength(data)>companyStorageLimit)fail(413,'Speichergrenze des Betriebs erreicht.');
  const revision=(old?.revision||0)+1;
  saveTrackedRecord(db,s,clock,area,id,old,value,data,revision);
  return {value,revision};
 }
 function atomic(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 const orders=c=>db.prepare("SELECT id,data,revision,updated_at FROM records WHERE company_id=? AND area='orders' ORDER BY updated_at DESC").all(c).map(r=>({id:r.id,value:JSON.parse(r.data),revision:r.revision,updatedAt:r.updated_at}));
 const allowed=(s,kind)=>s.permissions[numberAreas[kind]]==='write'||(kind==='offer'&&s.permissions.orders==='write');
 const reportLayout=s=>!s.plan?.modules?.includes('offers')&&allowed(s,'report');
 const manager=(s,kind)=>{
  const key=kind||Object.keys(numberAreas).find(k=>allowed(s,k));
  if(!['admin','developer'].includes(s.user.role)||!key||!allowed(s,key))fail(403,'Keine Berechtigung zum Verwalten dieser Dokumentvorlagen.');
  requireArea(s,key==='offer'&&s.permissions.orders==='write'?'orders':numberAreas[key],true);
 };
 const numbering=numberingService({db,clock,settings,write,atomic,body,json,requireArea,freshSession,manager});
 const deliveries=deliveryService({db,clock,body,json,requireArea,freshSession,record,write,atomic,numbering,planningView});
 // Allocate new customer/report numbers and write the document in one transaction.
 function saveRecord(current,area,id,b,old,save){
  if(!b.allocation)return atomic(save);
  if(old||!['customers','reports'].includes(area)||!b.value||typeof b.value!=='object'||b.value.number)fail(400,'Ungültige Nummernanforderung.');
  return atomic(()=>{
   const kind=area==='reports'?'report':'customer';
   const number=numbering.allocate(current,kind,id,b.allocation.leaderId,undefined,b.allocation.autoReport===true);
   if(!number)fail(409,'Nummernkreis wurde deaktiviert. Bitte neu öffnen.');
   b.value.number=number;
   return {...save(),number};
  });
 }
 function offerTemplate(s){
  const config=settings(s.company.id).value.offer;
  const roundToFive=!!db.prepare(`SELECT 1 FROM bexio_connections WHERE company_id=? AND secret IS NOT NULL
    AND json_extract(config,'$.rounding')='five'`).get(s.company.id);
  return {...config,roundToFive,closing:offerConditions(config.closing,s.company.profile?.documentLayout)};
 }
 async function handle({req,res,path,method,s}){
  if(path.startsWith('/api/company/numbering/'))return numbering.handle({req,res,path,method,s});
  if(path==='/api/company/document-settings'){
   if(method==='GET'){
    const info=settings(s.company.id);
    if(['admin','developer'].includes(s.user.role)){
     manager(s);
     info.editable=Object.keys(numberAreas).filter(k=>allowed(s,k));
     info.leaders=leadersFor(db,s.company.id);
     if(allowed(s,'offer')||reportLayout(s))info.layout=s.company.profile?.documentLayout||layoutDefaults();
    }else if(!['read','write'].includes(s.permissions.offers))requireArea(s,'orders');else requireArea(s,'offers');
    json(res,info);return;
   }
   if(method==='PUT'){
    manager(s);const b=await body(req,196608),current=freshSession(req,s);manager(current);
    json(res,atomic(()=>{
     const prior=settings(current.company.id);
     if(b.revision!==prior.revision)fail(409,'Vorlagen oder Nummernkreis wurden inzwischen geändert. Bitte neu laden.');
     const value=validateDocumentSettings(b.value,prior.value);
     for(const kind of Object.keys(numberAreas)){
      if(isDeepStrictEqual(value[kind],prior.value[kind]))continue;
      manager(current,kind);
      checkLeaderNumbers(db,current.company.id,value[kind]);
      if(value[kind].enabled&&value[kind].mode!=='plain'&&!leadersFor(db,current.company.id).some(l=>value[kind].mode==='leader'||l.costCenter)){
       fail(400,'Bitte zuerst unter Mitarbeitende einen aktiven Projektleiter mit den erforderlichen Nummern einrichten.');
      }
     }
     const result=write(current,'documentSettings','settings',value);
     if(b.layout!==undefined){
      manager(current,reportLayout(current)?'report':'offer');
      const layout=validatedLayout(b.layout);
      if(offerConditions(value.offer.closing,layout).length>10000)fail(400,'Vorlagentexte dürfen höchstens 10’000 Zeichen enthalten.');
      saveObject(db,'companies',{...current.company,profile:{...current.company.profile,documentLayout:layout}});
      result.layout=layout;
     }
     audit(db,current.user.id,current.company.id,'document.settings');return result;
    }));return;
   }
  }
  if(path==='/api/company/offer-number'&&method==='POST'){
   requireArea(s,'offers',true);const b=await body(req,8192),current=freshSession(req,s);requireArea(current,'offers',true);const id=text(b.id,100);if(!/^[a-zA-Z0-9_-]+$/.test(id))fail(400,'Ungültige Offerten-ID.');
   json(res,atomic(()=>({number:numbering.allocate(current,'offer',id,b.leaderId),template:offerTemplate(current)})));return;
  }
  if((path==='/api/company/orders/choices'||path==='/api/company/orders/cad-choices')&&method==='GET'){
   const cad=path.endsWith('/cad-choices');
   requireArea(s,'orders');requireArea(s,cad?'cad':'reports');
   // Keep prices, stock, internal notes and the offer snapshots out of the picker.
   const choices=db.prepare(`SELECT id, data ->> '$.number' AS number, data ->> '$.customer' AS customer,
     data ->> '$.project' AS project, data ->> '$.address' AS location, data ->> '$.recipientAddress' AS customerAddress,
     data ->> '$.customerNumber' AS customerNumber, data ->> '$.customerPhone' AS customerPhone,
     data ->> '$.customerEmail' AS customerEmail, data ->> '$.contact' AS contact, data ->> '$.status' AS status
     ${cad?`,(SELECT json_group_array(json_object('id',p.value->>'$.id','name',p.value->>'$.name',
      'typeNumber',p.value->>'$.typeNumber')) FROM json_each(records.data,'$.plants') p) AS plants`:''}
     FROM records WHERE company_id=? AND area='orders' ORDER BY updated_at DESC`).all(s.company.id);
   if(cad)for(const row of choices)row.plants=JSON.parse(row.plants);
   json(res,choices);return;
  }
  const links=path.match(/^\/api\/company\/orders\/([^/]+)\/links$/);
  if(links&&method==='GET'){
   requireArea(s,'orders');
   const company=s.company.id, order=read(company,'orders',links[1],null);
   if(!order)fail(404,'Auftrag nicht gefunden.');
   const result={};
   const canRead=area=>['read','write'].includes(s.permissions[area]);
   if(canRead('reports')){
    result.reports=db.prepare(`SELECT id, data ->> '$.number' AS number, data ->> '$.date' AS date,
      data ->> '$.status' AS status FROM records WHERE company_id=? AND area='reports'
      AND data ->> '$.orderId'=? ORDER BY date DESC, updated_at DESC`).all(company,links[1]);
   }
   // Only legacy drawings without an explicit assignment use the old number lookup.
   if(canRead('cad'))result.cad=db.prepare(`SELECT id, data ->> '$.name' AS title FROM records
    WHERE company_id=? AND area='cad' AND (data ->> '$.orderId'=? OR
     (json_type(data,'$.orderId') IS NULL AND trim(data ->> '$.order')=nullif(?,'')))
    ORDER BY updated_at DESC`).all(company,links[1],order.number?.trim()||'');
   if(canRead('heat'))result.heat=order.number?.trim()?db.prepare(`SELECT id, data ->> '$.title' AS title FROM records
    WHERE company_id=? AND area='heat' AND trim(data ->> '$.order')=? ORDER BY updated_at DESC`)
    .all(company,order.number.trim()):[];
   json(res,result);return;
  }
  if(path==='/api/company/orders'&&method==='GET'){requireArea(s,'orders');json(res,orders(s.company.id));return;}
  if(path==='/api/company/orders'&&method==='POST'){
   requireArea(s,'orders',true);requireArea(s,'offers',true);const b=await body(req,10*1024*1024),current=freshSession(req,s);requireArea(current,'orders',true);requireArea(current,'offers',true);
   const result=atomic(()=>{
    const sourceId=text(b.offerId,100),existing=db.prepare('SELECT order_id FROM order_sources WHERE company_id=? AND offer_id=?').get(current.company.id,sourceId);
    if(existing){const r=record(current.company.id,'orders',existing.order_id);if(!r)fail(409,'Dieser Auftrag ist im Papierkorb. Bitte zuerst wiederherstellen.');return {id:existing.order_id,value:JSON.parse(r.data),revision:r.revision,existing:true};}
    const source=read(current.company.id,'offers','offers',[]).find(d=>d.id===sourceId);
    if(!source)fail(404,'Offerte nicht gefunden. Bitte zuerst speichern.');
    if(source.status!=='approved')fail(409,'Nur eine genehmigte Offerte kann in einen Auftrag umgewandelt werden.');
    if(!isDeepStrictEqual(source,b.source))fail(409,'Die Offerte wurde inzwischen geändert. Bitte neu laden und prüfen.');
    let snapshot;try{snapshot=validateOffer(source);totals(snapshot);}catch(e){fail(400,e.message);}
    if(!snapshot.customer.trim()||!snapshot.number.trim()||!snapshot.plants.some(p=>p.parts.some(t=>t.items.some(i=>i.qty>0))))fail(400,'Kunde, Offertennummer und mindestens eine Position mit Menge ausfüllen.');
    const id=randomUUID(),config=settings(current.company.id).value.order;
    const value={...snapshot,id,documentType:'order',draft:true,status:'open',number:numbering.allocate(current,'order',id,b.leaderId,source),date:swissDay(new Date(clock())),validUntil:'',sourceOfferId:sourceId,sourceOfferNumber:source.number,sourceOfferDate:source.date,sourceOfferSnapshot:structuredClone(source),companyProfile:structuredClone(current.company.profile||{}),intro:config.intro,closing:source.closing||config.closing,deliveryDate:'',reference:'',internalNotes:'',createdAt:new Date(clock()).toISOString()};
    numbering.numberPlants(current,value.plants,b.leaderId);
    value.plantProofs=value.plants.map(plant=>newProofs(value,plant));
    value.inventory=inventory.bookOrder(current,value);
    const saved=write(current,'orders',id,value);db.prepare('INSERT INTO order_sources VALUES (?,?,?)').run(current.company.id,sourceId,id);
    if(!current.support)queueOrder(db,current.company.id,source,id,clock());
    audit(db,current.user.id,current.company.id,'order.created',id);return {id,...saved};
   });json(res,result,result.existing?200:201);return;
  }
  const delivery=path.match(/^\/api\/company\/(?:orders\/([^/]+)\/)?deliveries(?:\/([^/]+)(?:\/(pdf|print|sign))?)?$/);
  if(delivery)return deliveries({req,res,method,s,orderId:delivery[1],id:delivery[2],action:delivery[3]});
  const signing=path.match(/^\/api\/company\/orders\/signing(?:\/(signature|stamp|proposals\/[^/]+))?$/);
  if(signing){
   const [kind,employee]=signing[1]?.split('/')||[];
   return json(res,await imageRequest({db,s,req,method,kind,employee,body,freshSession,requireArea,atomic}));
  }
  const files=path.match(/^\/api\/company\/orders\/([^/]+)\/proof-files(?:\/([^/]+))?$/);
  if(files)return json(res,await proofFiles({db,s,req,method,id:files[1],file:files[2],record,body,freshSession,requireArea,atomic,clock}));
  const proofs=path.match(/^\/api\/company\/orders\/([^/]+)\/proofs(\/preview)?$/);
  if(proofs){
   const [,id,preview]=proofs;
   if(!preview&&method==='GET'){
    requireArea(s,'orders');
    const row=record(s.company.id,'orders',id);
    if(!row)fail(404,'Auftrag nicht gefunden.');
    return json(res,{revision:row.revision});
   }
   if(method!==(preview?'POST':'PATCH'))fail(405,'Methode nicht erlaubt.');
   requireArea(s,'orders',!preview);
   const b=await body(req,preview?4096:256*1024),current=freshSession(req,s);
   requireArea(current,'orders',!preview);
   const stored=()=>{
    const row=record(current.company.id,'orders',id);
    if(!row)fail(404,'Auftrag nicht gefunden.');
    const order=JSON.parse(row.data);
    const plant=order.plants.find(p=>p.id===b.plantId);
    if(!plant)fail(404,'Anlage nicht gefunden.');
    // Older clients and whole-order exports still require an exact order revision.
    if(b.plantRevision===undefined){
     if(row.revision!==b.revision)fail(409,'Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
    }else if(b.plantRevision!==(order.proofEdits?.[order.plants.indexOf(plant)]||0)){
     fail(409,'Die Nachweise dieser Anlage wurden inzwischen geändert. Bitte neu laden.');
    }
    return {order,plant};
   };
   if(preview){
    const {order,plant}=stored();
    if(![...proofKinds,'all'].includes(b.kind))fail(400,'Unbekannter Nachweis.');
    rateLimit(db,'doc-preview:'+current.user.id,90);
    const images=proofImages(db,current.company.id,order,plant);
    let output;
    try{
     const {proofPdf}=await import('./document-pdf.mjs');
     output=await proofPdf(order,plant,b.kind,images,b.print===true);
    }catch(error){
     if(['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_DLOPEN_FAILED'].includes(error.code)||error.message?.includes('native binding'))
      fail(503,'PDF-Dienst nicht installiert. Bitte die Serverinstallation prüfen.');
     fail(422,'PDF konnte nicht erstellt werden. Bitte Firmenlogo und Dokumentumfang prüfen.');
    }
    if(output.length>10*1024*1024&&b.print!==true)fail(413,'Das PDF ist grösser als 10 MB.');
    requireArea(freshSession(req,current),'orders');
    stored(); // Never return a superseded declaration after an asynchronous render.
    return json(res,b.print===true?{pages:output}:{pdf:output.toString('base64')});
   }
   const initial=stored(),before=proofsFor(initial.order,initial.plant);
   const value=validateProofs(b.value,initial.plant,swissDay(new Date(clock())));
   const archive=await previousProofs(db,current,initial.order,initial.plant,before,value,b);
   return json(res,atomic(()=>{
    const writer=freshSession(req,current);
    requireArea(writer,'orders',true);
    const {order,plant}=stored(),prior=proofsFor(order,plant);
    applySignatures(db,writer,clock,order,plant,prior,value,b);
    const index=order.plants.indexOf(plant);
    order.proofEdits=order.plants.map((_,i)=>(order.proofEdits?.[i]||0)+Number(i===index));
    if(archive.length||prior.versions)value.versions={...prior.versions};
    for(const file of archive){
     addProofFile(db,writer.company.id,id,plant.id,file);
     value.versions[file.kind]=file.version+1;
    }
    order.plantProofs=order.plants.map(p=>p.id===plant.id?value:proofsFor(order,p));
    const saved=write(current,'orders',id,order);
    audit(db,current.user.id,current.company.id,'order.proofsSaved',id);
    return {id,...saved};
   }));
  }
  const order=path.match(/^\/api\/company\/orders\/([^/]+)$/);
  if(order&&method==='PATCH'){
   requireArea(s,'orders',true);const b=await body(req,131072),current=freshSession(req,s);requireArea(current,'orders',true);
   json(res,atomic(()=>{const old=record(current.company.id,'orders',order[1]);if(!old)fail(404,'Auftrag nicht gefunden.');if(b.revision!==old.revision)fail(409,'Der Auftrag wurde inzwischen geändert. Bitte neu laden.');const before=JSON.parse(old.data),next=validateOrderUpdate(b.value,before);delete next.draft;checkOrderTrips(db,current.company.id,order[1],before,next);if(b.value.received!==undefined)next.materialReceipts=receiveMaterials(before,b.value.received,current.user.name,new Date(clock()).toISOString());const saved=write(current,'orders',order[1],next);audit(db,current.user.id,current.company.id,'order.updated',order[1]);return {id:order[1],...saved};}));return;
  }
  fail(405,'Methode nicht erlaubt.');
 }
 // Called inside the planning transaction. Only the delivery date can change here.
 function setDeliveryDate(s,id,revision,deliveryDate){
  requireArea(s,'orders',true);
  const old=record(s.company.id,'orders',id);
  if(!old||old.revision!==revision)fail(409,'Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
  const before=JSON.parse(old.data);
  const next=validateOrderUpdate({...before,deliveryDate},before);
  write(s,'orders',id,next);
  audit(db,s.user.id,s.company.id,'order.updated',id);
 }
 return {handle,saveRecord,setDeliveryDate};
}
