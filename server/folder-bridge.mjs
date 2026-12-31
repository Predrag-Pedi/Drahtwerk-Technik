import {digest,token,fail} from './security.mjs';
// Bounded long poll. There are no upload bytes in the durable job queue.
export function folderBridge({db,body,json}){
 const channels=new Map();
 const offline=()=>Object.assign(Error('Ordnerdienst nicht erreichbar. Der Auftrag bleibt gespeichert.'),{status:503});
 function channel(id){
  if(!channels.has(id))channels.set(id,{seen:0,pending:new Map()});
  return channels.get(id);
 }
 function deliver(c){
  if(!c.wait)return;
  const job=[...c.pending.values()].find(j=>!j.sent);
  if(!job)return;
  job.sent=true;c.wait(job.payload);
 }
 async function poll(req,res){
  const key=req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
  const lookup=()=>key&&db.prepare("SELECT company_id FROM filing WHERE provider='local' AND secret=?").get(digest(key))?.company_id;
  const id=lookup();
  if(!id)fail(403,'Ungültiger Dienstschlüssel.');
  const result=await body(req,29*1024*1024);
  if(lookup()!==id)fail(403,'Ungültiger Dienstschlüssel.');
  const c=channel(id);
  if(!connected(id))db.prepare('UPDATE filing_jobs SET scheduled=?,error=NULL WHERE company_id=? AND error=?').run(Date.now(),id,'Warte auf Ordnerdienst');
  c.seen=Date.now();
  const device=result.device;
  if(device&&/^\d+\.\d+\.\d+$/.test(device.version)&&device.version.length<=24){
   const fault=['folder','write','read','login','denied','path','offline','locked','identity','link','rename','delete','notempty','session'].includes(device.fault)?device.fault:null;
   db.prepare(`UPDATE filing_devices SET seen=?,version=?,fault=? WHERE company_id=?
    AND (seen IS NULL OR seen<? OR version<>? OR fault IS NOT ?)`).run(c.seen,device.version,fault,id,c.seen-30000,device.version,fault);
  }
  if(result.ticket){
   const job=c.pending.get(result.ticket);
   if(job?.sent){
    if(result.error)job.reject(Object.assign(Error('Ordnerdienst meldet einen Fehler. Pfad, Zugriffsrechte und Dateinamen prüfen.'),{status:409}));
    else{
     if(['write','move','read'].includes(job.payload.op))db.prepare('UPDATE filing_devices SET transfer=?,seen=? WHERE company_id=?').run(c.seen,c.seen,id);
     job.resolve(result.value);
    }
   }
  }
  if(c.wait)c.wait({});
  return new Promise(resolve=>{
   const timeout=setTimeout(()=>finish({}),result.shortPoll===true?2000:18000);
   const finish=value=>{
    clearTimeout(timeout);
    if(c.wait===finish)c.wait=null;
    res.off('close',close);
    if(!res.destroyed)json(res,value);
    resolve();
   };
   const close=()=>finish({});
   res.once('close',close);c.wait=finish;deliver(c);
  });
 }
 function connected(id){return Date.now()-(channels.get(id)?.seen||0)<43000;}
 function connect(id){
  return payload=>new Promise((resolve,reject)=>{
   const c=channel(id),ticket=token();
   if(!connected(id)||c.pending.size>=10)return reject(offline());
   const end=fn=>value=>{clearTimeout(timeout);c.pending.delete(ticket);fn(value);};
   const timeout=setTimeout(()=>end(reject)(offline()),45000);
   c.pending.set(ticket,{payload:{...payload,ticket},resolve:end(resolve),reject:end(reject)});deliver(c);
  });
 }
 function clear(id){
  const c=channels.get(id);if(!c)return;
  c.wait?.({});for(const job of c.pending.values())job.reject(offline());channels.delete(id);
 }
 return {poll,connect,connected,clear,close(){for(const id of channels.keys())clear(id);}};
}
