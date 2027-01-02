import {digest} from './security.mjs';
import {object} from './db.mjs';
import {licence} from './pricing.mjs';
import {licenseActive,planAllows,swissDay} from '../platform/model.mjs';
import {validId,problem} from './bexio-api.mjs';
import {compareTotals} from './bexio-rounding.mjs';
import {convertQuote} from './bexio-conversion.mjs';

const quotePath='/2.0/kb_offer';
const cents=value=>value==null||value===''?NaN:Math.round(Number(value)*100);
const norm=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
const label=t=>String(t||'').trim().slice(0,200);
const plain=t=>label(t).replace(/[<>]/g,' ');
const contactName=c=>[c.name_1,c.name_2].filter(Boolean).join(' ');
export const contactInfo=c=>({id:c.id,number:label(c.nr),name:label(contactName(c)),city:label(c.city)});
export async function searchContacts(request,field,value,criteria){
 const hits=await request('/2.0/contact/search?limit=25',{method:'POST',body:[{field,value,criteria}]});
 return hits.filter(c=>validId(c.id));
}
export function hasLicence(db,c,clock){
 const company=object(db,'companies',c);
 return company?.internalWorkspace||licenseActive(company,swissDay(new Date(clock())))&&planAllows(licence(db,company),'offers');
}
async function resolveContact(db,request,company,data){
 const mapped=db.prepare('SELECT contact FROM bexio_contacts WHERE company_id=? AND customer=?').get(company,data.customer);
 if(mapped)return mapped.contact;
 if(!data.email)problem('match');
 const candidates=await searchContacts(request,'mail',data.email,'=');
 // No guessing by name, customer number or substring. Ambiguous hits require a human.
 if(candidates.length!==1||norm(candidates[0].mail)!==data.email||norm(contactName(candidates[0]))!==norm(data.name))problem('match');
 return candidates[0].id;
}

export function quoteBody(data,config,contact,reference){
 const {tax,owner,currency,mode}=config;
 if(tax.rate!==data.vat)problem('tax');
 const rows=mode==='total'?[{name:data.title,value:data.net}]:data.positions;
 return {title:plain(data.title),contact_id:contact,user_id:owner,currency_id:currency,api_reference:reference,
  mwst_type:tax.id?0:2,mwst_is_net:true,positions:rows.map(p=>({
   type:'KbPositionCustom',text:plain(p.name),amount:'1.000000',unit_price:(p.value/100).toFixed(2),
   discount_in_percent:'0.000000',...(tax.id?{tax_id:tax.id}:{})}))};
}
const comparable=p=>[String(p.text??'').trim(),Number(p.amount),cents(p.unit_price),Number(p.discount_in_percent||0),p.tax_id??null,!!p.is_optional];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function signature(q){
 return digest(JSON.stringify([q.title,q.contact_id,q.currency_id,q.mwst_type,q.mwst_is_net,
  q.positions.map(p=>[p.id,p.type,...comparable(p)])]));
}
function validateQuote(q,ref,id){
 if(!validId(q?.id)||q.id!==id||q.api_reference!==ref||!Array.isArray(q.positions)||
    q.positions.some(p=>p.type!=='KbPositionCustom'||!validId(p.id)))problem('conflict');
}
function compareQuote(q,body,data){
 if(q.mwst_type!==body.mwst_type||q.mwst_is_net!==body.mwst_is_net)return {kind:'tax'};
 if(q.contact_id!==body.contact_id||q.currency_id!==body.currency_id||q.title!==body.title)return {kind:'header'};
 if(!same(q.positions.map(comparable),body.positions.map(comparable))||
    q.positions.some((p,i)=>Number(p.unit_price)!==Number(body.positions[i].unit_price)))return {kind:'positions'};
 if(q.positions.some(p=>p.tax_value!=null&&Number(p.tax_value)!==data.vat))return {kind:'tax'};
 return compareTotals(q,data);
}

// Only mutate our own, unchanged drafts. Position endpoints are separate from
// the header endpoint. An externally edited or issued document is never replaced.
async function editDraft(request,q,body){
 const base=quotePath+'/'+q.id;
 const {positions,...header}=body;
 const changes=['title','contact_id','currency_id','mwst_type','mwst_is_net'].some(k=>q[k]!==body[k]);
 const edits=positions.some((p,i)=>!q.positions[i]||!same(comparable(p),comparable(q.positions[i])));
 if(!changes&&!edits&&positions.length===q.positions.length)return false;
 if(q.kb_item_status_id!==1)problem('conflict');
 if(changes)await request(base,{method:'POST',body:header});
 for(const [i,p] of positions.entries()){
  const old=q.positions[i];
  if(old&&same(comparable(old),comparable(p)))continue;
  const {type,...fields}=p;
  await request(base+'/kb_position_custom'+(old?'/'+old.id:''),{method:'POST',body:fields});
 }
 for(const old of q.positions.slice(positions.length).reverse()){
  await request(base+'/kb_position_custom/'+old.id,{method:'DELETE'});
 }
 return true;
}

export function bexioWorker({db,api,clock}){
 let busy=false,closed=false;
 async function transfer(connection,job){
  const {company_id:c,offer_id:id,ticket,order_id:order}=job;
  const keys=[c,id];
  const config=JSON.parse(connection.config);
  const data=JSON.parse(job.payload);
  const consent=job.status==='queued'&&job.comparison?JSON.parse(job.comparison):null;
  const ref='SB-'+digest(JSON.stringify([c,id]));
  const guard=()=>{
   if(closed||!db.isOpen)problem('stopped');
   if(!hasLicence(db,c,clock))problem('inactive');
   const state=db.prepare(`SELECT j.ticket,j.lease,b.config FROM bexio_jobs j JOIN bexio_connections b USING(company_id)
    WHERE j.company_id=? AND offer_id=? AND b.generation=? AND b.secret IS NOT NULL AND NOT b.auth_error`).get(...keys,connection.generation);
   if(state?.ticket!==ticket||state.lease!==job.lease)problem('stopped');
   if(state.config!==connection.config)problem('conflict');
   if(order&&!db.prepare(`SELECT 1 FROM records r JOIN order_sources src
    ON src.company_id=r.company_id AND src.order_id=r.id
    WHERE r.company_id=? AND r.area='orders' AND r.id=? AND src.offer_id=?
    AND json_extract(r.data,'$.status')!='cancelled'
    AND json_extract(r.data,'$.sourceOfferSnapshot.status')='approved'`).get(c,order,id))problem('paused');
   db.prepare('UPDATE bexio_jobs SET lease=? WHERE company_id=? AND offer_id=?').run(job.lease=clock()+90000,...keys);
  };
  const request=(path,options={})=>{
   const action=path.split('/').at(-1);
   job.step=['issue','accept','order'].includes(action)?action:
    path.startsWith(quotePath)&&options.method==='POST'?'quote':'check';
   return api.request(connection,path,{...options,guard});
  };
  // Journal non-idempotent requests before sending. A lost response must
  // never turn a restart, another save or an impatient double click into POST #2.
  async function createOnce(kind,path,body){
   let sent=false;
   try{
    const result=await request(path,{method:'POST',body,beforeSend:()=>{
     if(sent)return;
     if(!db.prepare('UPDATE bexio_jobs SET sending=? WHERE company_id=? AND offer_id=? AND ticket=? AND sending IS NULL')
      .run(kind,...keys,ticket).changes)problem('verify');
     sent=true;
    }});
    if(!validId(result?.id)||!db.isOpen)problem('verify');
    const sql=kind==='quote'?'quote=?,quote_nr=?':"sale=?,sale_nr=?,payload=NULL,status='order',due=NULL";
    if(!db.prepare('UPDATE bexio_jobs SET '+sql+',sending=NULL WHERE company_id=? AND offer_id=? AND sending=?')
      .run(result.id,label(result.document_nr),...keys,kind).changes)problem('verify');
    return result;
   }catch(e){
    if(sent){
     if(!db.isOpen||!['auth','rights','rejected','limit'].includes(e.reason))problem('verify');
     db.prepare('UPDATE bexio_jobs SET sending=NULL WHERE company_id=? AND offer_id=? AND sending=?').run(...keys,kind);
    }
    throw e;
   }
  }
  if(job.sending)problem('verify');
  const contact=await resolveContact(db,request,c,data);
  const body=quoteBody(data,config,contact,ref);
  let q;
  if(!job.quote){
   const created=await createOnce('quote',quotePath,body);
   job.quote=created.id;
   q=Array.isArray(created.positions)?created:await request(quotePath+'/'+job.quote);
   validateQuote(q,ref,job.quote);
  }else{
   q=await request(quotePath+'/'+job.quote);
   validateQuote(q,ref,job.quote);
   if(!job.snapshot||signature(q)!==job.snapshot)problem('conflict');
   if(!consent&&await editDraft(request,q,body)){
    q=await request(quotePath+'/'+job.quote);
    validateQuote(q,ref,job.quote);
   }
  }
  db.prepare('UPDATE bexio_jobs SET snapshot=?,quote_nr=? WHERE company_id=? AND offer_id=? AND quote=?')
   .run(signature(q),label(q.document_nr),...keys,job.quote);
  const comparison=compareQuote(q,body,data);
  job.report=comparison;
  if(comparison&&comparison.kind!=='rounding')return 'difference';
  if(!order)return 'draft';
  if(![1,2,3].includes(q.kb_item_status_id))problem('conflict');
  if(comparison){
   // Approval belongs to one order, quotation, configuration and pair of
   // amounts. Re-read and compare before sending, including after a restart.
   const proof=digest(JSON.stringify([connection.generation,connection.config,c,id,order,job.payload,
    q.id,q.document_nr,q.kb_item_status_id,signature(q),comparison.expected,comparison.actual]));
   if(!consent?.confirmed||consent.proof!==proof){
    job.report={...comparison,proof};
    return 'rounding';
   }
  }else if(consent)return 'conflict';
  // Changing the quote status must not change what was approved. Recheck
  // identity, positions, tax, net and the exact agreed pair of totals.
  const check=next=>{
   validateQuote(next,ref,job.quote);
   if(next.document_nr!==q.document_nr||signature(next)!==signature(q)||
      !same(compareQuote(next,body,data),comparison))problem('conflict');
  };
  const sale=await convertQuote(q,request,check,(path,source)=>createOnce('order',path,source));
  if(sale.contact_id!==contact||sale.currency_id!==config.currency||cents(sale.total_net)!==data.net||
    cents(sale.total)!==(comparison?.actual??data.gross))problem('verify');
  return 'order';
 }

 async function tick(){
  if(busy||closed||!db.isOpen)return;
  busy=true;
  try{
   const now=clock();
   const job=db.prepare(`SELECT j.* FROM bexio_jobs j JOIN bexio_connections b USING(company_id)
    WHERE j.due<=? AND j.lease<=? AND j.sale IS NULL AND b.secret IS NOT NULL AND NOT b.auth_error ORDER BY j.due LIMIT 1`).get(now,now);
   if(!job)return;
   const {company_id:c,offer_id:id,ticket}=job;
   job.lease=now+90000;
   if(!db.prepare('UPDATE bexio_jobs SET lease=? WHERE company_id=? AND offer_id=? AND ticket=? AND lease<=?')
    .run(job.lease,c,id,ticket,now).changes)return;
   const connection=db.prepare('SELECT * FROM bexio_connections WHERE company_id=?').get(c);
   let status,rejection=null;
   try{status=await transfer(connection,job);}
   catch(e){
    status=e.reason||'invalid';
    if(status==='rejected')rejection=JSON.stringify({step:job.step,http:e.detail?.http,field:e.detail?.field});
   }
   if(!db.isOpen)return;
   const retry={limit:90000,network:60000,inactive:3600000,stopped:5000}[status];
   const report=['rounding','draft','order','difference'].includes(status)&&job.report?JSON.stringify(job.report):null;
   db.prepare(`UPDATE bexio_jobs SET due=?,status=?,updated=?,comparison=?,rejection=? WHERE company_id=? AND offer_id=? AND ticket=? AND lease=?`)
    .run(retry?clock()+retry:null,status,clock(),report,rejection,c,id,ticket,job.lease);
   db.prepare('UPDATE bexio_jobs SET lease=0 WHERE company_id=? AND offer_id=? AND lease=?').run(c,id,job.lease);
  }finally{busy=false;}
 }
 return {tick,close(){closed=true;}};
}
