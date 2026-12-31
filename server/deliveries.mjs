import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail,text,rateLimit} from './security.mjs';
import {deliveryPdf} from './document-pdf.mjs';
import {signaturePaths} from '../regie/model.mjs';
import {deliveryProgress,deliveryMatches,deliverySummary} from '../platform/delivery-model.mjs';

function issue(order,b,user,now,allocate){
 if(order.draft)fail(409,'Bitte zuerst den Auftrag speichern.');
 const date=text(b.date,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
  fail(400,'Lieferdatum ist ungültig.');
 if(!Array.isArray(b.plantIds)||!b.plantIds.length)fail(400,'Bitte mindestens eine Anlage auswählen.');
 const ids=new Set(b.plantIds),{delivered}=deliveryProgress(order);
 const plants=order.plants.filter(p=>ids.has(p.id)).map(({id,name,typeNumber})=>({id,name,typeNumber:typeNumber||''}));
 if(plants.length!==b.plantIds.length||ids.size!==plants.length)fail(400,'Ungültige Anlagenauswahl.');
 if(plants.some(p=>delivered.has(p.id)))fail(409,'Eine der Anlagen wurde bereits geliefert.');
 const location=text(b.location??'',1000),notes=text(b.notes??'',2000);
 const id=randomUUID();
 // Keep the issued document independent of later order updates. No pricing,
 // internal notes, inventory, employee credentials or offer data in this view.
 return {id,number:allocate(id),date,orderNumber:order.number,project:order.project,reference:order.reference||'',
  customer:order.customer,contact:order.contact||'',customerAddress:order.recipientAddress||'',
  location,notes,plants,issuedBy:user.name,createdAt:now};
}

function receipt(signature,user,now){
 const name=text(signature?.name??'',200),place=text(signature?.place??'',200);
 if(!name||!place)fail(400,'Bitte Name und Ort angeben.');
 const aspectRatio=signature?.aspectRatio??700/220;
 if(!Number.isFinite(aspectRatio)||aspectRatio<.5||aspectRatio>8)fail(400,'Ungültiges Format der Unterschrift.');
 return {name,place,aspectRatio,paths:signaturePaths(signature.paths),signedAt:now,recordedBy:user.name};
}

export function deliveryService({db,clock,body,json,requireArea,freshSession,record,write,atomic,numbering,planningView}){
 return async function handle({req,res,method,s,orderId,id,action}){
  const eventId=new URL(req.url,'http://localhost').searchParams.get('event');
  const create=method==='POST'&&!id&&!eventId,sign=method==='POST'&&action==='sign';
  if(!create&&!sign&&!(method==='GET'&&(!action||action==='pdf')))fail(405,'Methode nicht erlaubt.');
  function read(current){
   const writer=current.permissions.orders==='write';
   let event,assigned=false;
   if(eventId){
    requireArea(current,'planning');
    const {events,myStaffId}=planningView(current);
    event=events.find(e=>e.id===eventId&&e.kind==='delivery'&&e.orderId===orderId);
    if(!event)fail(403,'Diese Lieferung ist nicht zugeteilt.');
    assigned=!!myStaffId&&event.staffIds.includes(myStaffId);
   }
   if(!assigned)requireArea(current,'orders',create||sign);
   if(current.support&&(create||sign))fail(403,'Im Supportzugang nicht verfügbar.');
   const row=record(current.company.id,'orders',orderId);
   if(!row)fail(404,'Auftrag nicht gefunden.');
   const order=JSON.parse(row.data),notes=order.deliveryNotes||[];
   const visible=event?notes.filter(n=>deliveryMatches(n,event)):notes;
   const note=id&&visible.find(n=>n.id===id);
   if(id&&!note)fail(404,'Lieferschein nicht gefunden.');
   if((create||sign)&&order.status==='cancelled')fail(409,'Dieser Auftrag ist storniert.');
   const canSign=(assigned||writer)&&!current.support&&order.status!=='cancelled'&&!note?.signature;
   return {revision:row.revision,order,visible,note,canSign};
  }
  if(method==='GET'){
   const {order,revision,visible,note,canSign}=read(s);
   if(!id)return json(res,{notes:visible.map(n=>({...deliverySummary(n),plantNames:n.plants.map(p=>p.name)}))});
   if(action!=='pdf')return json(res,{note,revision,canSign});
   rateLimit(db,'doc-preview:'+s.user.id,90);
   let bytes;
   try{bytes=await deliveryPdf(note,order.companyProfile||s.company.profile);}
   catch{fail(422,'PDF konnte nicht erstellt werden. Bitte Firmenlogo und Dokumentumfang prüfen.');}
   if(bytes.length>10*1024*1024)fail(413,'Das PDF ist grösser als 10 MB.');
   const latest=read(freshSession(req,s));
   if(latest.revision!==revision)fail(409,'Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
   return json(res,{pdf:bytes.toString('base64')});
  }
  requireArea(s,eventId?'planning':'orders',!eventId);
  const b=await body(req,1024*1024),current=freshSession(req,s);
  const result=atomic(()=>{
   const {order,revision,note,canSign}=read(current);
   if(b?.revision!==revision)fail(409,'Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
   const now=new Date(clock()).toISOString();
   if(sign&&!canSign)fail(409,'Dieser Lieferschein ist bereits unterschrieben.');
   const next=sign?{...note,signature:receipt(b.signature,current.user,now)}:
    issue(order,b,current.user,now,key=>numbering.allocate(current,'delivery',key,b.leaderId));
   order.deliveryNotes=sign?order.deliveryNotes.map(n=>n.id===id?next:n):[...(order.deliveryNotes||[]),next];
   const saved=write(current,'orders',orderId,order);
   audit(db,current.user.id,current.company.id,sign?'order.deliverySigned':'order.deliveryCreated',orderId);
   return {note:next,revision:saved.revision,canSign:!sign};
  });
  return json(res,result,create?201:200);
 };
}
