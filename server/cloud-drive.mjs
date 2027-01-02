// Native, delegated cloud storage. Only the OAuth broker sees tokens. All item IDs
// used for files are resolved by walking the selected root on the server.
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {token,fail} from './security.mjs';
import {maxFile,validName} from '../platform/filing-model.mjs';

const graph='https://graph.microsoft.com/v1.0';
const google='https://www.googleapis.com/drive/v3';
const ms='https://login.microsoftonline.com/common/oauth2/v2.0/';
const folderMime='application/vnd.google-apps.folder';
const enc=encodeURIComponent;
const params=v=>new URLSearchParams(v).toString();
const unavailable=()=>fail(503,'Cloud-Speicher nicht erreichbar. Verbindung und Berechtigungen prüfen.');
const expired=()=>fail(409,'Bitte die Verbindung zum Cloud-Speicher erneuern.');
async function readBytes(response,limit){
 const chunks=[];let length=0;
 for await(const chunk of response.body){
  if((length+=chunk.length)>limit)fail(413,'Die Datei oder der Ordner ist zu gross.');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}
async function call(url,options={},binary=false){
 let response;
 try{
  response=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(30000)});
  // Graph returns a short-lived, preauthenticated CDN download. Never forward OAuth headers.
  if(binary===true&&response.status===302&&url.startsWith(graph+'/')){
   const dest=new URL(response.headers.get('location'));
   if(dest.protocol!=='https:'||!/\.(?:sharepoint\.com|sharepoint-df\.com|1drv\.com|live\.com|onedrive\.com|storage\.live\.com)$/i.test(dest.hostname))unavailable();
   response=await fetch(dest,{redirect:'error',signal:AbortSignal.timeout(30000)});
  }
 }catch{unavailable();}
 if(response.status===401||response.status===403)expired();
 if(response.status===409||response.status===412)fail(409,'Der Name ist bereits vergeben oder die Datei wurde geändert.');
 if(!response.ok)unavailable();
 if(binary==='upload'){
  const location=response.headers.get('location');
  if(!location||!location.startsWith('https://www.googleapis.com/upload/drive/v3/files'))unavailable();
  return location;
 }
 const bytes=await readBytes(response,binary?maxFile:8*1024*1024);
 if(binary)return bytes.toString('base64');
 try{return JSON.parse(bytes);}catch{unavailable();}
}
const googleFields='id,name,mimeType,size,modifiedTime,trashed,parents,driveId';
function entry(x){
 return {name:x.name,id:x.id,uid:x.id,folder:!!x.folder||x.mimeType===folderMime,
  size:Number(x.size||0),modified:x.lastModifiedDateTime||x.modifiedTime,etag:x.eTag};
}
export function cloudDrive(provider,access,driveId,checkAccess){
 const isGoogle=provider==='google',root=graph+'/drives/'+enc(driveId);
 const gApi=google+'/files',gOpt='supportsAllDrives=true&fields='+enc(googleFields);
 async function send(url,options={},binary=false){
  checkAccess?.();
  return call(url,{...options,headers:{Authorization:'Bearer '+access,...options.headers}},binary);
 }
 const json=(method,value)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
 return async({op,dir,id,oldDir,uid,name,data,etag,folderOnly})=>{
  if(op==='list'){
   const files=[];let page='';
   if(isGoogle&&!/^[\w-]+$/.test(dir))unavailable();
   for(let n=0;n<20;n++){
    const url=isGoogle?gApi+'?'+params({q:"'"+dir+"' in parents and trashed=false",pageSize:200,
     fields:'nextPageToken,files('+googleFields+')',supportsAllDrives:true,includeItemsFromAllDrives:true,...(page?{pageToken:page}:{})}):
     page||root+'/items/'+enc(dir)+'/children?$top=200&$select=id,name,size,folder,file,remoteItem,eTag,lastModifiedDateTime';
    if(!url.startsWith((isGoogle?google:graph)+'/'))unavailable();
    const result=await send(url);
    for(const item of (isGoogle?result.files:result.value)){
     if(item.remoteItem||item.mimeType==='application/vnd.google-apps.shortcut'||!validName(item.name))continue;
     const e=entry(item);
     if(!folderOnly||e.folder)files.push(e);
    }
    page=isGoogle?result.nextPageToken:result['@odata.nextLink'];
    if(!page)return files;
   }
   fail(413,'Der Ordner enthält zu viele Einträge.');
  }
  const gItem=gApi+'/'+enc(id),mItem=root+'/items/'+enc(id);
  if(op==='read')return send(isGoogle?gItem+'?alt=media&supportsAllDrives=true':mItem+'/content',{},true);
  if(op==='create')return entry(await (isGoogle?
   send(gApi+'?'+gOpt,json('POST',{name,parents:[dir],mimeType:folderMime})):
   send(root+'/items/'+enc(dir)+'/children',json('POST',{name,folder:{},'@microsoft.graph.conflictBehavior':'fail'}))));
  if(op==='move')return entry(await (isGoogle?
   send(gItem+'?'+gOpt+(oldDir===dir?'':'&addParents='+enc(dir)+'&removeParents='+enc(oldDir)),json('PATCH',{name})):
   send(mItem,json('PATCH',{parentReference:{id:dir},name}))));
  if(op!=='write')unavailable();
  const bytes=Buffer.from(data,'base64');
  if(!isGoogle){
   const path=uid?mItem+'/content':root+'/items/'+enc(dir)+':/'+enc(name)+':/content?@microsoft.graph.conflictBehavior=fail';
   return entry(await send(path,{method:'PUT',headers:{'Content-Type':'application/octet-stream',...(etag?{'If-Match':etag}:{})},body:bytes}));
  }
  const url='https://www.googleapis.com/upload/drive/v3/files';
  if(bytes.length>5*1024*1024){
   const start=await send(url+(uid?'/'+enc(id):'')+'?uploadType=resumable&'+gOpt,{
    method:uid?'PATCH':'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/octet-stream',
     'X-Upload-Content-Length':String(bytes.length)},body:JSON.stringify(uid?{}:{name,parents:[dir]})
   },'upload');
   checkAccess?.();
   return entry(await call(start,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:bytes}));
  }
  if(uid)return entry(await send(url+'/'+enc(id)+'?uploadType=media&'+gOpt,{method:'PATCH',body:bytes,headers:{'Content-Type':'application/octet-stream'}}));
  const boundary='sb'+token();
  const head='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name,parents:[dir]})+
   '\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n';
  return entry(await send(url+'?uploadType=multipart&'+gOpt,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},
   body:Buffer.concat([Buffer.from(head),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')])}));
 };
}

export function cloudBroker(origin,env=process.env,googleAllowed=()=>false){
 const flows=new Map(),cache=new Map();
 const callback=origin+'/api/filing-return';
 const key=Buffer.from(env.SCHALTBASE_DRIVE_KEY||'','base64');
 function credentials(provider){
  const g=provider==='google',prefix=g?'SCHALTBASE_GOOGLE_':'SCHALTBASE_MICROSOFT_';
  return {client_id:env[prefix+'CLIENT_ID'],client_secret:env[prefix+'CLIENT_SECRET']};
 }
 function enabled(provider){
  const c=credentials(provider);
  return ['microsoft','sharepoint','google'].includes(provider)&&key.length===32&&!!c.client_id&&!!c.client_secret;
 }
 function checkAccess(provider,company){
  if(provider==='google'&&!googleAllowed(company))fail(403,'Diese Ablage ist für deinen Betrieb nicht freigeschaltet.');
 }
 function seal(company,provider,secret){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(company+'|'+provider));
  return Buffer.concat([iv,cipher.update(secret,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
 }
 function unseal(company,provider,sealed){
  try{
   const b=Buffer.from(sealed,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
   d.setAAD(Buffer.from(company+'|'+provider));d.setAuthTag(b.subarray(-16));
   return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();
  }catch{expired();}
 }
 function begin(s,provider,site){
  checkAccess(provider,s.company.id);
  if(!enabled(provider))fail(409,'Die Cloud-Anmeldung ist für diesen Anbieter noch nicht eingerichtet.');
  let sitePath;
  if(provider==='sharepoint'){
   let url;
   try{url=new URL(site);}catch{}
   if(!url||url.protocol!=='https:'||!/^[\w-]+\.sharepoint\.com$/.test(url.hostname)||!/^\/(?:(?:sites|teams)\/[^/]+\/?)?$/.test(url.pathname))
    fail(400,'Bitte die SharePoint-Website angeben, z. B. https://betrieb.sharepoint.com/sites/Projekte');
   sitePath='/sites/'+url.hostname+':'+url.pathname;
  }
  for(const [k,v] of flows)if(v.expires<Date.now()||v.session===s.hash)flows.delete(k);
  const state=token(),verifier=token(),g=provider==='google';
  const scope=g?'https://www.googleapis.com/auth/drive':provider==='sharepoint'?'offline_access Files.ReadWrite.All Sites.Read.All':'offline_access Files.ReadWrite';
  flows.set(state,{session:s.hash,company:s.company.id,provider,verifier,sitePath,expires:Date.now()+900000});
  return {url:(g?'https://accounts.google.com/o/oauth2/v2/auth':ms+'authorize')+'?'+params({
   client_id:credentials(provider).client_id,response_type:'code',redirect_uri:callback,scope,state,
   code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',
   ...(g?{access_type:'offline',prompt:'consent'}:{prompt:'select_account'})})};
 }
 function returned(url,res){
  const state=url.searchParams.get('state'),flow=flows.get(state);
  if(!flow||flow.expires<Date.now()||flow.returned)expired();
  checkAccess(flow.provider,flow.company);
  flow.returned=true;
  flow.code=url.searchParams.get('code')||'';
  // Bounce through a same-site page: the existing session cookie stays SameSite=Strict.
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer'});
  res.end('<!doctype html><title>SchaltBase</title><script>location.replace("/portal.html?section=filing#'+state+'")</script>');
 }
 async function exchange(provider,fields){
  const t=await call(provider==='google'?'https://oauth2.googleapis.com/token':ms+'token',
   {method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params({...credentials(provider),...fields})});
  if(!t.access_token)expired();
  return t;
 }
 async function select(s,{state,action,index}){
  const f=flows.get(state);
  if(!f||f.session!==s.hash||f.company!==s.company.id||f.expires<Date.now())expired();
  // The server-side flow determines the provider, even if the client sends a different one.
  function checkFlow(){
   if(flows.get(state)!==f)expired();
   checkAccess(f.provider,f.company);
  }
  checkFlow();
  const g=f.provider==='google';
  if(action==='finish'){
   if(!f.code)expired();
   const code=f.code;delete f.code;
   const t=await exchange(f.provider,{grant_type:'authorization_code',code,redirect_uri:callback,code_verifier:f.verifier});
   checkFlow();
   if(!t.refresh_token)expired();
   f.access=t.access_token;f.secret=seal(s.company.id,f.provider,t.refresh_token);
   const get=url=>{checkFlow();return call(url,{headers:{Authorization:'Bearer '+f.access}});};
   if(f.sitePath){
    const site=await get(graph+f.sitePath);
    const drives=await get(graph+'/sites/'+enc(site.id)+'/drives');
    f.stack=[{name:'SharePoint',drives:drives.value.map(d=>({name:d.name,drive:d.id}))}];
   }else if(g){
    const r=await get(google+'/files/root?fields=id');
    const drives=await get(google+'/drives?pageSize=100');
    f.stack=[{name:'Google Drive',drives:[{name:'Meine Ablage',id:r.id},...(drives.drives||[]).map(x=>({id:x.id,name:x.name}))]}];
   }else{
    const r=await get(graph+'/me/drive/root');
    const drive=r.parentReference?.driveId||(await get(graph+'/me/drive?$select=id')).id;
    f.stack=[{name:'OneDrive',id:r.id,drive}];
   }
  }
  if(!f.stack)expired();
  if(action==='open'){
   if(!Number.isSafeInteger(index))expired();
   const selected=f.choices?.[index];
   if(!selected?.name)expired();
   const item={...selected};
   if(!item.id&&item.drive){
    const r=await call(graph+'/drives/'+enc(item.drive)+'/root',{headers:{Authorization:'Bearer '+f.access}});
    item.id=r.id;
   }
   if(!item.id)expired();
   f.stack.push(item);
  }
  if(action==='up'&&f.stack.length>1)f.stack.pop();
  const at=f.stack.at(-1),path=f.stack.map(x=>x.name).join(' / ');
  if(action==='bind'){
   if(!at.id)expired();
   flows.delete(state);
   return {provider:f.provider,root:at.id,drive:at.drive||'',secret:f.secret,path};
  }
  f.choices=at.drives||(await cloudDrive(f.provider,f.access,at.drive,checkFlow)({op:'list',dir:at.id,folderOnly:true})).map(x=>({...x,drive:at.drive}));
  checkFlow();
  return {state,path,canBind:!!at.id,back:f.stack.length>1,names:f.choices.map(x=>x.name)};
 }
 async function connect(config,update){
  const {provider,company_id:company,secret}=config;
  const check=()=>checkAccess(provider,company);
  check();
  if(!enabled(provider))expired();
  const hit=cache.get(company);
  if(hit?.secret===secret&&Date.now()<hit.expires)return cloudDrive(provider,hit.access,config.drive,check);
  const t=await exchange(provider,{grant_type:'refresh_token',refresh_token:unseal(company,provider,secret)});
  const next=t.refresh_token?seal(company,provider,t.refresh_token):secret;
  if(next!==secret)update(next);
  check();
  cache.set(company,{provider,secret:next,access:t.access_token,expires:Date.now()+Math.min(3000,Number(t.expires_in||3600)-90)*1000});
  return cloudDrive(provider,t.access_token,config.drive,check);
 }
 function clear(company,provider){
  if(!provider||cache.get(company)?.provider===provider)cache.delete(company);
  for(const [state,flow] of flows)if(flow.company===company&&(!provider||flow.provider===provider))flows.delete(state);
 }
 return {enabled,begin,returned,select,connect,clear};
}
