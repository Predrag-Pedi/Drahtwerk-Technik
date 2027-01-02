import {randomUUID} from 'node:crypto';
import {digest} from './security.mjs';
import {problem,validId} from './bexio-api.mjs';
import {compareQuote,signature,validateQuote,quoteBody,same,comparable,label} from './bexio-compare.mjs';
import {saleData} from './bexio-queue.mjs';

export const retryableDeliveries=['conflict','network','limit','rejected','rights','auth','inactive','missing','quantity'];

export function queueDelivery(db,c,order,note,now){
 const enabled=db.prepare(`SELECT 1 FROM bexio_connections WHERE company_id=? AND secret IS NOT NULL
  AND json_extract(config,'$.deliveries')=1`).get(c);
 if(!enabled)return;
 db.prepare(`INSERT INTO bexio_deliveries(company_id,note_id,order_id,number,order_nr,status,due,updated,ticket)
  VALUES(?,?,?,?,?,'queued',?,?,?) ON CONFLICT(company_id,note_id) DO NOTHING`)
  .run(c,note.id,order,note.number,note.orderNumber,now,now,randomUUID());
}

export function stopDeliveries(db,c){
 // A request in flight remains locked until we know its outcome.
 db.prepare(`UPDATE bexio_deliveries SET status=CASE WHEN sending THEN 'verify' ELSE 'paused' END,
  due=NULL,ticket=? WHERE company_id=? AND remote IS NULL AND status!='verify'`).run(randomUUID(),c);
}

// A SchaltBase plant is a single custom position in bexio. The order has
// different position IDs from the quote, so check the two documents first.
function selection(job,order,note,q,sale){
 const source=order.sourceOfferSnapshot;
 const ref='SB-'+digest(JSON.stringify([job.company_id,job.offer_id]));
 validateQuote(q,ref,job.quote);
 if(signature(q)!==job.snapshot||!q.positions.length||q.kb_item_status_id!==3||
    sale?.id!==job.sale||!Array.isArray(sale.positions)||![5,15].includes(sale.kb_item_status_id)||
    sale.positions.length!==q.positions.length||new Set(sale.positions.map(p=>p.id)).size!==sale.positions.length||
    sale.positions.some(p=>p.type!=='KbPositionCustom'||!validId(p.id)))problem('conflict');
 const data=saleData(source);
 if(!data||note.items?.length||!note.plants.length||order.plants.length!==source.plants.length)problem('unsupported');
 const all=note.plants.length===order.plants.length;
 const aggregate=q.positions.length===1&&data.positions.length>1;
 if(aggregate&&!all)problem('aggregate');
 const tax={id:q.positions[0].tax_id,rate:data.vat};
 const expectedFor=mode=>quoteBody(data,{tax,currency:q.currency_id,mode},q.contact_id,ref);
 // The company may have changed grouping since this order was placed.
 const grouped=expectedFor('total');
 const expected=q.positions.length===1&&q.positions[0].text===grouped.positions[0].text?grouped:expectedFor('plant');
 const check=compareQuote(q,expected,data);
 if(check&&check.kind!=='rounding'||!same(check,compareQuote({...sale,title:q.title},expected,data)))problem('conflict');
 const ids=new Set(note.plants.map(p=>p.id)),indexes=[];
 let priced=0;
 for(const [i,p] of source.plants.entries()){
  const local=order.plants[i];
  if(local.name!==p.name)problem('conflict');
  if(!p.parts.some(t=>t.items.some(item=>item.qty>0))){
   if(ids.has(local.id))problem('unsupported');
   continue;
  }
  if(ids.has(local.id))indexes.push(priced);
  priced++;
 }
 if(indexes.length!==note.plants.length||ids.size!==indexes.length)problem('conflict');
 if(!all){
  const keys=sale.positions.map(p=>JSON.stringify(comparable(p)));
  if(indexes.some(i=>keys.indexOf(keys[i])!==keys.lastIndexOf(keys[i])))problem('ambiguous');
 }
 const selected=aggregate?sale.positions:indexes.map(i=>sale.positions[i]);
 if(!selected.length)problem('unsupported');
 // A draft or a delivery created directly in bexio can consume a position.
 if(selected.some(p=>p.amount_open!=null&&Number(p.amount_open)!==1||
    p.amount_completed!=null&&Number(p.amount_completed)!==0||
    p.amount_reserved!=null&&Number(p.amount_reserved)!==0))problem('quantity');
 return selected;
}

export async function syncDelivery({db,api,clock,active}){
 const now=clock();
 const task=db.prepare(`SELECT d.* FROM bexio_deliveries d JOIN bexio_connections b USING(company_id)
  WHERE b.secret IS NOT NULL AND NOT b.auth_error AND json_extract(b.config,'$.deliveries')=1
   AND d.due<=? AND d.lease<=? AND d.remote IS NULL ORDER BY d.due LIMIT 1`).get(now,now);
 if(!task)return;
 const {company_id:c,note_id:id,order_id:orderId}=task,keys=[c,id],ticket=randomUUID();
 if(!db.prepare('UPDATE bexio_deliveries SET lease=?,ticket=? WHERE company_id=? AND note_id=? AND ticket=?')
  .run(now+90000,ticket,...keys,task.ticket).changes)return;
 const connection=db.prepare('SELECT * FROM bexio_connections WHERE company_id=?').get(c);
 const job=db.prepare('SELECT * FROM bexio_jobs WHERE company_id=? AND order_id=?').get(c,orderId);
 function guard(){
  active(c);
  if(!db.prepare(`UPDATE bexio_deliveries SET lease=? WHERE company_id=? AND note_id=? AND ticket=? AND EXISTS
    (SELECT 1 FROM bexio_connections WHERE company_id=? AND generation=? AND secret IS NOT NULL AND NOT auth_error
     AND json_extract(config,'$.deliveries')=1)`).run(clock()+90000,...keys,ticket,c,connection.generation).changes)problem('stopped');
  const record=db.prepare(`SELECT r.data FROM records r JOIN order_sources os ON os.company_id=r.company_id AND os.order_id=r.id
   WHERE r.company_id=? AND r.area='orders' AND r.id=? AND os.offer_id=?`).get(c,orderId,job.offer_id);
  const order=record&&JSON.parse(record.data),note=order?.deliveryNotes?.find(n=>n.id===id);
  if(!note||order.status==='cancelled'||order.sourceOfferSnapshot?.status!=='approved'||order.sourceOfferId!==job.offer_id)problem('conflict');
  return {order,note};
 }
 let sent=false;
 try{
  if(task.sending)problem('verify');
  if(!job||job.status==='paused')problem('missing');
  if(!job.sale)problem('waiting');
  if(job.status!=='order'||!job.snapshot)problem('conflict');
  const path='/2.0/kb_order/'+job.sale;
  const q=await api.request(connection,'/2.0/kb_offer/'+job.quote,{guard});
  const sale=await api.request(connection,path,{guard});
  const {order,note}=guard();
  const selected=selection(job,order,note,q,sale);
  const positions=selected.map(({id,type})=>({id,type,amount:1}));
  const delivery=await api.request(connection,path+'/delivery',{method:'POST',body:{positions},guard,beforeSend(){
   if(!db.prepare('UPDATE bexio_deliveries SET sending=1 WHERE company_id=? AND note_id=? AND ticket=? AND sending=0')
    .run(...keys,ticket).changes)problem('verify');
   sent=true;
  }});
  if(!db.isOpen)return;
  if(!validId(delivery?.id)||delivery.kb_item_status_id!==10||delivery.contact_id!==q.contact_id||
     !Array.isArray(delivery.positions)||delivery.positions.some(p=>p.type!=='KbPositionCustom')||
     !same(delivery.positions.map(comparable),selected.map(comparable)))problem('verify');
  db.prepare(`UPDATE bexio_deliveries SET remote=?,remote_nr=?,status='draft',sending=0,lease=0,updated=?,due=NULL
   WHERE company_id=? AND note_id=? AND sending=1`).run(delivery.id,label(delivery.document_nr),clock(),...keys);
 }catch(e){
  if(!db.isOpen)return;
  const unclear=sent&&!['auth','rights','rejected','limit'].includes(e.reason);
  const status=unclear?'verify':e.reason||'invalid';
  const delay={waiting:10000,network:60000,limit:90000,stopped:5000,inactive:3600000}[status];
  db.prepare(`UPDATE bexio_deliveries SET status=?,due=?,lease=0,updated=?,sending=? WHERE company_id=? AND note_id=? AND ticket=?`)
    .run(status,delay?clock()+delay:null,clock(),Number(status==='verify'),...keys,ticket);
 }
}
