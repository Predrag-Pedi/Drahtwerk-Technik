// SchaltBase · standalone Linux server connector. Only outbound HTTPS.
// App, private state and the project directory are separate Docker mounts.
import {createHash,randomBytes} from 'node:crypto';
import {lstat,readFile,writeFile,rename,unlink,realpath,readdir,open,constants} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {localDrive} from './folder-agent.mjs';

export const version='1.0.1';
const token=()=>randomBytes(32).toString('base64url');
const hash=b=>createHash('sha256').update(b).digest('hex');
const problem=reason=>{throw Object.assign(Error(reason),{reason});};
const sameFolder='Anderer Projektordner erkannt. Bitte die ursprüngliche Einbindung wiederherstellen.';
const invalid='Die Kopplung ist abgelaufen oder wurde abgebrochen. Im Firmenportal ein neues Paket erstellen.';
const confirmation='SchaltBase-Ordnerpruefung.txt';
const needsConfirmation='Ordnerprüfung erforderlich. Die Prüfdatei aus dem Update unter app in den bisherigen Projektordner kopieren. Die Kopplung bleibt erhalten.';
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

// On some Linux kernels stat returns ctime as birthtime. A probe already
// changes ctime. Only those volumes need a durable, non-secret anchor.
const identity=st=>(st.birthtimeNs>0n?st.birthtimeNs:st.dev)+'-'+st.ino;
const unstable=st=>st.birthtimeNs===0n||st.birthtimeNs===st.ctimeNs;
const anchorName=id=>'.schaltbase-ordner-'+id;
async function pin(root,saved){
 const id=token(),value=token();
 await writeFile(join(root,anchorName(id)),value,{flag:'wx',mode:0o600});
 saved.anchor={id,hash:hash(value)};
}

async function smallText(path){
 let file;
 try{
  file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const st=await file.stat();
  if(!st.isFile()||st.nlink!==1||st.size>512)problem(sameFolder);
  const buffer=Buffer.alloc(513);
  const {bytesRead}=await file.read(buffer);
  return buffer.toString('utf8',0,bytesRead);
 }catch(e){
  if(e.code==='ELOOP')problem(sameFolder);
  if(e.code!=='ENOENT')throw e;
 }finally{await file?.close();}
}

async function verifyFolder(root,st,saved,appDir){
 const [stamp,ino]=saved.root.split('-');
 if(ino!==String(st.ino))problem(sameFolder);
 if(saved.anchor){
  const {id,hash:expected}=saved.anchor;
  if(!/^[\w-]{43}$/.test(id))problem(sameFolder);
  const value=await smallText(join(root,anchorName(id)));
  if(!value||hash(value)!==expected)problem(sameFolder);
  return;
 }
 if(saved.root===identity(st))return;

 // Never change a binding on a timestamp discrepancy alone. For 1.0.0
 // require the same volume, inode, a ctime fallback and an independent
 // confirmation copied from this particular update into the known folder.
 if(!unstable(st)||saved.volume!==String(st.dev)||!/^\d{16,20}$/.test(stamp))problem(sameFolder);
 const proof=await smallText(join(appDir,confirmation));
 if(!/^SchaltBase [a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\n$/.test(proof||'')||await smallText(join(root,confirmation))!==proof)problem(needsConfirmation);
 await pin(root,saved);
 return true;
}
// Only report fixed categories and status codes. URLs, response bodies,
// exception text and credentials must never appear in DSM logs.
export function connectionIssue(e){
 if(Number.isInteger(e.status)&&e.status>=400&&e.status<=599)return 'HTTP '+e.status;
 if(e.name==='TimeoutError')return 'Zeitüberschreitung';
 if(e.name==='SyntaxError')return 'Ungültige Antwort von SchaltBase';
 const code=e.cause?.code||e.code;
 if(['ENOTFOUND','EAI_AGAIN'].includes(code))return 'DNS-Auflösung fehlgeschlagen';
 if(['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(code))return 'Zeitüberschreitung';
 if(['ECONNRESET','EPIPE','UND_ERR_SOCKET'].includes(code))return 'Verbindung während der Anfrage geschlossen';
 if(['ECONNREFUSED','EHOSTUNREACH','ENETUNREACH'].includes(code))return 'Server nicht erreichbar';
 if(/CERT|TLS|SSL|ISSUER|SELF_SIGNED/.test(code||''))return 'TLS-Zertifikat oder Systemzeit prüfen';
 return 'Netzwerkfehler';
}
function connection(origin,key){
 const dest=new URL(origin);
 if(dest.origin!==origin||dest.protocol!=='https:'&&!(dest.protocol==='http:'&&['127.0.0.1','localhost'].includes(dest.hostname)))problem('HTTPS-Adresse prüfen.');
 return async(route,body={})=>{
  const response=await fetch(new URL('/api/'+route,dest),{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
   signal:AbortSignal.timeout(route==='connector/server'?180000:50000),body:JSON.stringify(body)});
  if(!response.ok){
   await response.body?.cancel().catch(()=>{});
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

async function connect(root,setup,run,post,stage,previousAnchor){
 const request=(action,body)=>post('connector/server',{action,code:setup.code,...body});
 const info=await request('inspect');
 if(info.transfer!==setup.transfer)problem(invalid);
 const details={host:'NAS-Linux',folder:setup.folder,version};
 if(!info.transfer){
  const entries=await readdir(root);
  if(entries.some(n=>n!==previousAnchor&&!['@eaDir','#recycle','#snapshot','.DS_Store'].includes(n)))problem('Für eine neue Verbindung einen eigenen leeren Projektordner wählen.');
  await stage();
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
  const items=await metadata(run,paths);
  await stage();
  await request('connect',{...details,items});
 }finally{await unlink(marker);}
}

export async function prepare(root,privateDir,appDir=import.meta.dirname){
 const cfgFile=join(privateDir,'.geraet.json');
 const st=await directory(root),priv=await directory(privateDir);
 if(st.dev===priv.dev&&st.ino===priv.ino)problem('Dienstordner und Projektordner getrennt einbinden.');
 const id=st.dev+'-'+st.ino;
 let saved=await load(cfgFile),previousAnchor;
 if(saved&&!saved.active){
  // A committed switch may have lost its final HTTP reply. Check the
  // persisted key before retrying with a corrected path or a new code.
  try{
   await connection(saved.origin,saved.key)('connector/status');
  }catch(e){
   if(e.status!==403)throw e;
   if(saved.anchor&&saved.root.split('-')[1]===String(st.ino)){
    await verifyFolder(root,st,saved,appDir);
    previousAnchor=saved.anchor;
   }
   saved=null;
  }
 }
 if(saved){
  const confirmed=await verifyFolder(root,st,saved,appDir);
  if(confirmed||!saved.active){
   saved.active=true;
   await save(cfgFile,saved);
  }
  if(confirmed)console.log('Projektordner bestätigt. Die kopierte Prüfdatei kann entfernt werden.');
 }
 const volume=saved?.volume??String(st.dev);
 const run=await localDrive(root,{expectedRoot:id,hideNAS:true,volume});
 if(!saved){
  const setup=await load(join(privateDir,'start.json'));
  if(!setup?.code||typeof setup.folder!=='string')problem(invalid);
  await run({op:'probe'});
  saved={origin:setup.origin,root:identity(st),volume,key:token(),active:false};
  // Save the marker and key before the portal commits the switch. A lost
  // final response must not force another handover or lose the binding.
  const stage=async()=>{
   const after=await directory(root);
   if(after.dev!==st.dev||after.ino!==st.ino)problem(sameFolder);
   if(previousAnchor)saved.anchor=previousAnchor;
   else if(unstable(after))await pin(root,saved);
   else if(identity(after)!==saved.root)problem(sameFolder);
   await save(cfgFile,saved);
  };
  await connect(root,setup,run,connection(saved.origin,saved.key),stage,previousAnchor&&anchorName(previousAnchor.id));
  saved.active=true;
  await save(cfgFile,saved);
 }
 await unlink(join(privateDir,'start.json')).catch(e=>{if(e.code!=='ENOENT')console.warn('Bitte privat/start.json nach der Kopplung entfernen.');});
 return {run,post:connection(saved.origin,saved.key)};
}

export async function serve({run,post},signal,wait=sleep){
 let reply={},checked=0,fault='',shortUntil=0,interrupted=false;
 while(!signal.aborted){
  if(Date.now()-checked>=60000||fault){
   try{await run({op:'probe'});fault='';}
   catch{fault='folder';}
   checked=Date.now();
  }
  try{
   // Some reverse proxies end long requests early. After an interruption
   // fall back to shorter waits, keeping only one pending request at a time.
   const shortPoll=Date.now()<shortUntil;
   const job=await post('filing-agent',{...reply,device:{version,fault},shortPoll});
   if(!job||typeof job!=='object'||Array.isArray(job))throw new SyntaxError();
   if(interrupted)console.log('Verbindung zu SchaltBase wiederhergestellt.');
   interrupted=false;
   reply={};
   if(!job.ticket){
    if(shortPoll)await wait(2000);
    continue;
   }
   try{
    reply={ticket:job.ticket,value:await run(job)};
    if(job.op==='probe')fault='';
   }catch{
    reply={ticket:job.ticket,error:true};
    if(job.op==='probe')fault='folder';
    checked=0;
   }
  }catch(e){
   if(e.status===403)problem('HTTP 403. Zugriff abgelehnt. Kopplung im Firmenportal prüfen.');
   interrupted=true;
   const seconds=e.status===429?60:10;
   if(e.status!==429)shortUntil=Date.now()+600000;
   console.warn('Verbindung unterbrochen ('+connectionIssue(e)+'). Neuer Versuch in '+seconds+' Sekunden.');
   await wait(seconds*1000);
  }
 }
}

async function main(){
 process.umask(0o027);
 const privateDir='/privat',root='/projekte';
 if(!process.getuid()||!process.getgid())problem('Der Dienst braucht ein Konto ohne Root-Rechte.');
 const worker=await prepare(root,privateDir);
 console.log('Connector '+version+' eingerichtet. Im Firmenportal die Verbindung testen.');
 await serve(worker,new AbortController().signal);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(;;){
  try{await main();}
  catch(e){
   const reason=e.reason||(e.status===403?invalid:e.status===409?'Übernahme abgebrochen. Die Verbindung und den bisherigen Projektordner prüfen.':
    ['EPERM','EACCES','EROFS'].includes(e.code)?'Ordnerrechte prüfen. Der Besitzer von privat muss den Projektordner lesen und ändern dürfen.':
    e.status||e.cause?.code||e.name==='TimeoutError'?'Einrichtung unterbrochen ('+connectionIssue(e)+').':
    'Einrichtung noch nicht möglich. Internet, Ordner und bisherigen Connector prüfen.');
   console.error(reason);
   await sleep(60000);
  }
 }
}
