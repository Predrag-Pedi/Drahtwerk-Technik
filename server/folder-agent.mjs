// SchaltBase Ordnerdienst · Node.js 24 · keine weiteren Pakete erforderlich.
// Der Dienst verbindet sich ausschliesslich ausgehend mit SchaltBase.
// SCHALTBASE_ORDNER und SCHALTBASE_SCHLUESSEL als Dienstumgebung konfigurieren.
import {realpath,lstat,readdir,mkdir,readFile,writeFile,rename,unlink,link} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';

const bad=()=>{throw Error('Ungültiger Ordner oder unerwartete Änderung.');};
const valid=s=>typeof s==='string'&&s.length&&s.length<=190&&s===s.trim()&&!s.startsWith('.')&&!s.endsWith('.')&&
 !/[\\/:*?"<>|\x00-\x1f]/.test(s)&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s);
const max=20*1024*1024;
export async function localDrive(directory){
 if(!directory)bad();
 const root=await realpath(directory);
 if(root===resolve(root,'..')||!(await lstat(root)).isDirectory())bad();
 async function pathFor(id){
  if(typeof id!=='string'||id.length>610)bad();
  let path=root;
  for(const part of id?id.split('/'):[]){
   if(!valid(part))bad();
   path=join(path,part);
   const st=await lstat(path);
   if(st.isSymbolicLink()||!st.isFile()&&!st.isDirectory()||st.isFile()&&st.nlink!==1)bad();
   if(await realpath(path)!==path||!path.startsWith(root+sep))bad();
  }
  return path;
 }
 async function entity(id){
  const path=await pathFor(id),st=await lstat(path,{bigint:true});
  return {name:id.split('/').at(-1),id,uid:st.dev+'-'+st.ino,folder:st.isDirectory(),size:Number(st.size),modified:new Date(Number(st.mtimeMs)).toISOString()};
 }
 async function absent(path){
  try{await lstat(path);bad();}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 return async({op,dir='',name,id,uid,data})=>{
  const target=await pathFor(dir);
  if(op==='list'){
   const out=[];
   for(const e of await readdir(target,{withFileTypes:true})){
    if(!valid(e.name)||!e.isDirectory()&&!e.isFile())continue;
    if(out.length>=3000)bad();
    const item=await entity([dir,e.name].filter(Boolean).join('/')).catch(()=>null);
    if(item)out.push(item);
   }
   return out;
  }
  if(op==='read'){
   const item=await entity(id);
   if(item.folder||item.size>max||item.uid!==uid)bad();
   return (await readFile(await pathFor(id))).toString('base64');
  }
  if(!valid(name))bad();
  const dest=join(target,name);
  if(op==='create')await mkdir(dest);
  else if(op==='move'){
   if(!id)bad();
   const item=await entity(id);
   if(!item.folder||item.uid!==uid)bad();
   await absent(dest);await rename(await pathFor(id),dest);
  }else if(op==='write'){
   const bytes=Buffer.from(data,'base64');
   if(bytes.length>max||!bytes.length)bad();
   const tmp=join(target,'.schaltbase-'+randomUUID()+'.tmp');
   await writeFile(tmp,bytes,{flag:'wx',mode:0o600});
   try{
    if(uid){
     const item=await entity([dir,name].filter(Boolean).join('/'));
     if(item.folder||item.uid!==uid)bad();
     await rename(tmp,dest);
    }else{
     // Atomic no-overwrite on normal volumes. Some NAS shares lack hard links.
     try{await link(tmp,dest);}catch(e){
      if(!['ENOSYS','EOPNOTSUPP','EPERM','EXDEV'].includes(e.code))throw e;
      await writeFile(dest,bytes,{flag:'wx',mode:0o600});
     }
    }
   }finally{await unlink(tmp).catch(()=>{});}
  }else bad();
  return entity([dir,name].filter(Boolean).join('/'));
 };
}

async function start(){
 const url=new URL('/api/filing-agent',process.env.SCHALTBASE_URL||'https://schaltbase.ch');
 if(url.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(url.hostname))bad();
 const run=await localDrive(process.env.SCHALTBASE_ORDNER);
 const key=process.env.SCHALTBASE_SCHLUESSEL;
 if(!key||key.length<40)throw Error('Dienstschlüssel fehlt.');
 let result={};
 console.log('Ordnerdienst gestartet. Ziel: '+url.origin);
 for(;;){
  try{
   const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(result)});
   if(!response.ok)throw Error();
   const job=await response.json();
   result={};
   if(!job.ticket)continue;
   try{result={ticket:job.ticket,value:await run(job)};}
   catch{result={ticket:job.ticket,error:true};console.warn('Ablage konnte nicht ausgeführt werden. Ordner und Berechtigungen prüfen.');}
  }catch{console.warn('SchaltBase nicht erreichbar oder Dienstschlüssel ungültig. Neuer Versuch in 10 Sekunden.');await sleep(10000);}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await start();
