import {proofKinds,proofStatus,proofsFor} from '../platform/proof-model.mjs';
import {swissDay} from '../platform/model.mjs';
import {templateTools} from '../platform/workshop-model.mjs';
import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail} from './security.mjs';
import {saveTrackedRecord,recordChanges,logChange} from './changes.mjs';
import {scheduleFiling} from './filing-queue.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {reportIsSigned} from '../regie/model.mjs';

export const retention=30*86400000;
const tools={...Object.fromEntries(Object.keys(templateTools).map(tool=>['workshop-'+tool,tool])),offers:'offers',orders:'orders',reports:'reports',cad:'cad',cadTemplates:'cad',customers:'customers',heat:'heat',heatTemplate:'heat',planningEvents:'planning'};
function titleOf(d,area){
 const values=area==='planningEvents'?[d.start,d.title||d.orderNumber||d.kind]:
  [d.number,d.name||d.title||d.project||d.customer||d.order];
 return values.filter(Boolean).join(' · ').slice(0,260)||area;
}
const reserved=(db,c,area,id)=>db.prepare('SELECT 1 FROM recycle WHERE company_id=? AND area=? AND record_id=?').get(c,area,id);
export function checkNotDeleted(db,c,area,id){
 if(reserved(db,c,area,id))fail(409,'Dieser Eintrag ist im Papierkorb. Bitte zuerst wiederherstellen.');
}
export function retain(db,s,clock,area,id,row){
 const value=JSON.parse(row.data),now=clock(),token=randomUUID();
 // A heat workbook occupies a single slot. Keep each removed generation
 // separately, allowing a new upload while the old template is recoverable.
 if(area==='heatTemplate'&&id==='template')id='template-'+token;
 checkNotDeleted(db,s.company.id,area,id);
 db.prepare('INSERT INTO recycle(company_id,area,record_id,token,title,data,revision,actor,deleted_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(s.company.id,area,id,token,row.title||titleOf(value,area),row.data,row.revision,s.user.id,now,now+retention);
 if(['offers','orders','reports','cad'].includes(area))
  db.prepare('DELETE FROM filing_jobs WHERE company_id=? AND area=? AND ref=?').run(s.company.id,area,id);
 if(area==='orders')db.prepare(`DELETE FROM filing_jobs WHERE company_id=? AND area='cad' AND ref IN
  (SELECT id FROM records WHERE company_id=? AND area='cad' AND data->>'$.orderId'=?)`).run(s.company.id,s.company.id,id);
 audit(db,s.user.id,s.company.id,'record.trashed',area+':'+id);
 return token;
}
export function purgeExpired(db,now){
 // Number allocations survive expiry, so a document number cannot be recycled.
 db.prepare(`DELETE FROM order_sources WHERE EXISTS (SELECT 1 FROM recycle AS r
  WHERE r.company_id=order_sources.company_id AND r.area='orders' AND r.record_id=order_sources.order_id AND r.expires_at<=?)`).run(now);
 db.prepare('DELETE FROM recycle WHERE expires_at<=?').run(now);
}
export function trackOfferRemoval(db,s,clock,old,offers){
 const before=old?JSON.parse(old.data):[];
 if(!Array.isArray(before)||!Array.isArray(offers))fail(400,'Ungültige Offertenänderung.');
 const active=new Set(offers.map(o=>o.id)),prior=new Set(before.map(o=>o.id));
 for(const id of active)if(!prior.has(id))checkNotDeleted(db,s.company.id,'offers',id);
 for(const offer of before)if(!active.has(offer.id))
  retain(db,s,clock,'offers',offer.id,{data:JSON.stringify(offer),revision:old.revision});
}
export function recycleService({db,clock,json,body,requireArea,freshSession,restoreEvent}){
 const read=(c,area,id)=>db.prepare('SELECT data,revision FROM records WHERE company_id=? AND area=? AND id=?').get(c,area,id);
 const check=(s,area,write)=>{
  if(!Object.hasOwn(tools,area))fail(404,'Unbekannter Bereich.');
  requireArea(s,tools[area],write);
  if(area==='planningEvents'&&s.permissions.planning==='own')fail(403,'Keine Berechtigung.');
 };
 return async function({req,res,path,method,s}){
  const match=path.match(/^\/api\/company\/(recycle|edition)\/([A-Za-z-]+)$/);
  if(!match)fail(404,'Unbekannter Bereich.');
  const [,route,area]=match;
  check(s,area,route==='recycle');
  const c=s.company.id;
  if(route==='edition'){
   if(method!=='GET')fail(405,'Methode nicht erlaubt.');
   const row=db.prepare('SELECT version FROM document_editions WHERE company_id=? AND area=?').get(c,area);
   return json(res,{version:row?.version||0});
  }
  if(method==='GET'){
   return json(res,db.prepare(`SELECT r.token,r.title,r.deleted_at AS deletedAt,r.expires_at AS expiresAt,u.name AS author
    FROM recycle r LEFT JOIN users u ON u.id=r.actor AND u.company_id=r.company_id
    WHERE r.company_id=? AND r.area=? AND r.expires_at>? ORDER BY r.deleted_at DESC`).all(c,area,clock()));
  }
  const input=await body(req,4096);
  const writer=freshSession(req,s);
  check(writer,area,true);
  db.exec('BEGIN IMMEDIATE');
  try{
   if(method==='DELETE'&&!area.startsWith('workshop-')&&area!=='offers'&&area!=='planningEvents'){
    const id=input?.id;
    if(typeof id!=='string'||!id)fail(400,'Eintrag fehlt.');
    const row=read(c,area,id);
    if(!row||row.revision!==input.revision)fail(409,'Eintrag wurde geändert. Bitte neu laden.');
    if(area==='reports'&&reportIsSigned(JSON.parse(row.data)))fail(409,'Unterschriebene Rapporte bleiben als Nachweis erhalten.');
    if(area==='orders'){
     const order=JSON.parse(row.data);
     if(db.prepare('SELECT 1 FROM proof_files WHERE company_id=? AND order_id=?').get(c,id))fail(409,'Dieser Auftrag enthält archivierte Nachweise oder Prüfprotokolle.');
     if(order.deliveryNotes?.length)fail(409,'Dieser Auftrag enthält Lieferscheine. Bitte den Auftrag bei Bedarf stornieren.');
     if(order.plantProofs&&order.plants.some(p=>{
      const state=proofStatus(proofsFor(order,p),p);
      return proofKinds.some(k=>state[k].complete||state[k].failed);
     }))fail(409,'Dieser Auftrag enthält ausgefüllte Nachweise oder festgestellte Mängel. Bitte den Auftrag bei Bedarf stornieren.');
     const today=swissDay(new Date(clock()));
     if(order.deliveryDate>=today&&!['completed','cancelled'].includes(order.status))fail(409,'Bitte zuerst den Liefertermin im Auftrag entfernen.');
     if(read(c,'inventoryOrders',id)||Object.keys(order.materialReceipts||{}).length)fail(409,'Zu diesem Auftrag bestehen Lagerbuchungen. Bitte den Auftrag stornieren.');
     if(db.prepare("SELECT 1 FROM records WHERE company_id=? AND area='planningEvents' AND data->>'$.orderId'=? AND coalesce(data->>'$.end',data->>'$.start','9999-12-31')>=?").get(c,id,today))
      fail(409,'Bitte zuerst die verknüpften Einsätze und Lieferungen prüfen und entfernen.');
    }
    retain(db,writer,clock,area,id,row);
    db.prepare('DELETE FROM records WHERE company_id=? AND area=? AND id=?').run(c,area,id);
    recordChanges(db,writer,clock,area,id,row.data,undefined);
   }else if(method==='POST'){
    const row=db.prepare('SELECT * FROM recycle WHERE company_id=? AND area=? AND token=? AND expires_at>?').get(c,area,String(input?.token||''),clock());
    if(!row)fail(404,'Der Eintrag wurde bereits wiederhergestellt oder ist abgelaufen.');
    const id=area==='heatTemplate'&&row.record_id==='template-'+row.token?'template':row.record_id,val=JSON.parse(row.data),old=read(c,area,id);
    if(area.startsWith('workshop-')){
     const tool=tools[area],stamp=new Date(clock()).toISOString();
     if(val.kind==='file'){
      const bytes=db.prepare('SELECT bytes FROM recycle_files WHERE token=?').get(row.token)?.bytes;
      if(!bytes)fail(404,'Datei nicht gefunden.');
      db.prepare('INSERT INTO workshop_files VALUES (?,?,?,?,?,?,?,?)').run(id,c,tool,val.name,val.mime,bytes,writer.user.id,stamp);
     }else{
      const template=db.prepare('SELECT data FROM workshop_templates WHERE company_id=? AND tool=?').get(c,tool);
      if(!template||template.data)fail(409,'Die aktuelle Firmenvorlage zuerst auf Standard zurücksetzen.');
      if(['spacing','ew'].includes(tool)){
       for(const folder of val.folders)for(const file of folder[tool==='ew'?'files':'images']){
        if(file.fileId&&!db.prepare('SELECT 1 FROM workshop_files WHERE company_id=? AND tool=? AND id=?').get(c,tool,file.fileId))
         fail(409,'Bitte zuerst die zugehörigen Dateien wiederherstellen.');
       }
      }
      db.prepare('UPDATE workshop_templates SET data=?,revision=revision+1,updated_by=?,updated_at=? WHERE company_id=? AND tool=?')
       .run(row.data,writer.user.id,stamp,c,tool);
     }
     const field=val.kind==='file'?'Datei':'Firmenvorlage';
     logChange(db,writer,clock,tool,'template',field,[{field,action:'restored'}]);
    }else if(area==='planningEvents'){
     // Do not count the same event against the quota twice during recovery.
     db.prepare('DELETE FROM recycle WHERE company_id=? AND token=?').run(c,row.token);
     restoreEvent(writer,row,val);
    }
    else if(area==='offers'){
     const source=read(c,'offers','offers'),rows=source?JSON.parse(source.data):[];
     if(!Array.isArray(rows)||rows.some(o=>o.id===id||val.number&&o.number===val.number))fail(409,'Diese Offerte oder Nummer ist bereits vorhanden.');
     rows.push(val);
     saveTrackedRecord(db,writer,clock,area,'offers',source,rows,JSON.stringify(rows),(source?.revision||0)+1,id);
    }else{
     if(old)fail(409,'Dieser Eintrag ist bereits vorhanden.');
     if(val.number&&['customers','reports','orders'].includes(area)&&db.prepare("SELECT 1 FROM records WHERE company_id=? AND area=? AND data->>'$.number'=? COLLATE NOCASE").get(c,area,val.number))
      fail(409,'Diese Nummer ist bereits vergeben.');
     saveTrackedRecord(db,writer,clock,area,id,null,val,row.data,row.revision+1,id);
     if(area==='orders'&&!writer.support&&db.prepare('SELECT 1 FROM active_filing WHERE company_id=? AND provider IS NOT NULL').get(c)){
      const drawings=db.prepare("SELECT id FROM records WHERE company_id=? AND area='cad' AND data->>'$.orderId'=?").all(c,id);
      for(const drawing of drawings)scheduleFiling(db,c,'cad',drawing.id,3500);
     }
    }
    db.prepare('DELETE FROM recycle WHERE company_id=? AND token=?').run(c,row.token);
    if(companyStorageBytes(db,c)>companyStorageLimit)fail(413,'Speichergrenze des Betriebs erreicht.');
    audit(db,writer.user.id,c,'record.restored',area+':'+id);
   }else fail(405,'Methode nicht erlaubt.');
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  json(res,{ok:true});
 };
}
