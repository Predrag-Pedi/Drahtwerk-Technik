import {randomUUID} from 'node:crypto';
import {object,publicUser,audit} from './db.mjs';
import {licence} from './pricing.mjs';
import {permissionsFor} from '../platform/model.mjs';
import {validateCustomer,customerFields} from '../platform/customers-model.mjs';
import {saveTrackedRecord} from './changes.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {validId,problem} from './bexio-api.mjs';
import {digest} from './security.mjs';

const norm=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
const fields=[...Object.keys(customerFields),'contacts'];
const fingerprint=value=>digest(JSON.stringify(value));
const join=(...parts)=>parts.filter(Boolean).join(' ').trim();
const day=86400000;

// A picker ID is only a hint. The record, its link and the identity on the
// saved document must agree in this tenant, including after a restore.
export function linkedContact(db,c,data){
 if(!data.customerId)return;
 const row=db.prepare("SELECT l.contact,l.baseline,r.data FROM bexio_customer_links l JOIN records r ON r.company_id=l.company_id AND r.id=l.local_id AND r.area='customers' WHERE l.company_id=? AND l.local_id=?").get(c,data.customerId);
 if(!row)return;
 const customer=JSON.parse(row.data),baseline=JSON.parse(row.baseline);
 if(customer.archived||norm(data.name)!==norm(customer.name)||norm(data.customerNumber)!==norm(customer.number)
    ||fingerprint(customer.name)!==baseline.name||fingerprint(customer.number)!==baseline.number)problem('match');
 return row.contact;
}

async function pages(request,resource){
 const all=[],ids=new Set(),limit=500;
 for(let offset=0;offset<100000;offset+=limit){
  const rows=await request('/2.0/'+resource+'?order_by=id&limit='+limit+'&offset='+offset);
  if(!Array.isArray(rows)||rows.length>limit)problem('invalid');
  for(const row of rows){
   if(!validId(row?.id)||ids.has(row.id))problem('invalid');
   ids.add(row.id);
   all.push(row);
  }
  if(rows.length<limit)return all;
 }
 problem('limit');
}

async function readCustomers(request){
 const records=await pages(request,'contact');
 const active=records.filter(r=>!r.is_lead&&!r.is_archived&&!r.archived);
 const byId=new Map(active.map(r=>[r.id,r]));
 const persons=new Set(),contacts=new Map();
 const countries=new Map();
 if(active.some(r=>r.country_id)){
  for(const r of await pages(request,'country'))countries.set(r.id,r.name||r.name_short);
 }
 function details(r){
  const street=join(r.street_name,r.house_number)||r.address;
  return {name:r.contact_type_id===2?join(r.name_2,r.name_1):join(r.name_1,r.name_2),
   street:join(street,r.address_addition),postcode:String(r.postcode??''),city:r.city,country:countries.get(r.country_id),
   email:r.mail,phone:r.phone_fixed||r.phone_mobile};
 }
 if(active.some(r=>r.contact_type_id===2)){
  for(const rel of await pages(request,'contact_relation')){
   let org=byId.get(rel.contact_id),p=byId.get(rel.contact_sub_id);
   if(org?.contact_type_id===2&&p?.contact_type_id===1)[org,p]=[p,org];
   if(p?.contact_type_id!==2)continue;
   if(!org){persons.add(p.id);continue;}
   if(org.contact_type_id!==1)continue;
   persons.add(p.id);
   if(!contacts.has(org.id))contacts.set(org.id,new Map());
   contacts.get(org.id).set(p.id,{...details(p),id:'bx-'+p.id,role:rel.description,phone:p.phone_fixed,mobile:p.phone_mobile});
  }
 }
 return active.filter(r=>!persons.has(r.id)).map(r=>{
  try{
   if(![1,2].includes(r.contact_type_id)||!r.name_1?.trim())return null;
   return {id:r.id,value:validateCustomer({...details(r),number:String(r.nr??''),contacts:[...(contacts.get(r.id)?.values()||[])]})};
  }catch{return null;}
 });
}

function writeCustomers(db,s,clock,incoming){
 const c=s.company.id,report={created:0,updated:0,unchanged:0,protected:0};
 const links=new Map(db.prepare('SELECT * FROM bexio_customer_links WHERE company_id=?').all(c).map(l=>[l.contact,l]));
 const index=new Set();
 function identities(v){
  return ['name','number','email'].filter(k=>norm(v[k])).map(k=>k+':'+norm(v[k]));
 }
 function add(v){for(const k of identities(v))index.add(k);}
 const locals=new Map();
 for(const row of db.prepare("SELECT id,data,revision FROM records WHERE company_id=? AND area='customers'").all(c)){
  locals.set(row.id,row);
  add(JSON.parse(row.data));
 }
 for(const row of db.prepare("SELECT data FROM recycle WHERE company_id=? AND area='customers'").all(c))add(JSON.parse(row.data));
 for(const row of db.prepare("SELECT number FROM document_numbers WHERE company_id=? AND kind='customer'").all(c))add(row);
 // Refuse ambiguous first imports even when both candidates are on different pages.
 const counts=new Map();
 for(const r of incoming)if(r)for(const k of identities(r.value))counts.set(k,(counts.get(k)||0)+1);
 let bytes=companyStorageBytes(db,c);
 const reserve=db.prepare("INSERT INTO document_numbers(company_id,kind,number,document_id) VALUES(?,'customer',?,?)");
 const upsert=db.prepare('INSERT INTO bexio_customer_links VALUES(?,?,?,?) ON CONFLICT(company_id,contact) DO UPDATE SET baseline=excluded.baseline');
 for(const item of incoming){
  if(!item){report.protected++;continue;}
  const {id:contact,value}=item,link=links.get(contact),id=link?.local_id||randomUUID(),old=locals.get(id);
  const local=old&&JSON.parse(old.data);
  if(link&&(!local||local.archived)){report.protected++;continue;}
  const prior=link&&JSON.parse(link.baseline),baseline={};
  let protectedField=false;
  const next=old?{...local}:{...value};
  for(const k of fields){
   baseline[k]=fingerprint(value[k]);
   if(old&&fingerprint(local[k])!==prior[k]&&fingerprint(local[k])!==baseline[k]){
    protectedField=true;
    continue;
   }
   if(old&&k==='number'&&local.number!==value.number){protectedField=true;continue;}
   next[k]=value[k];
  }
  const conflict=identities(next).some(k=>(!old||!identities(local).includes(k))&&(index.has(k)||counts.get(k)>1));
  if(conflict){report.protected++;continue;}
  if(!old&&next.number){
   reserve.run(c,next.number,id);
   next.numberAssigned=true;
  }
  const data=JSON.stringify(next);
  if(data!==old?.data){
   bytes+=Buffer.byteLength(data)-(old?Buffer.byteLength(old.data):0);
   if(bytes>companyStorageLimit)problem('storage');
   saveTrackedRecord(db,s,clock,'customers',id,old,next,data,(old?.revision||0)+1);
   add(next);
   report[old?'updated':'created']++;
  }else if(!protectedField)report.unchanged++;
  if(protectedField)report.protected++;
  const hashes=JSON.stringify(baseline);
  if(link?.baseline!==hashes)upsert.run(c,contact,id,hashes);
 }
 return report;
}

export function customerSummary(db,c){
 const row=db.prepare('SELECT status,updated,report FROM bexio_customer_sync WHERE company_id=?').get(c);
 return row?{...row,report:row.report&&JSON.parse(row.report)}:null;
}

export function setCustomerSync(db,s,enabled,now){
 const c=s.company.id;
 if(!enabled)db.prepare('DELETE FROM bexio_customer_sync WHERE company_id=?').run(c);
 else db.prepare(`INSERT INTO bexio_customer_sync(company_id,actor,ticket,due,status) VALUES(?,?,?,?,'queued')
  ON CONFLICT(company_id) DO UPDATE SET actor=excluded.actor,ticket=excluded.ticket,due=excluded.due,lease=0,status='queued'`)
  .run(c,s.user.id,randomUUID(),now);
 audit(db,s.user.id,c,enabled?'bexio.customers.requested':'bexio.customers.disabled');
}

export async function syncCustomers({db,clock,api,active}){
 const now=clock();
 const row=db.prepare(`SELECT s.actor,s.ticket,b.* FROM bexio_customer_sync s JOIN bexio_connections b USING(company_id)
  WHERE b.secret IS NOT NULL AND NOT b.auth_error AND s.due<=? AND s.lease<=? ORDER BY s.due LIMIT 1`).get(now,now);
 if(!row)return;
 const c=row.company_id,ticket=randomUUID();
 if(!db.prepare("UPDATE bexio_customer_sync SET ticket=?,lease=?,status='queued' WHERE company_id=? AND ticket=?").run(ticket,now+90000,c,row.ticket).changes)return;
 function guard(){
  active(c);
  if(!db.prepare(`UPDATE bexio_customer_sync SET lease=? WHERE company_id=? AND ticket=? AND EXISTS
   (SELECT 1 FROM bexio_connections WHERE company_id=? AND generation=? AND secret IS NOT NULL AND NOT auth_error)`)
    .run(clock()+90000,c,ticket,c,row.generation).changes)problem('stopped');
  const company=object(db,'companies',c);
  const user=publicUser(db.prepare('SELECT * FROM users WHERE id=? AND enabled AND deleted_at IS NULL AND NOT must_change').get(row.actor));
  if(!user||!(user.role==='admin'&&user.companyId===c||user.role==='developer'&&company.internalWorkspace&&company.ownerId===user.id))problem('permission');
  const rights=permissionsFor(user,company,licence(db,company));
  if(['offers','orders','customers'].some(k=>rights[k]!=='write'))problem('permission');
  return {company,user};
 }
 try{
  const incoming=await readCustomers(path=>api.request(row,path,{guard}));
  guard();
  db.exec('BEGIN IMMEDIATE');
  try{
   const session=guard();
   const report=writeCustomers(db,session,clock,incoming);
   db.prepare("UPDATE bexio_customer_sync SET due=?,updated=?,report=?,lease=0,status='done' WHERE company_id=? AND ticket=?")
    .run(clock()+day,clock(),JSON.stringify(report),c,ticket);
   audit(db,row.actor,c,'bexio.customers.synced');
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
 }catch(e){
  if(!db.isOpen)return;
  const status=e.reason||'invalid';
  db.prepare('UPDATE bexio_customer_sync SET due=?,lease=0,status=? WHERE company_id=? AND ticket=?')
   .run(clock()+(status==='stopped'?5000:3600000),status,c,ticket);
 }
}
