import {readFile} from 'node:fs/promises';
import {audit} from './db.mjs';
import {digest,token,fail,rateLimit,text} from './security.mjs';
import {cloudBroker} from './cloud-drive.mjs';
import {connectorService} from './connector.mjs';
import {version as nasVersion} from './server-agent.mjs';
import {folderBridge} from './folder-bridge.mjs';
import {scheduleFiling} from './filing-queue.mjs';
import {filingSync} from './filing-sync.mjs';
import {orderFolder} from './order-folders.mjs';
import {directoryTree,projectFor,syncProject,rememberFile,fileKinds} from './project-folders.mjs';
import {defaults,validateTemplate,maxFile,fileType,pathKey} from '../platform/filing-model.mjs';

const actions=['offers','orders','reports'];
const forbidden=()=>fail(403,'Keine Berechtigung für diese Ablage.');
const changed=()=>fail(409,'Die Ablage wurde inzwischen geändert. Bitte neu laden.');
const noFolder=()=>fail(409,'Projektordner noch nicht bereit. Bitte die Ablage aktualisieren.');
const userMessage=e=>[400,403,404,409,413,503].includes(e.status)?e.message:'Bitte die Verbindung und die Projektangaben prüfen.';

export function filingService({db,origin,body,json,requireArea,freshSession,release,pairSession,broker}){
 const bridge=folderBridge({db,body,json});
 const googleAllowed=c=>!!db.prepare('SELECT 1 FROM google_drive_access WHERE company_id=?').get(c);
 broker??=cloudBroker(origin,process.env,googleAllowed);
 const settings=c=>db.prepare('SELECT * FROM active_filing WHERE company_id=?').get(c);
 // A paused connection still occupies the slot until the company admin disconnects it.
 const binding=c=>db.prepare('SELECT * FROM filing WHERE company_id=?').get(c);
 function setGoogleTest(actor,c,enabled){
  if(typeof enabled!=='boolean')fail(400,'Ungültiger Status.');
  db.exec('BEGIN IMMEDIATE');
  try{
   if(!db.prepare("SELECT 1 FROM companies WHERE id=? AND json_type(data,'$.internalWorkspace') IS NOT 'true'").get(c))
    fail(404,'Betrieb nicht gefunden.');
   const result=db.prepare(enabled?'INSERT OR IGNORE INTO google_drive_tests(company_id) VALUES (?)':
    'DELETE FROM google_drive_tests WHERE company_id=?').run(c);
   if(result.changes){
    db.prepare("UPDATE filing SET version=version+1 WHERE company_id=? AND provider='google'").run(c);
    audit(db,actor,c,enabled?'company.googleDriveEnabled':'company.googleDriveDisabled',c);
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  if(!enabled)broker.clear(c,'google');
  return {enabled};
 }
 const locks=new Map();
 let stopped=false;
 async function locked(c,fn){
  const prev=locks.get(c)||Promise.resolve();
  const next=prev.then(fn,fn);
  locks.set(c,next);
  try{return await next;}finally{if(locks.get(c)===next)locks.delete(c);}
 }
 async function tree(config,guard){
  if(!config?.provider)noFolder();
  const {company_id:c,connector,provider}=config;
  const operation=provider==='local'?bridge.connect(c):await broker.connect(config,next=>{
   db.prepare('UPDATE filing SET secret=? WHERE company_id=? AND connector=? AND secret=?').run(next,c,connector,config.secret);
  });
  return directoryTree(config,async command=>{
   if(stopped||settings(c)?.connector!==connector)changed();
   if(command.op!=='list')guard?.();
   return operation(command);
  });
 }
 async function run(row){
  const {company_id:c,area,ref,ticket}=row;
  try{
   const config=settings(c);
   if(!config?.provider||!db.prepare('SELECT 1 FROM filing_jobs WHERE company_id=? AND ticket=?').get(c,ticket))return;
   const check=()=>{
    if((area==='cad'||area==='deliveries')&&!db.prepare('SELECT 1 FROM filing_jobs WHERE company_id=? AND ticket=?').get(c,ticket))changed();
   };
   await syncProject(db,config,await tree(config),area,ref,check);
   if(!stopped)db.prepare('UPDATE filing_jobs SET scheduled=NULL,error=NULL,updated=? WHERE company_id=? AND ticket=?').run(Date.now(),c,ticket);
  }catch(e){
   if(stopped)return;
   db.prepare('UPDATE filing_jobs SET scheduled=?,error=? WHERE company_id=? AND ticket=?')
    .run(e.status===404?null:Date.now()+60000,userMessage(e),c,ticket);
  }
 }
 function tick(){
  if(stopped)return;
  const rows=db.prepare(`SELECT j.* FROM filing_jobs j JOIN active_filing f USING(company_id)
    WHERE scheduled<=? AND provider IS NOT NULL ORDER BY scheduled LIMIT 30`).all(Date.now());
  // Claim atomically across workers. A crashed worker leaves a time-limited lease.
  for(const r of rows){
   if(locks.has(r.company_id))continue;
   if(settings(r.company_id)?.provider==='local'&&!bridge.connected(r.company_id)){
    // Give another process with a connected agent a chance to claim it.
    if(Date.now()-r.scheduled<5000)continue;
    db.prepare('UPDATE filing_jobs SET scheduled=?,error=? WHERE ticket=? AND scheduled=?')
      .run(Date.now()+15000,'Warte auf Ordnerdienst',r.ticket,r.scheduled);
    continue;
   }
   const claimed=db.prepare('UPDATE filing_jobs SET scheduled=? WHERE ticket=? AND scheduled=?').run(Date.now()+300000,r.ticket,r.scheduled);
   if(claimed.changes)locked(r.company_id,()=>run(r)).catch(()=>{});
  }
 }
 const timer=setInterval(tick,1000);timer.unref();
 function manage(s){
  if(s.support||!s.company||!['admin','developer'].includes(s.user.role)||
     s.user.role==='developer'&&!s.company.internalWorkspace)forbidden();
  const key=actions.find(k=>s.permissions[k]==='write');
  if(!key)forbidden();
  requireArea(s,key,true);
 }
 const connectors=connectorService({db,body,json,bridge,settings:binding,summary,locked,release,pairSession,manage});
 const sync=filingSync({db,settings,tree,locked,pairSession,manage,userMessage});
 function summary(c){
  const cfg=binding(c),allowGoogle=googleAllowed(c),paused=cfg?.provider==='google'&&!allowGoogle;
  return {template:cfg?JSON.parse(cfg.template):defaults(),version:cfg?.version||0,
   provider:paused?'':cfg?.provider||'',path:paused?'':cfg?.path||'',paused,
   online:cfg?.provider==='local'?bridge.connected(c):null,serverDevice:cfg?.provider==='local'&&cfg.drive==='server',
   nasVersion:cfg?.provider==='local'&&cfg.drive==='server'?nasVersion:undefined,
   installer:release?.version||null,installerBytes:release?.exe.length||0,testInstaller:!!release?.test,
   device:cfg?.provider==='local'?db.prepare('SELECT host,folder,version,paired,seen,transfer,fault FROM filing_devices WHERE company_id=?').get(c):undefined,
   available:{microsoft:broker.enabled('microsoft'),sharepoint:broker.enabled('sharepoint'),google:allowGoogle&&broker.enabled('google')},
   ...db.prepare('SELECT COUNT(*) AS waiting,COUNT(error) AS failed FROM filing_jobs WHERE company_id=? AND (scheduled IS NOT NULL OR error IS NOT NULL)').get(c)};
 }
 function authorize(s,area,write){
  if(s.support)forbidden();
  if(area==='cad')requireArea(s,'orders');
  else if(!actions.includes(area))forbidden();
  requireArea(s,area,write);
 }
 function groupAllowed(s,area,kind,write,order){
  if(area==='reports')return kind==='reports';
  if(area==='offers'&&kind!=='offer'){
   if(order)return false;
   if(!['customer','plans','other'].includes(kind)&&!kind.startsWith('extra:'))return false;
  }
  const key=kind==='offer'?'offers':kind==='reports'?'reports':area;
  return s.permissions[key]==='write'||!write&&s.permissions[key]==='read';
 }
 async function files(req,s,b,action){
  const {area}=b,id=text(b.id,200),c=s.company.id;
  const browsing=action==='browse'||b.trail!==undefined;
  if(browsing&&(area!=='orders'||!['browse','download'].includes(action)))forbidden();
  const write=['upload','retry'].includes(action);
  const check=()=>{s=freshSession(req,s);authorize(s,area,write);};
  check();
  const config=settings(c);
  if(!config?.provider){
   if(action==='info')return {active:false};
   noFolder();
  }
  const getPlan=()=>projectFor(db,config,area,id);
  const plan=getPlan();
  const allowed=(f,writing=false)=>{
   if(area==='cad')return ['schema','dispo'].includes(f.kind)&&Object.values(plan.source.plantIds).includes(f.plant)
    &&(!writing||s.permissions.orders==='write');
   return groupAllowed(s,area,f.kind,writing,plan.order);
  };
  if(action==='retry'){
   scheduleFiling(db,c,area,id);return {pending:true};
  }
  if(action==='info'){
   const row=db.prepare('SELECT scheduled,error,updated FROM filing_jobs WHERE company_id=? AND area=? AND ref=?').get(c,area,id);
   return {active:true,provider:config.provider,pending:!!row?.scheduled,error:row?.error,updated:row?.updated,
    path:plan.link?.base||plan.base,ready:!!plan.link,
    folders:plan.folders.filter(f=>allowed(f)).map(f=>({...f,write:allowed(f,true)&&s.permissions[area]==='write'}))};
  }
  if(!plan.link)noFolder();
  const f=browsing?null:plan.folders.find(x=>x.kind===b.kind&&x.plant===(b.plant||''));
  if(!browsing&&(!f||!allowed(f,write)))forbidden();
  const access=browsing?plan.folders.map(x=>allowed(x)):null;
  const drive=await tree(config);
  const base=await drive.walk(plan.link.base);
  if(base.uid!==plan.link.remote_id)changed();
  const browse=browsing?await orderFolder(db,config,plan,drive,base,b.trail,allowed):null;
  const path=browse?.path??f.path;
  const dir=browse?.dir??(path?await drive.walk(plan.link.base+'/'+path):base);
  const again=()=>{
   check();
   const current=getPlan();
   if(settings(c)?.connector!==config.connector||plan.stage!==current.stage||
      plan.link.remote_id!==current.link?.remote_id||plan.link.base!==current.link?.base)changed();
   if(browsing){
    if(JSON.stringify(current.folders)!==JSON.stringify(plan.folders)||plan.folders.some((x,i)=>allowed(x)!==access[i]))changed();
    return;
   }
   if(!allowed(f,write)||
     area==='cad'&&(current.orderId!==plan.orderId||!Object.values(current.source.plantIds).includes(f.plant))||
     !current.folders.some(x=>x.kind===f.kind&&x.plant===f.plant&&x.path===f.path))changed();
  };
  again();
  const shared=plan.folders.filter(x=>pathKey(x.path)===pathKey(path));
  const lookup=fileKinds(db,config,plan.project,path);
  // Renaming or moving a known file inside the order must not drop its tool permissions.
  const kinds=area==='orders'&&!write?new Map(db.prepare('SELECT remote_id,kind FROM filing_entries WHERE company_id=? AND connector=? AND project=?')
   .all(c,config.connector,plan.project).map(row=>[row.remote_id,row.kind])):null;
  function visible(entry){
   if(!entry||entry.folder)return;
   const tag=lookup(entry);
   // Unclassified files placed directly on the drive are visible only when
   // the caller can read every category sharing their directory.
   if(tag){
    if(!shared.some(x=>x.kind===tag.kind&&allowed(x)))return;
   }else{
    if(!(browse?.unclassified??shared.every(x=>allowed(x))))return;
    const kind=kinds?.get(entry.uid);
    if(kind&&!allowed({kind}))return;
   }
   const {name,size,modified}=entry;
   return {name,size,modified,kind:tag?.kind||(shared.length===1?shared[0].kind:''),generated:!!tag?.generated};
  }
  if(action==='list'||action==='browse'){
   const all=await drive.children(dir);
   again();
   const files=all.map(visible).filter(Boolean);
   return browsing?{files,folders:browse.folders(all),crumbs:browse.crumbs}:{files};
  }
  const name=text(b.name,175),type=fileType(name);
  if(action==='download'){
   const entry=await drive.find(dir,name);
   if(!visible(entry))forbidden();
   const data=await drive.read(dir,name);
   again();
   if(!visible(entry))forbidden();
   return {data,type};
  }
  if(action!=='upload')fail(400,'Unbekannte Aktion.');
  if(typeof b.data!=='string'||!b.data.length||b.data.length>Math.ceil(maxFile/3)*4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(b.data))
   fail(413,'Bitte eine Datei bis 20 MB auswählen.');
  const bytes=Buffer.from(b.data,'base64');
  if(type==='application/pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')fail(400,'Diese Datei ist kein PDF.');
  if(b.kind==='protocol'&&type!=='application/pdf')fail(400,'Bitte ein Prüfprotokoll im PDF-Format wählen.');
  // Never allow a manual file to replace an existing PDF or upload.
  const item=await drive.write(dir,name,bytes);
  rememberFile(db,config,plan.project,f,name,item.uid,false);
  audit(db,s.user.id,c,'filing.uploaded',area+':'+id);
  return {ok:true};
 }
 async function handle({req,res,method,s,path}){
  if(!s.company||s.support)forbidden();
  const c=s.company.id;
  if(method!=='POST')fail(405,'Methode nicht erlaubt.');
  const file=path==='/api/company/filing/files';
  if(!file)manage(s);
  const b=await body(req,file?29*1024*1024:96*1024),{action}=b;
  s=freshSession(req,s);
  if(file){
   authorize(s,b.area,['upload','retry'].includes(action));
   if(['upload','download'].includes(action))rateLimit(db,'filing:'+s.user.id,160);
   if(action==='browse')rateLimit(db,'filing-browse:'+s.user.id,120,60000);
   const fn=()=>files(req,s,b,action);
   return json(res,await (['info','retry'].includes(action)?fn():locked(c,fn)));
  }
  if(path!=='/api/company/filing')fail(404,'Nicht gefunden.');
  manage(s);
  if(action==='script')return json(res,{script:await readFile(new URL('./folder-agent.mjs',import.meta.url),'utf8')});
  if(action==='settings')return json(res,{...summary(c),...connectors.pairInfo(s)});
  if(['syncStatus','syncCheck','syncStart'].includes(action)){
   if(action!=='syncStatus')rateLimit(db,'filing-sync:'+s.user.id,30,60000);
   return json(res,sync.request(s,b));
  }
  if(action==='serverSetup'||action==='serverUpdate'){
   const [agent,drive]=await Promise.all(['server-agent','folder-agent'].map(name=>readFile(new URL('./'+name+'.mjs',import.meta.url),'utf8')));
   if(action==='serverUpdate'){
    const cfg=settings(c);
    if(cfg?.provider!=='local'||cfg.drive!=='server'||cfg.version!==b.version)changed();
    return json(res,{agent,drive,nasVersion});
   }
   return json(res,{...connectors.issue(s,b.version,true),agent,drive});
  }
  if(action==='pair')return json(res,connectors.issue(s,b.version));
  if(action==='cancelPair'){connectors.cancel(c,s.hash,b.expires);return json(res,summary(c));}
  if(action==='probe'){
   const cfg=summary(c);
   if(!cfg.device||!cfg.online)fail(409,'Der Connector ist nicht erreichbar.');
   rateLimit(db,'probe:'+s.user.id,30,60000);
   const ok=await bridge.connect(c)({op:'probe'});
   if(ok!==true)fail(409,'Ordnerzugriff prüfen.');
   return json(res,summary(c));
  }
  if(action==='begin'){
   rateLimit(db,'storage-oauth:'+s.user.id,20);
   return json(res,broker.begin(s,b.provider,b.site));
  }
  if(['finish','open','up'].includes(action))return json(res,await broker.select(s,b));
  if(!['save','local','bind','disconnect','retry'].includes(action))fail(400,'Unbekannte Aktion.');
  return json(res,await locked(c,async()=>{
   manage(freshSession(req,s));
   const old=binding(c);
   if((old?.version||0)!==b.version)changed();
   if(action==='retry'){
    db.prepare('UPDATE filing_jobs SET scheduled=?,error=NULL WHERE company_id=? AND error IS NOT NULL').run(Date.now(),c);
    return summary(c);
   }
   if(old?.provider&&['bind','local'].includes(action))fail(409,'Bitte zuerst die bestehende Verbindung trennen.');
   const template=action==='save'?validateTemplate(b.template):old?JSON.parse(old.template):defaults();
   let cfg=old||{},key;
   if(action==='local'){
    key=token();
    cfg={provider:'local',secret:digest(key),root:'',drive:'',path:'Firmenserver'};
   }
   if(action==='bind'){
    cfg=await broker.select(s,b);
    if(cfg.provider==='google'&&!googleAllowed(c))forbidden();
   }
   if(action==='disconnect')cfg={};
   connectors.cancel(c);
   if(action!=='save'){
    bridge.clear(c);broker.clear(c);
    db.prepare('DELETE FROM filing_devices WHERE company_id=?').run(c);
   }
   const connector=action==='save'?old?.connector:cfg.provider==='local'?
    'local':cfg.provider?digest([cfg.provider,cfg.drive,cfg.root].join('|')):null;
   db.prepare(`INSERT INTO filing(company_id,template,version,provider,secret,root,drive,path,connector)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id) DO UPDATE SET
    template=excluded.template,version=excluded.version,provider=excluded.provider,secret=excluded.secret,root=excluded.root,
    drive=excluded.drive,path=excluded.path,connector=excluded.connector`)
    .run(c,JSON.stringify(template),b.version+1,cfg.provider??null,cfg.secret??null,cfg.root??null,cfg.drive??null,cfg.path??null,connector??null);
   // Never replay queued company documents to a newly chosen external account.
   if(action!=='save'&&connector!==old?.connector)db.prepare('DELETE FROM filing_jobs WHERE company_id=?').run(c);
   audit(db,s.user.id,c,'filing.'+action);
   return {...summary(c),...(key?{key}:{})};
  }));
 }
 return {handle,connector:connectors.request,returned:broker.returned,poll:bridge.poll,tick,
  setGoogleTest,
  get googleDriveConfigured(){return broker.enabled('google');},
  close(){stopped=true;clearInterval(timer);sync.close();bridge.close();}};
}
