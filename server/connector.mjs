import {randomBytes,createHash,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {bundledConnectorKey} from './connector-key.mjs';
import {audit,object} from './db.mjs';
import {digest,fail,rateLimit,text} from './security.mjs';
import {inspectTransfer,prepareTransfer} from './connector-transfer.mjs';
import {defaults} from '../platform/filing-model.mjs';

// Only release artefacts are downloadable. The signing key never lives on the website.
export function releaseBundle(directory,publicKey,testMode=false,compressed=false){
 if(!publicKey)return null;
 try{
  const manifest=readFileSync(join(directory,'release.json'));
  const {version,sha256,signature,test=false}=JSON.parse(manifest);
  const bytes=readFileSync(join(directory,'SchaltBase-Setup.exe'+(compressed?'.gz':'')));
  const exe=compressed?gunzipSync(bytes,{maxOutputLength:40*1024*1024}):bytes;
  if(test!==testMode||!/^\d+\.\d+\.\d+$/.test(version)||exe.length>40*1024*1024||exe.toString('ascii',0,2)!=='MZ'||
     createHash('sha256').update(exe).digest('hex')!==sha256||
     !verify(null,Buffer.from('SchaltBase/windows-amd64/'+version+'/'+sha256),{key:Buffer.from(publicKey,'base64'),type:'spki',format:'der'},Buffer.from(signature,'base64')))throw Error();
  return {version,exe,manifest,test};
 }catch{console.warn('Windows-Paket fehlt oder seine Signatur ist ungültig.');return null;}
}

export function connectorRelease(root,origin,secure,env=process.env){
 const key=env.SCHALTBASE_CONNECTOR_PUBLIC_KEY;
 if(!secure&&env.SCHALTBASE_CONNECTOR_TEST==='1')return releaseBundle(join(root,'runtime/connector-test'),key,true);
 // A configured external release always wins. Never substitute a different
 // publisher or version if that release is missing or fails verification.
 if(key!==undefined)return releaseBundle(join(root,'runtime/connector'),key);
 if(!secure||new URL(origin).origin!=='https://schaltbase.ch')return null;
 return releaseBundle(join(root,'connector/bundle'),bundledConnectorKey,false,true);
}

const denied=()=>fail(403,'Kopplungscode ungültig oder abgelaufen.');
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const keyOf=req=>req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];

export function connectorService({db,body,json,bridge,settings,summary,locked,release,pairSession,manage}){
 // Codes are in memory only. Restart, logout, reissue and configuration changes invalidate them.
 const pending=new Map();
 function cancel(company,session,expires){
  const item=pending.get(company);
  if(!session||(item?.session===session&&item.expires===expires))pending.delete(company);
 }
 function issue(s,version,server=false){
  const id=s.company.id, old=settings(id);
  const device=server&&old?.provider==='local'&&old.drive!=='server'?summary(id).device:null;
  const transfer=!!device;
  if(transfer&&(!bridge.connected(id)||device.fault))fail(409,'Bitte zuerst den Windows-Connector verbinden und den Ordner prüfen.');
  if((old?.provider&&!transfer)||(old?.version||0)!==version)fail(409,'Bitte die Projektablage neu laden.');
  rateLimit(db,'pair-issue:'+s.user.id,20);
  const code=Array.from(randomBytes(16),b=>alphabet[b&31]).join('');
  const expires=Date.now()+600000;
  for(const [c,p] of pending)if(p.expires<=Date.now())cancel(c);
  pending.set(id,{hash:digest(code),expires,version,session:s.hash,user:s.user.id,server,transfer,previous:old?.secret});
  audit(db,s.user.id,id,'filing.pair-code');
  return {code:code.match(/.{4}/g).join('-'),expires,...(server?{server,transfer}:{})};
 }
 function lookup(code,server=false){
  const h=digest(text(code,32).replace(/[- ]/g,'').toUpperCase());
  const record=[...pending].find(([,p])=>p.hash===h);
  if(!record)denied();
  const [id,p]=record,old=settings(id),company=object(db,'companies',id);
  if(p.server!==server)denied();
  const current=pairSession(p.session);
  const changed=p.transfer?old?.provider!=='local'||old.secret!==p.previous:old?.provider;
  if(!current||current.company?.id!==id||current.user.id!==p.user||current.user.mustChangePassword||
    !company?.enabled||p.expires<=Date.now()||changed||(old?.version||0)!==p.version){cancel(id);denied();}
  try{manage(current);}catch{cancel(id);denied();}
  return {id,p,company:company.name,old};
 }
 async function request(req,res,path){
  if(path==='/api/connector/release.json'||path==='/api/connector/SchaltBase-Setup.exe'){
   if(!['GET','HEAD'].includes(req.method)||!release)fail(404,'Kein Windows-Paket verfügbar.');
   const setup=path.endsWith('.exe'),data=setup?release.exe:release.manifest;
   res.setHeader('Content-Length',data.length);
   res.writeHead(200,setup?{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="SchaltBase-Setup.exe"'}:{'Content-Type':'application/json'});
   return res.end(req.method==='HEAD'?undefined:data);
  }
  if(req.method!=='POST')fail(405,'Methode nicht erlaubt.');
  const server=path==='/api/connector/server';
  if(server)rateLimit(db,'server-pair:'+digest(req.socket.remoteAddress||''),60,60000);
  const b=await body(req,server?2*1024*1024:2048);
  if(path==='/api/connector/status'){
   const key=keyOf(req);
   const c=key&&db.prepare("SELECT company_id FROM filing WHERE provider='local' AND secret=?").get(digest(key))?.company_id;
   if(!c)fail(403,'Verbindung getrennt.');
   if(b.action==='probe'){
    rateLimit(db,'probe-device:'+c,30,60000);
    if(!summary(c).device||!bridge.connected(c)||await bridge.connect(c)({op:'probe'})!==true)fail(409,'Ordnerzugriff prüfen.');
   }
   const {online,device,waiting,failed}=summary(c);
   return json(res,{company:object(db,'companies',c)?.name,online,device,waiting,failed});
  }
  if(!server&&path!=='/api/connector/pair')fail(404,'Nicht gefunden.');
  rateLimit(db,'pair:'+digest(req.socket.remoteAddress||''),50,60000);
  const {id,company,p:issued}=lookup(b.code,server);
  if(b.action==='inspect')return json(res,{company,...(server?{transfer:issued.transfer}:{})});
  const key=keyOf(req);
  if(server&&issued.transfer&&key&&b.action==='verify'){
   return locked(id,async()=>{
    const {p,old}=lookup(b.code,true);
    const inspected=await inspectTransfer(db,old,bridge.connect(id),b.proof);
    if(lookup(b.code,true).p!==p)denied();
    p.inspection={...inspected,key:digest(key)};
    return json(res,{paths:inspected.paths});
   });
  }
  if(b.action!=='connect'||!key)denied();
  const host=text(b.host,80),folder=text(b.folder,190),version=text(b.version,24);
  if(!host||!folder||/[\/\\\r\n]/.test(host+folder)||!/^\d+\.\d+\.\d+$/.test(version))fail(400,'Geräteangaben prüfen.');
  return locked(id,async()=>{
   let apply;
   if(issued.transfer){
    const {p,old}=lookup(b.code,true);
    if(p.inspection?.key!==digest(key))denied();
    apply=await prepareTransfer(db,old,bridge.connect(id),p.inspection,b.items);
    if(p.inspection?.key!==digest(key))denied();
   }
   // Re-check after awaiting the per-company lock. Contending requests cannot redeem twice.
   db.exec('BEGIN IMMEDIATE');
   try{
    const {p,old}=lookup(b.code,server);
    const hash=digest(key);
    if(db.prepare("SELECT 1 FROM filing WHERE provider='local' AND secret=?").get(hash))denied();
    if(apply){
     apply();
     db.prepare("UPDATE filing SET version=version+1,secret=?,drive='server' WHERE company_id=?").run(hash,id);
    }else{
     db.prepare(`INSERT INTO filing(company_id,template,version,provider,secret,root,drive,path,connector)
     VALUES(?,?,?,'local',?,'',?,'Firmenserver',?)
     ON CONFLICT(company_id) DO UPDATE SET version=excluded.version,provider=excluded.provider,
     secret=excluded.secret,root='',drive=excluded.drive,path=excluded.path,connector=excluded.connector`)
      .run(id,old?.template||JSON.stringify(defaults()),p.version+1,hash,server?'server':'',(server?'server:':'windows:')+hash);
     db.prepare('DELETE FROM filing_jobs WHERE company_id=?').run(id);
    }
    db.prepare('INSERT OR REPLACE INTO filing_devices(company_id,host,folder,version,paired) VALUES(?,?,?,?,?)').run(id,host,folder,version,Date.now());
    audit(db,p.user,id,apply?'filing.transfer-server':server?'filing.server':'filing.windows',host);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   cancel(id);bridge.clear(id);
   return json(res,{company});
  });
 }
 return {issue,cancel,request,pairInfo:s=>{
  const item=pending.get(s.company.id);
  if(item?.session!==s.hash||item.expires<=Date.now())return {pairExpires:null};
  return {pairExpires:item.expires,serverPending:item.server};
 }};
}
