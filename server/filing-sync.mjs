import {setImmediate as yieldTurn} from 'node:timers/promises';
import {audit} from './db.mjs';
import {fail,digest,token} from './security.mjs';
import {projectFor,inspectProject,writeProject} from './project-folders.mjs';
import {pathKey} from '../platform/filing-model.mjs';

const expired=()=>fail(409,'Daten oder Speicherort geändert. Bitte die Ablage erneut überprüfen.');
const running=job=>job?.phase==='checking'||job?.phase==='syncing';
const rights=s=>['orders','offers','reports','cad','deliveries'].filter(area=>s.permissions[area]==='write'&&
 (area!=='cad'||['read','write'].includes(s.permissions.orders)));

// Keep only record references and labels in the preview. The offer collection
// shares a revision, while each order, report and drawing has its own.
function catalog(db,c,areas,offers){
 const rows=[],orders=new Map(),sources=new Map();
 let unlinked=0;
 const query=db.prepare(`SELECT id,revision,updated_at,json_extract(data,'$.number') number,
  json_extract(data,'$.orderId') orderId,coalesce(nullif(json_extract(data,'$.project'),''),
  json_extract(data,'$.name'),json_extract(data,'$.customer')) title
  FROM records WHERE company_id=? AND area=? ORDER BY updated_at DESC,id`);
 for(const order of query.all(c,'orders'))orders.set(order.id,order);
 if(areas.includes('offers')){
  for(const source of db.prepare('SELECT * FROM order_sources WHERE company_id=?').all(c))sources.set(source.offer_id,source.order_id);
 }
 function add(area,record,id,number,title,orderId){
  if(!id||area!=='cad'&&!number)return;
  const order=orders.get(orderId);
  rows.push({area,id,number:String(number||order?.number||''),title:String(title||'').slice(0,180),
   revision:record.revision,updated:record.updated_at,orderId,orderRevision:order?.revision,orderUpdated:order?.updated_at});
 }
 for(const area of areas){
  if(area==='offers'){
   const r=db.prepare("SELECT data,revision,updated_at FROM records WHERE company_id=? AND area='offers' AND id='offers'").get(c);
   if(r)for(const doc of JSON.parse(r.data)){
    offers?.set(doc.id,doc);
    add(area,r,doc.id,doc.number,doc.project||doc.customer,sources.get(doc.id));
   }
  }else if(area==='deliveries'){
   // Order slips are already part of their order. Only standalone records
   // have a nested note and a snapshot of the issuing company.
   const slips=db.prepare(`SELECT id,revision,updated_at,json_extract(data,'$.note.number') number,
    coalesce(nullif(json_extract(data,'$.note.customer'),''),json_extract(data,'$.note.contact')) title
    FROM records WHERE company_id=? AND area='deliveries' ORDER BY updated_at DESC,id`);
   for(const r of slips.all(c))add(area,r,r.id,r.number,r.title);
  }else for(const r of area==='orders'?orders.values():query.all(c,area)){
   if(area==='cad'&&!r.orderId){unlinked++;continue;}
   add(area,r,r.id,r.number,r.title,area==='orders'?undefined:r.orderId);
  }
 }
 return {rows,unlinked,stamp:digest(JSON.stringify([rows,unlinked]))};
}

export function filingSync({db,settings,tree,locked,pairSession,manage,userMessage}){
 const jobs=new Map();
 const version=db.prepare('SELECT revision,updated_at FROM records WHERE company_id=? AND area=? AND id=?');
 const source=db.prepare('SELECT order_id FROM order_sources WHERE company_id=? AND offer_id=?');
 const history=db.prepare('SELECT completed FROM filing_sync WHERE company_id=? AND connector=?');
 function guard(job,row){
  const {c,session,user,areas}=job;
  if(jobs.get(c)!==job)expired();
  const cfg=settings(c),s=pairSession(session);
  if(!s||s.company?.id!==c||s.user.id!==user||s.user.mustChangePassword||!cfg?.provider||
     cfg.version!==job.version||cfg.connector!==job.connector||rights(s).join()!==areas.join())expired();
  manage(s);
  if(row){
   const {id,area,orderId}=row;
   const r=version.get(c,area,area==='offers'?'offers':id);
   if(r?.revision!==row.revision||r.updated_at!==row.updated||
     area==='offers'&&source.get(c,id)?.order_id!==orderId)expired();
   if(orderId){
    const order=version.get(c,'orders',orderId);
    if(order?.revision!==row.orderRevision||order?.updated_at!==row.orderUpdated)expired();
   }
  }
  return cfg;
 }
 function checkCollisions(rows){
  const paths=new Map();
  for(const row of rows){
   if(!row.plan)continue;
   const key=pathKey(row.plan.base),other=paths.get(key);
   if(other&&other.plan.project!==row.plan.project){
    for(const r of [row,other]){
     r.state='conflict';r.reason='Mehrere Projekte haben denselben Zielordner.';
    }
   }else paths.set(key,row);
  }
 }
 async function processJob(job,items,apply,offers){
  const {c,rows}=job;
  let reader;
  try{
   for(const row of items){
    await yieldTurn();
    await locked(c,async()=>{
     const check=()=>guard(job,row);
     const cfg=check();
     // The listing cache is shared within a read-only pass only. Recheck
     // ownership and all names on a fresh tree before every export.
     const drive=apply?await tree(cfg,check):(reader??=await tree(cfg));
     try{
      const project=projectFor(db,cfg,row.area,row.id,offers);
      const plan=await inspectProject(db,cfg,drive,project,check);
      if(apply&&plan.gaps.length){
       if(plan.base!==row.plan.base||plan.project!==row.plan.project||
          plan.gaps.some(path=>!row.plan.gaps.includes(path)))expired();
       await writeProject(db,cfg,drive,project,check,row.plan);
      }
      row.plan=plan;
      row.state=!apply&&plan.gaps.length?'missing':'ready';
     }catch(e){
      if(![400,404,409,413].includes(e.status))throw e;
      row.state='conflict';row.reason=userMessage(e);
     }
     check();
     job.done++;
    });
   }
   guard(job);
   if(catalog(db,c,job.areas).stamp!==job.stamp)expired();
   if(!apply)checkCollisions(rows);
   job.phase=apply?'finished':'checked';
   if(!apply&&rows.some(r=>r.state==='missing'))job.review=token();
   if(rows.length&&rows.every(r=>r.state==='ready')){
    db.prepare('INSERT OR REPLACE INTO filing_sync VALUES (?,?,?)').run(c,job.connector,Date.now());
   }
   if(apply)audit(db,job.user,c,'filing.sync',String(items.filter(r=>r.state==='ready').length));
  }catch(e){
   job.phase='failed';job.error=userMessage(e);
  }finally{
   job.expires=Date.now()+30*60*1000;
  }
 }
 function view(job){
  const {phase,done,total,review,error,unlinked,areas,rows}=job;
  const last=history.get(job.c,job.connector);
  const result={phase,done,total,review,error,unlinked,areas,last:last?.completed||null};
  if(!running(job)&&!error){
   result.items=rows.map(({area,number,title,state,reason,plan})=>({
    area,number,title,state,reason,path:plan?.base,pdfs:state==='missing'?plan.pdfs:undefined,
    folderMissing:state==='missing'&&plan.gaps.includes('/')
   }));
  }
  return result;
 }
 function request(s,{action,version,review}){
  const c=s.company.id,cfg=settings(c),areas=rights(s);
  if(!cfg?.provider||version!==cfg.version)expired();
  for(const [id,j] of jobs)if(!running(j)&&j.expires<=Date.now())jobs.delete(id);
  let job=jobs.get(c);
  const own=job?.session===s.hash&&job.version===version&&job.connector===cfg.connector&&job.areas.join()===areas.join();
  if(running(job)){
   if(action!=='syncStatus')fail(409,'Ein Abgleich läuft bereits.');
   return own?view(job):{phase:'busy'};
  }
  if(action==='syncStatus'){
   if(own&&job.phase!=='failed'&&catalog(db,c,areas).stamp!==job.stamp)jobs.delete(c);
   return own&&jobs.has(c)?view(job):{phase:'idle',last:history.get(c,cfg.connector)?.completed};
  }
  // Parse the shared quotation record once per pass, never once per quote.
  // guard() checks its revision on every item and before each remote write.
  const apply=action==='syncStart',offers=new Map();
  if(apply){
   if(!own||job.phase!=='checked'||!review||review!==job.review||catalog(db,c,areas,offers).stamp!==job.stamp)expired();
   guard(job);
  }else{
   job={c,connector:cfg.connector,version,areas,session:s.hash,user:s.user.id,...catalog(db,c,areas,offers)};
   jobs.set(c,job);
  }
  const items=apply?job.rows.filter(row=>row.state==='missing'):job.rows;
  Object.assign(job,{phase:apply?'syncing':'checking',done:0,total:items.length,review:undefined});
  void processJob(job,items,apply,offers);
  return view(job);
 }
 return {request,close:()=>jobs.clear()};
}
