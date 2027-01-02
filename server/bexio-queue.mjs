import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {digest} from './security.mjs';
import {totals,validateOffer} from '../offerten/core.mjs';

const active=(db,c)=>db.prepare('SELECT 1 FROM bexio_connections WHERE company_id=? AND secret IS NOT NULL').get(c);
const clean=s=>s.trim().replace(/\s+/g,' ');
const cents=n=>Math.round(n*100);

// Only the customer-facing sale prices are eligible for transfer. Apportion the
// discount in whole cents so both grouping options have exactly the same total.
export function saleData(raw){
 const d=validateOffer(raw);
 if(!d.customer.trim()||d.status==='cancelled')return null;
 const t=totals(d), net=cents(t.total), subtotal=cents(t.subtotal);
 const rows=d.plants.flatMap((p,i)=>p.parts.some(part=>part.items.some(item=>item.qty>0))
  ?[{name:clean(p.name)||'Anlage',gross:cents(t.plants[i].total)}]:[]);
 if(!rows.length)return null;
 if(rows.length>250||![net,subtotal,cents(t.gross)].every(Number.isSafeInteger))throw Error('Invalid sale');
 const positions=rows.map(p=>{
  const exact=subtotal?net*(p.gross/subtotal):0;
  return {name:p.name,value:Math.floor(exact),fraction:exact-Math.floor(exact)};
 });
 const missing=net-positions.reduce((sum,p)=>sum+p.value,0);
 for(const p of [...positions].sort((a,b)=>b.fraction-a.fraction).slice(0,missing))p.value++;
 const name=clean(d.customer),email=clean(d.customerEmail).toLowerCase();
 const customer=digest(JSON.stringify([name.toLowerCase(),clean(d.customerNumber),email,clean(d.recipientAddress)]));
 return {customer,name,email,...(d.customerId?{customerId:d.customerId,customerNumber:clean(d.customerNumber)}:{}),title:clean([d.number,d.project].filter(Boolean).join(' · '))||'SchaltBase',
  positions:positions.map(({name,value})=>({name,value})),net,gross:cents(t.gross),vat:d.vatRate,
  ...(t.rounding?{rounding:cents(t.rounding)}:{})};
}

function enqueue(db,c,doc,order,now){
 const id=doc.id;
 const job=db.prepare('SELECT * FROM bexio_jobs WHERE company_id=? AND offer_id=?').get(c,id);
 // Orders are snapshots. Later edits in the source quote must not change them.
 if(job?.order_id||job?.sale)return;
 if(!order&&db.prepare('SELECT 1 FROM order_sources WHERE company_id=? AND offer_id=?').get(c,id))return;
 let data=null, status='paused';
 try{data=saleData(doc);}catch{status='invalid';}
 if(!data&&!job&&!order)return;
 const payload=data?JSON.stringify(data):null;
 if(!order&&job?.payload===payload&&job.status!=='invalid')return;
 db.prepare(`INSERT INTO bexio_jobs(company_id,offer_id,order_id,number,customer,payload,ticket,due,status,updated)
  VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,offer_id) DO UPDATE SET
  order_id=excluded.order_id,number=excluded.number,customer=excluded.customer,payload=excluded.payload,
  ticket=excluded.ticket,due=excluded.due,status=excluded.status,updated=excluded.updated,comparison=NULL,rejection=NULL`)
  .run(c,id,order,typeof doc.number==='string'?doc.number:'',data?.customer||'',payload,randomUUID(),
   data?now+(order?0:2500):null,data?'queued':status,now);
}
export function queueOffers(db,c,old,value,now){
 if(!Array.isArray(value)||!active(db,c))return;
 const before=old?JSON.parse(old):[];
 const prev=new Map((Array.isArray(before)?before:[]).map(d=>[d?.id,d]));
 for(const d of value){
  if(typeof d?.id!=='string'||!d.id)continue;
  if(!isDeepStrictEqual(prev.get(d.id),d))enqueue(db,c,d,null,now);
  prev.delete(d.id);
 }
 for(const id of prev.keys())if(typeof id==='string'){
  db.prepare("UPDATE bexio_jobs SET payload=NULL,due=NULL,status='paused',ticket=?,updated=?,comparison=NULL,rejection=NULL WHERE company_id=? AND offer_id=? AND order_id IS NULL").run(randomUUID(),now,c,id);
 }
}
export function queueOrder(db,c,source,id,now){
 if(active(db,c))enqueue(db,c,source,id,now);
}
