// SchaltBase · standalone Linux server connector. Only outbound HTTPS.
// App, private state and the project directory are separate Docker mounts.
import {createHash,randomBytes} from 'node:crypto';
import {lstat,readFile,writeFile,rename,unlink,realpath,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {localDrive} from './folder-agent.mjs';

const version='1.0.0';
const token=()=>randomBytes(32).toString('base64url');
const hash=b=>createHash('sha256').update(b).digest('hex');
const problem=reason=>{throw Object.assign(Error(reason),{reason});};
const sameFolder='Anderer Projektordner erkannt. Bitte die ursprüngliche Einbindung wiederherstellen.';
const invalid='Die Kopplung ist abgelaufen oder wurde abgebrochen. Im Firmenportal ein neues Paket erstellen.';
const directory=async path=>{
 const st=await lstat(path,{bigint:true});
 if(!st.isDirectory()||await realpath(path)!==resolve(path))problem(sameFolder);
 return st;
};

async function save(path,data){
 const tmp=path+'.'+token();
 await writeFile(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});
 try{await rename(tmp,path);}finally{await unlink(tmp).catch(()=>{});}
}
async function load(path){
 try{
  const st=await lstat(path);
  if(!st.isFile()||st.nlink!==1||st.size>4096)problem('Ungültige Dienstkonfiguration.');
  return JSON.parse(await readFile(path,'utf8'));
 }catch(e){if(e.code!=='ENOENT')throw e;}
}
function connection(origin,key){
 const dest=new URL(origin);
 if(dest.origin!==origin||dest.protocol!=='https:'&&!(dest.protocol==='http:'&&['127.0.0.1','localhost'].includes(dest.hostname)))problem('HTTPS-Adresse prüfen.');
 return async(route,body={})=>{
  const response=await fetch(new URL('/api/'+route,dest),{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
   signal:AbortSignal.timeout(route==='connector/server'?180000:50000),body:JSON.stringify(body)});
  if(!response.ok){
   await response.body?.cancel();
   throw Object.assign(Error('Ablage nicht erreichbar.'),{status:response.status});
  }
  return response.json();
 };
}

async function metadata(run,paths){
 if(!Array.isArray(paths)||paths.length>10000)problem(sameFolder);
 const dirs=new Map(),out=[];
 for(const path of paths){
  let dir='',entry;
  for(const name of path.split('/')){
   if(!dirs.has(dir))dirs.set(dir,await run({op:'list',dir}));
   const matches=dirs.get(dir).filter(x=>x.name.normalize('NFC').toLowerCase()===name.normalize('NFC').toLowerCase());
   if(matches.length!==1)problem(sameFolder);
   entry=matches[0];dir=entry.id;
  }
  const {uid,folder,size,modified}=entry;
  out.push({uid,folder,size,modified});
 }
 return out;
}

async function connect(root,setup,run,post){
 const request=(action,body)=>post('connector/server',{action,code:setup.code,...body});
 const info=await request('inspect');
 if(info.transfer!==setup.transfer)problem(invalid);
 const details={host:'NAS-Linux',folder:setup.folder,version};
 if(!info.transfer){
  const entries=await readdir(root);
  if(entries.some(n=>!['@eaDir','#recycle','#snapshot','.DS_Store'].includes(n)))problem('Für eine neue Verbindung einen eigenen leeren Projektordner wählen.');
  await request('connect',details);
  return;
 }
 // The Windows agent must be able to read the same one-time random file.
 // The proof is independent of the device key and the pairing code.
 const id=randomBytes(16).toString('hex'),value=randomBytes(32).toString('hex');
 const marker=join(root,'SchaltBase-Test-'+id+'.txt');
 await writeFile(marker,value,{flag:'wx',mode:0o640});
 try{
  const {paths}=await request('verify',{proof:{id,hash:hash(value)}});
  await request('connect',{...details,items:await metadata(run,paths)});
 }finally{await unlink(marker);}
}

export async function prepare(root,privateDir){
 const cfgFile=join(privateDir,'.geraet.json');
 const st=await directory(root),priv=await directory(privateDir);
 if(st.dev===priv.dev&&st.ino===priv.ino)problem('Dienstordner und Projektordner getrennt einbinden.');
 const id=st.dev+'-'+st.ino;
 // Synology uses Btrfs or ext4. Where supported, use creation time
 // together with the inode across reboots and the live device per request.
 const identity=st.birthtimeNs>0n?st.birthtimeNs+'-'+st.ino:id;
 let saved=await load(cfgFile);
 if(saved&&!saved.active){
  // A committed switch may have lost its final HTTP reply. Check the
  // persisted key before retrying with a corrected path or a new code.
  try{
   await connection(saved.origin,saved.key)('connector/status');
   saved.active=true;
   await save(cfgFile,saved);
  }catch(e){if(e.status!==403)throw e;saved=null;}
 }
 if(saved&&saved.root!==identity)problem(sameFolder);
 const volume=saved?.volume??String(st.dev);
 const run=await localDrive(root,{expectedRoot:id,hideNAS:true,volume});
 if(!saved){
  const setup=await load(join(privateDir,'start.json'));
  if(!setup?.code||typeof setup.folder!=='string')problem(invalid);
  await run({op:'probe'});
  saved={origin:setup.origin,root:identity,volume,key:token(),active:false};
  await save(cfgFile,saved);
  await connect(root,setup,run,connection(saved.origin,saved.key));
  saved.active=true;
  await save(cfgFile,saved);
 }
 await unlink(join(privateDir,'start.json')).catch(e=>{if(e.code!=='ENOENT')console.warn('Bitte privat/start.json nach der Kopplung entfernen.');});
 return {run,post:connection(saved.origin,saved.key)};
}

export async function serve({run,post},signal){
 let reply={},checked=0,fault='';
 while(!signal.aborted){
  if(Date.now()-checked>=60000||fault){
   try{await run({op:'probe'});fault='';}
   catch{fault='folder';}
   checked=Date.now();
  }
  try{
   const job=await post('filing-agent',{...reply,device:{version,fault}});
   reply={};
   if(!job.ticket)continue;
   try{
    reply={ticket:job.ticket,value:await run(job)};
    if(job.op==='probe')fault='';
   }catch{
    reply={ticket:job.ticket,error:true};
    if(job.op==='probe')fault='folder';
    checked=0;
   }
  }catch(e){
   if(e.status===403)problem('Die Verbindung wurde im Firmenportal getrennt. Bitte das Container-Projekt stoppen.');
   console.warn('Verbindung unterbrochen. Neuer Versuch in 10 Sekunden.');
   await sleep(10000);
  }
 }
}

async function main(){
 process.umask(0o027);
 const privateDir='/privat',root='/projekte';
 if(!process.getuid()||!process.getgid())problem('Der Dienst braucht ein Konto ohne Root-Rechte.');
 const worker=await prepare(root,privateDir);
 console.log('Connector eingerichtet. Im Firmenportal die Verbindung testen.');
 await serve(worker,new AbortController().signal);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(;;){
  try{await main();}
  catch(e){
   const reason=e.reason||(e.status===403?invalid:e.status===409?'Übernahme abgebrochen. Die Verbindung und den bisherigen Projektordner prüfen.':
    ['EPERM','EACCES','EROFS'].includes(e.code)?'Ordnerrechte prüfen. Der Besitzer von privat muss den Projektordner lesen und ändern dürfen.':
    'Einrichtung noch nicht möglich. Internet, Ordner und bisherigen Connector prüfen.');
   console.error(reason);
   await sleep(60000);
  }
 }
}
