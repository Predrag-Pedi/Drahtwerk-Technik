import {fail,digest} from './security.mjs';
import {folderPlan,pathKey,validName,cleanPart,maxFile} from '../platform/filing-model.mjs';
import {proofImages} from './proof-signing.mjs';
import {proofsFor,proofKinds,proofTitles} from '../platform/proof-model.mjs';
import {savedReportPdf} from './report-output.mjs';
import {documentPdf,deliveryPdf,proofPdf} from './document-pdf.mjs';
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
export function projectFor(db,config,area,id,offers){
 const {company_id:c,connector}=config;
 const source=area==='offers'&&offers?offers.get(id):recordFor(db,c,area,id);
 const linkFor=project=>db.prepare('SELECT * FROM filing_links WHERE company_id=? AND connector=? AND project=?').get(c,connector,project);
 if(area==='deliveries'){
  // One tracked directory per company and connector, with separate PDF ownership per note.
  const doc=source?.note,project='deliveries',stage='delivery';
  if(!doc?.number||doc.id!==id)missing();
  const link=linkFor(project),template=JSON.parse(link?.template||config.template);
  return {project,stage,source,doc,area,id,link,template,...folderPlan(template,stage,doc)};
 }
 if(area==='cad'?!source?.orderId:!source?.number)missing();
 const fromOffer=area==='offers'?db.prepare('SELECT order_id FROM order_sources WHERE company_id=? AND offer_id=?').get(c,id):null;
 const orderId=area==='orders'?id:area==='reports'||area==='cad'?source.orderId:fromOffer?.order_id;
 const order=orderId?recordFor(db,c,'orders',orderId):null;
 if(orderId&&!order)missing();
 const stage=order?'order':area==='reports'?'report':source.status==='cancelled'?'cancelled':'offer';
 const project=order?'o:'+order.sourceOfferId:area==='reports'?'r:'+id:'o:'+id;
 const doc=order||source;
 const link=linkFor(project);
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
 async function walk(path,create=false,optional=false){
  let d=root;
  for(const part of parts(path)){
   if(!validName(part))conflict();
   d=await (create?ensure(d,part):find(d,part));
   if(optional&&!d)return null;
   if(optional&&!d.folder)conflict();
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
 return {walk,lookup:path=>walk(path,false,true),place,find,children,write,read};
}
function pdfRecord(db,config,project,filename){
 const record=db.prepare('SELECT * FROM filing_pdfs WHERE company_id=? AND connector=? AND project=? AND filename=?')
  .get(config.company_id,config.connector,project,filename);
 if(!record)return;
 // Slips in the shared folder also track the exported bytes. Other records
 // keep their existing source hash. Local file IDs can be reused after deletion.
 const [source,size,checksum]=record.source.split(':');
 return {source,size,checksum,remote_id:record.remote_id};
}
function verifyPdf(file,prior){
 if(!prior||file.folder||file.uid!==prior.remote_id)conflict();
 if(prior.size!==undefined&&file.size!==Number(prior.size))conflict();
}

// Review uses exactly the destinations of the regular export, without
// rendering, downloading, moving or claiming anything in the storage root.
export async function inspectProject(db,config,tree,plan,check){
 const {base,project,link,folders}=plan;
 const root=await tree.lookup(base);
 if(link?link.base!==base||root?.uid!==link.remote_id:!!root)conflict();
 const dirs=new Map([['',root]]),gaps=[];
 if(!root)gaps.push('/');
 for(const {path} of folders){
  if(dirs.has(path))continue;
  const dir=root&&await tree.lookup(join(base,path));
  dirs.set(path,dir);
  if(!dir)gaps.push(path+'/');
 }
 let pdfs=0;
 await projectDocuments(db,config,plan,object(db,'companies',config.company_id),async(kind,p,name)=>{
  const {path}=folders.find(x=>x.kind===kind&&x.plant===(p?.id||''));
  const dir=dirs.get(path),file=dir&&await tree.find(dir,name);
  const filename=join(path,name);
  if(!file){gaps.push(filename);pdfs++;}
  else verifyPdf(file,pdfRecord(db,config,project,filename));
 },check);
 return {base,project,gaps,pdfs};
}

export async function syncProject(db,config,tree,area,id,check=()=>{}){
 return writeProject(db,config,tree,projectFor(db,config,area,id),check);
}

export async function writeProject(db,config,tree,plan,check,review=null){
 const {company_id:c,connector}=config;
 const company=object(db,'companies',c);
 if(!company||!company.internalWorkspace&&!licenseActive(company))fail(403,'Betrieb ist nicht aktiv.');
 const {order,link,template,project,base,folders,area}=plan;
 const params=[c,connector,project];
 if(area==='cad'||area==='deliveries'||review)check();
 if(review&&(base!==review.base||project!==review.project||link&&link.base!==base))conflict();
 const folder=review&&link?await tree.lookup(base):await tree.place(plan);
 if(review&&link&&folder?.uid!==link.remote_id)conflict();
 if(!link||link.base!==base||order&&!link.order_id){
  db.prepare(`INSERT INTO filing_links VALUES (?,?,?,?,?,?,?) ON CONFLICT(company_id,connector,project)
   DO UPDATE SET base=excluded.base,remote_id=excluded.remote_id,order_id=excluded.order_id`).run(...params,JSON.stringify(template),base,folder.uid,plan.orderId||null);
 }
 for(const path of new Set(folders.map(f=>f.path)))if(path)await tree.walk(join(base,path),true);
 async function store(kind,p,name,content,render){
  const dir=folders.find(x=>x.kind===kind&&x.plant===(p?.id||''));
  const filename=join(dir.path,name);
  const prior=pdfRecord(db,config,project,filename);
  const target=await tree.walk(join(base,dir.path));
  const existing=review||prior?await tree.find(target,name):null;
  if(existing)verifyPdf(existing,prior);
  if(review&&existing)return;
  if(review&&!review.gaps.includes(filename))conflict();
  const hash=digest(JSON.stringify(content));
  if(existing&&prior.source===hash){
   if(!fileKinds(db,config,project,dir.path)({name,uid:prior.remote_id}))
    rememberFile(db,config,project,dir,name,prior.remote_id,true);
   return;
  }
  // Only read the previous PDF when replacing it after a signature.
  if(existing&&prior.checksum){
   check();
   const original=await tree.read(target,name);
   if(digest(Buffer.from(original,'base64'))!==prior.checksum)conflict();
  }
  const bytes=await render();
  check();
  const item=await tree.write(target,name,Buffer.from(bytes),review?undefined:prior?.remote_id);
  rememberFile(db,config,project,dir,name,item.uid,true);
  const fingerprint=area==='deliveries'?[hash,bytes.length,digest(bytes)].join(':'):hash;
  db.prepare('INSERT OR REPLACE INTO filing_pdfs VALUES(?,?,?,?,?,?)').run(...params,filename,item.uid,fingerprint);
 }
 return projectDocuments(db,config,plan,company,store,check);
}

async function projectDocuments(db,config,plan,company,store,check){
 const {source,doc,order,area,id}=plan;
 const {company_id:c}=config;
 const profile=company.profile||{};
 function storeDelivery(note,brand){
  const name='Lieferschein '+cleanPart(note.number,92)+' – '+digest(note.id).slice(0,8)+'.pdf';
  return store('delivery',null,name,[note,brand],()=>deliveryPdf(note,brand));
 }
 if(area==='deliveries')return storeDelivery(doc,source.profile||profile);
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
 const {plantProofs,proofEdits,inventory,internalNotes,sourceOfferSnapshot,deliveryNotes=[],...confirmation}=order;
 for(const note of deliveryNotes)await storeDelivery(note,order.companyProfile||profile);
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
