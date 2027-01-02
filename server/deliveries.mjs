import {randomUUID} from 'node:crypto';
import {queueDelivery} from './bexio-deliveries.mjs';
import {audit} from './db.mjs';
import {fail,text,rateLimit} from './security.mjs';
import {deliveryPdf,prepareParcelCheck} from './document-pdf.mjs';
import {signaturePaths} from '../regie/model.mjs';
import {deliveryProgress,deliveryMatches,deliverySummary,needsSignature,pockets,addressText} from '../platform/delivery-model.mjs';

function line(raw,max){
 const value=text(raw??'',max);
 if(/[\n\r\t]/.test(value))fail(400,'Bitte pro Adressfeld nur eine Zeile eingeben.');
 return value;
}

function contents(rows=[]){
 if(!Array.isArray(rows)||rows.length>100)fail(400,'Bis zu 100 Positionen sind möglich.');
 return rows.map(row=>{
  const description=text(row?.description??'',500),unit=line(row?.unit,16),quantity=row?.quantity;
  if(!description||!unit||!Number.isFinite(quantity)||quantity<=0||quantity>999999||Number(quantity.toFixed(3))!==quantity)
   fail(400,'Bitte Bezeichnung, positive Menge mit höchstens drei Dezimalstellen und Einheit eingeben.');
  return {description,quantity,unit};
 });
}

function recipient(b,order,format){
 if(order&&b.recipient===undefined&&format==='none'){
  // Older order clients send a free-text delivery location and a separate billing address.
  return {customer:order.customer,contact:order.contact||'',customerAddress:order.recipientAddress||'',location:text(b.location??'',1000)};
 }
 const r=b.recipient;
 if(!r||typeof r!=='object'||Array.isArray(r))fail(400,'Bitte den Empfänger angeben.');
 const customer=line(r.customer,100),contact=line(r.contact,100);
 const address={extra:line(r.extra,80),street:line(r.street,100),postcode:line(r.postcode,12),city:line(r.city,70),country:line(r.country,56)};
 if(!customer&&!contact)fail(400,'Bitte eine Firma oder Kontaktperson angeben.');
 if(format!=='none'&&(!address.street||!address.postcode||!address.city))
  fail(400,'Für den Paketversand sind Strasse, PLZ und Ort erforderlich.');
 return {customer,contact,location:addressText(address),recipientAddress:address};
}

function issue(order,b,user,now,allocate){
 if(order?.draft)fail(409,'Bitte zuerst den Auftrag speichern.');
 const date=text(b.date,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
  fail(400,'Lieferdatum ist ungültig.');
 const {requiresSignature=true,format='none'}=b;
 if(typeof requiresSignature!=='boolean'||typeof format!=='string'||!Object.hasOwn(pockets,format))fail(400,'Ungültige Versandoption.');
 const items=contents(b.items);
 let plants=[];
 if(order){
  if(!Array.isArray(b.plantIds)||!b.plantIds.length)fail(400,'Bitte mindestens eine Anlage auswählen.');
  const ids=new Set(b.plantIds),{delivered}=deliveryProgress(order);
  plants=order.plants.filter(p=>ids.has(p.id)).map(({id,name,typeNumber})=>({id,name,typeNumber:typeNumber||''}));
  if(plants.length!==b.plantIds.length||ids.size!==plants.length)fail(400,'Ungültige Anlagenauswahl.');
  if(plants.some(p=>delivered.has(p.id)))fail(409,'Eine der Anlagen wurde bereits geliefert.');
 }else if(!items.length||b.orderId||b.plantIds){
  fail(400,'Bitte mindestens eine eigene Position erfassen.');
 }
 const target=recipient(b,order,format),notes=text(b.notes??'',2000);
 const reference=order?order.reference||'':line(b.reference,200);
 const id=randomUUID();
 // Keep the issued document independent of later changes to the customer or order.
 return {id,number:allocate(id),date,orderNumber:order?.number||'',project:order?.project||'',reference,
  ...target,notes,plants,items,format,requiresSignature,issuedBy:user.name,createdAt:now};
}

function receipt(signature,user,now){
 const name=text(signature?.name??'',200),place=text(signature?.place??'',200);
 if(!name||!place)fail(400,'Bitte Name und Ort angeben.');
 const aspectRatio=signature?.aspectRatio??700/220;
 if(!Number.isFinite(aspectRatio)||aspectRatio<.5||aspectRatio>8)fail(400,'Ungültiges Format der Unterschrift.');
 return {name,place,aspectRatio,paths:signaturePaths(signature.paths),signedAt:now,recordedBy:user.name};
}

// One register, two sources. Project slips stay embedded in the order, so an
// existing PDF, a planned visit and this register all reference the same receipt.
function register(db,company){
 return db.prepare(`WITH slips AS (
   SELECT r.id AS orderId,n.value AS slip,r.updated_at AS stamp
    FROM records r,json_each(r.data,'$.deliveryNotes') n WHERE r.company_id=? AND r.area='orders'
   UNION ALL SELECT NULL,json_extract(data,'$.note'),updated_at FROM records WHERE company_id=? AND area='deliveries'
  )
  SELECT orderId, slip->>'$.id' AS id, slip->>'$.number' AS number, slip->>'$.date' AS date,
   slip->>'$.orderNumber' AS orderNumber,slip->>'$.project' AS project,slip->>'$.reference' AS reference,
   slip->>'$.customer' AS customer,slip->>'$.contact' AS contact,slip->>'$.format' AS format,
   json_array_length(slip,'$.plants')+coalesce(json_array_length(slip,'$.items'),0) AS positions,
   json_type(slip,'$.signature')='object' AS signed,slip->>'$.requiresSignature' AS required
  FROM slips ORDER BY date DESC,coalesce(slip->>'$.createdAt',stamp) DESC, number DESC`).all(company,company)
  .map(({required,signed,...n})=>({...n,signed:!!signed,requiresSignature:required!==0}));
}

export function deliveryService({db,clock,body,json,requireArea,freshSession,record,write,atomic,numbering,planningView}){
 return async function handle({req,res,method,s,orderId,id,action}){
  const eventId=new URL(req.url,'http://localhost').searchParams.get('event');
  if(!orderId&&eventId)fail(403,'Diese Lieferung ist nicht zugeteilt.');
  const create=method==='POST'&&!id&&!eventId,sign=method==='POST'&&action==='sign';
  if(!create&&!sign&&!(method==='GET'&&(!action||action==='pdf'||action==='print')))fail(405,'Methode nicht erlaubt.');
  if(!orderId&&!id&&method==='GET'){
   requireArea(s,'orders');
   return json(res,{notes:register(db,s.company.id)});
  }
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
   let order,visible,note,revision,profile=current.company.profile;
   if(orderId){
    const row=record(current.company.id,'orders',orderId);
    if(!row)fail(404,'Auftrag nicht gefunden.');
    order=JSON.parse(row.data);
    revision=row.revision;
    profile=order.companyProfile||profile;
    const notes=order.deliveryNotes||[];
    visible=event?notes.filter(n=>deliveryMatches(n,event)):notes;
    note=id&&visible.find(n=>n.id===id);
    if((create||sign)&&order.status==='cancelled')fail(409,'Dieser Auftrag ist storniert.');
   }else if(id){
    const row=record(current.company.id,'deliveries',id);
    if(row){
     ({note,profile}=JSON.parse(row.data));
     revision=row.revision;
    }
   }
   if(id&&!note)fail(404,'Lieferschein nicht gefunden.');
   const canSign=(assigned||writer)&&!current.support&&order?.status!=='cancelled'&&!!note&&needsSignature(note);
   return {revision,order,visible,note,canSign,profile};
  }
  if(method==='GET'){
   const {profile,revision,visible,note,canSign}=read(s);
   if(!id)return json(res,{notes:visible.map(n=>({...deliverySummary(n),plantNames:n.plants.map(p=>p.name)}))});
   if(!action)return json(res,{note,revision,canSign});
   rateLimit(db,'doc-preview:'+s.user.id,90);
   const print=action==='print';
   let bytes;
   try{bytes=await deliveryPdf(note,profile,print);}
   catch{fail(422,'PDF konnte nicht erstellt werden. Bitte Firmenlogo und Dokumentumfang prüfen.');}
   if(!print&&bytes.length>10*1024*1024)fail(413,'Das PDF ist grösser als 10 MB.');
   if(read(freshSession(req,s)).revision!==revision)fail(409,'Das Dokument wurde inzwischen geändert. Bitte neu laden.');
   return json(res,print?{pages:bytes}:{pdf:bytes.toString('base64')});
  }
  requireArea(s,eventId?'planning':'orders',!eventId);
  const b=await body(req,1024*1024);
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Ungültige Lieferung.');
  const checkAddress=create&&typeof b.format==='string'&&pockets[b.format]?.address?await prepareParcelCheck():null;
  const current=freshSession(req,s);
  const result=atomic(()=>{
   const {order,revision,note,canSign,profile}=read(current);
   if((order||sign)&&b.revision!==revision)fail(409,'Das Dokument wurde inzwischen geändert. Bitte neu laden.');
   if(sign&&!canSign)fail(409,note.requiresSignature===false?'Für diesen Lieferschein ist keine Unterschrift vorgesehen.':'Dieser Lieferschein ist bereits unterschrieben.');
   const now=new Date(clock()).toISOString();
   const next=sign?{...note,signature:receipt(b.signature,current.user,now)}:
    issue(order,b,current.user,now,key=>numbering.allocate(current,'delivery',key,b.leaderId));
   if(checkAddress&&!checkAddress(next,profile))fail(400,'Die Lieferadresse passt nicht ins Sichtfenster. Bitte kürzen oder ein grösseres Format wählen.');
   let saved;
   if(order){
    order.deliveryNotes=sign?order.deliveryNotes.map(n=>n.id===id?next:n):[...(order.deliveryNotes||[]),next];
    saved=write(current,'orders',orderId,order);
    if(create)queueDelivery(db,current.company.id,orderId,next,clock());
    audit(db,current.user.id,current.company.id,sign?'order.deliverySigned':'order.deliveryCreated',orderId);
   }else{
    saved=write(current,'deliveries',next.id,{note:next,profile});
    audit(db,current.user.id,current.company.id,sign?'delivery.signed':'delivery.created',next.id);
   }
   return {note:next,revision:saved.revision,canSign:needsSignature(next)};
  });
  return json(res,result,create?201:200);
 };
}
