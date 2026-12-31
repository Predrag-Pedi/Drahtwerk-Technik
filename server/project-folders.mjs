import {fail,digest} from './security.mjs';
import {folderPlan,pathKey,validName,cleanPart,maxFile} from '../platform/filing-model.mjs';
import {proofImages} from './proof-signing.mjs';
import {proofsFor,proofKinds,proofTitles} from '../platform/proof-model.mjs';
import {savedReportPdf} from './report-output.mjs';
import {documentPdf,proofPdf} from './document-pdf.mjs';
import {object} from './db.mjs';
import {licenseActive} from '../platform/model.mjs';
import {validateOffer} from '../offerten/core.mjs';

const conflict=()=>fail(409,'Ordner oder Datei bereits vorhanden oder extern verschoben. Bitte den Speicherort prüfen.');
const parts=path=>path.split('/').filter(Boolean);
// Automatic PDFs and user uploads can share a physical directory. The category
// belongs to the file, not to the selector the caller used to get there.
export function rememberFile(db,config,project,f,name,uid,generated){
 db.prepare('INSERT OR REPLACE INTO filing_entries VALUES (?,?,?,?,?,?,?)')
  .run(config.company_id,config.connector,project,pathKey(join(f.path,name)),uid,f.kind,Number(generated));
}
export function fileKinds(db,config,project,path){
 const lookup=db.prepare('SELECT kind,generated FROM filing_entries WHERE company_id=? AND connector=? AND project=? AND filename=? AND remote_id=?');
 return item=>lookup.get(config.company_id,config.connector,project,pathKey(join(path,item.name)),item.uid);
}
const join=(...s)=>s.filter(Boolean).join('/');
const missing=()=>fail(404,'Dokument oder Ablage nicht gefunden.');

export function recordFor(db,c,area,id){
 const r=db.prepare('SELECT data FROM records WHERE company_id=? AND area=? AND id=?').get(c,area,area==='offers'?'offers':id);
 if(!r)return;
 const data=JSON.parse(r.data);
 return area==='offers'?data.find(x=>x.id===id):data;
}
export function projectFor(db,config,area,id){
 const {company_id:c,connector}=config;
 const source=recordFor(db,c,area,id);
 if(area==='cad'?!source?.orderId:!source?.number)missing();
 const fromOffer=area==='offers'?db.prepare('SELECT order_id FROM order_sources WHERE company_id=? AND offer_id=?').get(c,id):null;
 const orderId=area==='orders'?id:area==='reports'||area==='cad'?source.orderId:fromOffer?.order_id;
 const order=orderId?recordFor(db,c,'orders',orderId):null;
 if(orderId&&!order)missing();
 const stage=order?'order':area==='reports'?'report':source.status==='cancelled'?'cancelled':'offer';
 const project=order?'o:'+order.sourceOfferId:area==='reports'?'r:'+id:'o:'+id;
 const doc=order||source;
 const link=db.prepare('SELECT * FROM filing_links WHERE company_id=? AND connector=? AND project=?').get(c,connector,project);
 // A purged order never hands its directory to a second order or a reopened quotation.
 if(link?.order_id&&link.order_id!==orderId)conflict();
 const template=JSON.parse(link?.template||config.template);
 return {project,stage,source,order,orderId,doc,area,id,link,template,...folderPlan(template,stage,doc)};
}

// IDs are obtained only by looking up direct children of the configured root.
// Local IDs are relative paths. Stable identities survive project folder moves.
export function directoryTree(config,call){
 const cache=new Map();
 const root={id:config.root,folder:true};
 async function children(dir){
  if(!cache.has(dir.id)){
   const items=await call({op:'list',dir:dir.id});
   if(!Array.isArray(items))conflict();
   cache.set(dir.id,items.filter(x=>x&&validName(x.name)&&typeof x.id==='string'&&typeof x.uid==='string'));
  }
  return cache.get(dir.id);
 }
 async function find(dir,name){
  const items=(await children(dir)).filter(x=>pathKey(x.name)===pathKey(name));
  if(items.length>1)conflict();
  return items[0];
 }
 async function ensure(dir,name){
  const item=await find(dir,name);
  if(item&&!item.folder)conflict();
  if(item)return item;
  const created=await call({op:'create',dir:dir.id,name});
  if(!created?.folder||!created.uid)conflict();
  cache.get(dir.id).push(created);
  return created;
 }
 async function walk(path,create=false){
  let d=root;
  for(const part of parts(path)){
   if(!validName(part))conflict();
   d=await (create?ensure(d,part):find(d,part));
   if(!d?.folder)missing();
  }
  return d;
 }
 async function place(plan){
  const names=parts(plan.base),name=names.pop();
  const parent=await walk(join(...names),true);
  const target=await find(parent,name);
  if(!plan.link){
   if(target)conflict();
   return ensure(parent,name);
  }
  if(target){
   if(!target.folder||target.uid!==plan.link.remote_id)conflict();
   return target;
  }
  const prev=parts(plan.link.base),old=prev.pop();
  const from=await walk(join(...prev));
  const item=await find(from,old);
  if(!item?.folder||item.uid!==plan.link.remote_id)conflict();
  const moved=await call({op:'move',oldDir:from.id,dir:parent.id,id:item.id,uid:item.uid,name});
  cache.delete(from.id);cache.delete(parent.id);
  if(!moved?.folder||!moved.uid)conflict();
  return moved;
 }
 async function write(dir,name,bytes,owner){
  if(!validName(name)||bytes.length>maxFile||!bytes.length)fail(413,'Bitte eine Datei bis 20 MB auswählen.');
  const prior=await find(dir,name);
  if(prior&&(prior.folder||prior.uid!==owner))conflict();
  const item=await call({op:'write',dir:dir.id,id:prior?.id,uid:prior?.uid,etag:prior?.etag,name,data:bytes.toString('base64')});
  if(!item?.uid)conflict();
  cache.delete(dir.id);
  return item;
 }
 async function read(dir,name){
  const entry=await find(dir,name);
  if(!entry||entry.folder)missing();
  if(entry.size>maxFile)fail(413,'Bitte eine Datei bis 20 MB auswählen.');
  const data=await call({op:'read',id:entry.id,uid:entry.uid});
  if(typeof data!=='string'||data.length>28*1024*1024)conflict();
  return data;
 }
 return {walk,place,find,children,write,read};
}
export async function syncProject(db,config,tree,area,id,check=()=>{}){
 const {company_id:c,connector}=config;
 const company=object(db,'companies',c);
 if(!company||!company.internalWorkspace&&!licenseActive(company))fail(403,'Betrieb ist nicht aktiv.');
 const plan=projectFor(db,config,area,id);
 const {source,doc,order,link,template,project,base,folders}=plan;
 const params=[c,connector,project];
 if(area==='cad')check();
 const folder=await tree.place(plan);
 if(!link||link.base!==base||order&&!link.order_id){
  db.prepare(`INSERT INTO filing_links VALUES (?,?,?,?,?,?,?) ON CONFLICT(company_id,connector,project)
   DO UPDATE SET base=excluded.base,remote_id=excluded.remote_id,order_id=excluded.order_id`).run(...params,JSON.stringify(template),base,folder.uid,plan.orderId||null);
 }
 for(const path of new Set(folders.map(f=>f.path)))if(path)await tree.walk(join(base,path),true);
 async function store(kind,p,name,content,render){
  const dir=folders.find(x=>x.kind===kind&&x.plant===(p?.id||''));
  const filename=join(dir.path,name);
  const prior=db.prepare('SELECT * FROM filing_pdfs WHERE company_id=? AND connector=? AND project=? AND filename=?').get(...params,filename);
  const hash=digest(JSON.stringify(content));
  const target=await tree.walk(join(base,dir.path));
  if(prior?.source===hash&&(await tree.find(target,name))?.uid===prior.remote_id){
   if(!fileKinds(db,config,project,dir.path)({name,uid:prior.remote_id}))
    rememberFile(db,config,project,dir,name,prior.remote_id,true);
   return;
  }
  const bytes=await render();
  check();
  const item=await tree.write(target,name,Buffer.from(bytes),prior?.remote_id);
  rememberFile(db,config,project,dir,name,item.uid,true);
  db.prepare('INSERT OR REPLACE INTO filing_pdfs VALUES(?,?,?,?,?,?)').run(...params,filename,item.uid,hash);
 }
 const profile=company.profile||{};
 if(area==='cad'){
  const {fileDrawings}=await import('./cad-pdf.mjs');
  return fileDrawings(source,order,profile,store,check);
 }
 if(area==='reports'){
  const name='Regierapport '+cleanPart(source.number,94)+' – '+digest(id).slice(0,8)+'.pdf';
  await store('reports',null,name,[source,source.company||profile],()=>savedReportPdf(db,c,id,source,profile));
  return;
 }
 // Once accepted, the agreed quotation stays with the order. Further edits to
 // the original must not silently change that version.
 const quotation=order?.sourceOfferSnapshot||(!order?source:null);
 async function commercial(d,kind,brand,label){
  const n=cleanPart(d.number,95);
  const type=kind==='offer'?'offer':'order';
  const data={...d,documentType:type};
  const owner=db.prepare('SELECT leader_id FROM project_owners WHERE company_id=? AND kind=? AND document_id=?').get(c,type,d.id)
   ||db.prepare('SELECT leader_id FROM number_details WHERE company_id=? AND kind=? AND document_id=?').get(c,type,d.id);
  const leader=owner?.leader_id?db.prepare('SELECT name FROM users WHERE company_id=? AND id=? AND deleted_at IS NULL').get(c,owner.leader_id)?.name:'';
  await store(kind,null,label+' '+n+'.pdf',[data,brand,leader],()=>documentPdf(data,d.outputMode,brand,{archive:true,leader}));
 }
 if(quotation){
  validateOffer(quotation);
  await commercial(quotation,'offer',order?.companyProfile||profile,'Offerte');
 }
 if(!order||area==='offers')return;
 const {plantProofs,proofEdits,inventory,internalNotes,sourceOfferSnapshot,...confirmation}=order;
 await commercial(confirmation,'confirmation',order.companyProfile||profile,'Auftragsbestätigung');
 for(const plant of doc.plants){
  const form=proofsFor(doc,plant);
  for(const kind of proofKinds){
   const name=proofTitles[kind]+' '+cleanPart(plant.typeNumber||plant.name,75)+' Rev. '+(form.versions?.[kind]||1)+'.pdf';
   await store(kind,plant,name,[form.common,form[kind],plant,doc.number,doc.companyProfile],
    ()=>proofPdf(doc,plant,kind,proofImages(db,c,doc,plant)));
  }
 }
}
