import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';
import {setImmediate as yieldTurn} from 'node:timers/promises';
import {audit, object} from './db.mjs';
import {licence} from './pricing.mjs';
import {fail} from './security.mjs';
import {companyStorageBytes, companyStorageLimit} from './storage.mjs';
import {licenseActive, planAllows, swissDay} from '../platform/model.mjs';
import {FeedError, restFeed} from './vsas-rest.mjs';

const hour=3600000;
const zurich=new Intl.DateTimeFormat('de-CH',{timeZone:'Europe/Zurich',hour:'2-digit',hourCycle:'h23'});
function dueToday(timestamp,now){
  if(!timestamp||swissDay(new Date(timestamp))===swissDay(new Date(now)))return false;
  const hourPart=zurich.formatToParts(now).find(part=>part.type==='hour');
  return Number(hourPart.value)>=4;
}

export function vsasSettings(env=process.env, request=globalThis.fetch){
  if(!env.SCHALTBASE_VSAS_KEY||!env.SCHALTBASE_VSAS_FEED)return null;
  try{
    const key=Buffer.from(env.SCHALTBASE_VSAS_KEY,'base64');
    if(key.length!==32||key.toString('base64')!==env.SCHALTBASE_VSAS_KEY)throw Error();
    const feed=restFeed(JSON.parse(env.SCHALTBASE_VSAS_FEED),request);
    function vault(company){
      // Bind credentials to both tenant and destination, including the auth method.
      const aad=Buffer.from(JSON.stringify([company,feed.identity]));
      return {
        seal(value){
          const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
          cipher.setAAD(aad);
          const bytes=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
          return Buffer.concat([iv,cipher.getAuthTag(),bytes]);
        },
        open(value){
          try{
            const decipher=createDecipheriv('aes-256-gcm',key,value.subarray(0,12));
            decipher.setAuthTag(value.subarray(12,28));
            decipher.setAAD(aad);
            return JSON.parse(Buffer.concat([decipher.update(value.subarray(28)),decipher.final()]).toString());
          }catch{throw new FeedError('key');}
        }
      };
    }
    return {feed,vault};
  }catch{
    console.warn('VSAS deaktiviert. Serverkonfiguration prüfen.');
    return null;
  }
}

export function vsasService({db,clock,settings,body,json,freshSession,requireArea,requireRole}){
  let timer,closed=false,checking=false;
  const running=new Map();
  const read=id=>db.prepare('SELECT * FROM vsas_connections WHERE company_id=?').get(id);
  function eligible(id){
    const c=object(db,'companies',id);
    return !c?.internalWorkspace && licenseActive(c,swissDay(new Date(clock()))) && planAllows(licence(db,c),'offers');
  }
  function status(id,admin=false){
    const r=read(id);
    const error=r&&(!settings?'config':r.error);
    return {connected:Boolean(r),snapshot:r?.snapshot??null,count:r?.count??0,chunks:r?.chunks??0,updated:r?.updated??null,
      busy:Boolean(settings&&r?.run&&r.retry_at>clock()),stale:Boolean(error||dueToday(r?.updated,clock())),
      ...(admin?{enabled:eligible(id),auth:settings?.feed.auth??null,error:error??null,attempt:r?.attempt??null}:{})};
  }
  function transaction(action){
    db.exec('BEGIN IMMEDIATE');
    try{const out=action();db.exec('COMMIT');return out;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  function discardOther(id,snapshot){
    db.prepare('DELETE FROM vsas_chunks WHERE company_id=? AND snapshot IS NOT ?').run(id,snapshot);
  }
  async function sync(id,manual=false){
    if(closed||!settings||running.has(id)||!eligible(id))return;
    const run=randomUUID(),now=clock();
    const row=transaction(()=>{
      const r=read(id);
      if(!r||((r.run||!manual)&&r.retry_at>now))return;
      if(!manual&&r.snapshot&&!r.error&&!r.run&&!dueToday(r.updated,now))return;
      // Expired leases can leave unpublished chunks behind after a restart.
      discardOther(id,r.snapshot);
      db.prepare('UPDATE vsas_connections SET run=?,attempt=?,retry_at=? WHERE company_id=?')
        .run(run,now,now+20*60000,id);
      return r;
    });
    if(!row)return;
    const abort=new AbortController();
    running.set(id,abort);
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(15*60000)]);
    let bytes=0,chunks=0,count=0;
    try{
      const credentials=settings.vault(id).open(row.credentials);
      const insert=db.prepare('INSERT INTO vsas_chunks(company_id,snapshot,seq,data) VALUES (?,?,?,?)');
      for await(const page of settings.feed.pages(credentials,signal)){
        for(let pos=0;pos<page.length;pos+=1000){
          signal.throwIfAborted();
          if(closed||read(id)?.run!==run)return;
          if(!eligible(id))throw new FeedError('license');
          const part=page.slice(pos,pos+1000),data=JSON.stringify(part);
          count+=part.length;bytes+=Buffer.byteLength(data);
          if(bytes>companyStorageLimit)throw new FeedError('storage');
          insert.run(id,run,chunks++,data);
          await yieldTurn();
        }
      }
      signal.throwIfAborted();
      if(closed)return;
      transaction(()=>{
        if(read(id)?.run!==run)return;
        if(!eligible(id))throw new FeedError('license');
        if(!count)throw new FeedError('format');
        if(companyStorageBytes(db,id)-row.bytes+bytes>companyStorageLimit)throw new FeedError('storage');
        // Only the fully validated snapshot is ever visible to the offer tool.
        db.prepare(`UPDATE vsas_connections SET snapshot=?,updated=?,count=?,chunks=?,bytes=?,
          run=NULL,error=NULL,retry_at=0 WHERE company_id=?`).run(run,clock(),count,chunks,bytes,id);
        discardOther(id,run);
      });
    }catch(e){
      if(closed)return;
      transaction(()=>{
        if(read(id)?.run!==run)return;
        const error=e instanceof FeedError?e.message:'network';
        const delay=error==='network'?hour:24*hour;
        db.prepare('UPDATE vsas_connections SET error=?,run=NULL,retry_at=? WHERE company_id=?')
          .run(error,clock()+delay,id);
        discardOther(id,row.snapshot);
      });
    }finally{
      if(running.get(id)===abort)running.delete(id);
    }
  }
  const warn=()=>console.warn('VSAS-Aktualisierung konnte nicht abgeschlossen werden.');
  async function tick(){
    if(closed||checking||!settings)return;
    checking=true;
    try{
      const companies=db.prepare('SELECT company_id FROM vsas_connections WHERE retry_at<=?').all(clock());
      for(const {company_id:id} of companies){
        if(closed)return;
        await sync(id).catch(warn);
      }
    }finally{checking=false;}
  }
  function start(){
    if(!settings||timer)return;
    timer=setInterval(()=>tick().catch(warn),60000);
    timer.unref();
    tick().catch(warn);
  }
  function cancel(id){
    running.get(id)?.abort();
    running.delete(id);
  }
  function close(){
    closed=true;
    clearInterval(timer);
    for(const id of running.keys())cancel(id);
  }
  function developer(s){
    requireRole(s,'developer');
    if(s.support)fail(403,'Im Supportzugang nicht verfügbar.');
  }
  async function admin({req,res,id,method,s}){
    developer(s);
    const c=object(db,'companies',id);
    if(!c||c.internalWorkspace)fail(404,'Betrieb nicht gefunden.');
    if(method==='GET')return json(res,status(id,true));
    if(method==='DELETE'){
      cancel(id);
      db.prepare('DELETE FROM vsas_connections WHERE company_id=?').run(id);
      audit(db,s.user.id,id,'vsas.removed');
      return json(res,status(id,true));
    }
    if(!['PUT','POST'].includes(method))fail(405,'Methode nicht erlaubt.');
    const input=await body(req,8192);
    developer(freshSession(req,s));
    if(!settings)fail(503,'VSAS ist auf dem Server noch nicht eingerichtet.');
    if(!eligible(id))fail(409,'Der Betrieb benötigt eine aktive Offertenlizenz.');
    if(status(id).busy)fail(409,'Die Aktualisierung läuft bereits.');
    if(method==='PUT'){
      const login=typeof input.login==='string'?input.login.trim():'',password=input.password;
      if(typeof password!=='string'||!password.trim()||password.length>2048||/[\r\n\0]/.test(password)||
        (settings.feed.auth==='basic'?(!login||login.length>320||/[:\r\n\0]/.test(login)):Boolean(login)))
        fail(400,'Bitte die VSAS-Zugangsdaten prüfen.');
      const secret=settings.vault(id).seal({login,password});
      db.prepare(`INSERT INTO vsas_connections (company_id,credentials) VALUES (?,?)
        ON CONFLICT(company_id) DO UPDATE SET credentials=excluded.credentials,retry_at=0,run=NULL,error=NULL`)
        .run(id,secret);
      audit(db,s.user.id,id,'vsas.configured');
    }else{
      if(!read(id))fail(409,'Zuerst den VSAS-Zugang einrichten.');
      audit(db,s.user.id,id,'vsas.refresh');
    }
    sync(id,true).catch(warn);
    return json(res,status(id,true),202);
  }
  function catalog({res,path,method,s}){
    requireArea(s,'offers');
    if(method!=='GET')fail(405,'Methode nicht erlaubt.');
    const id=s.company.id;
    if(path==='/api/company/catalog/vsas')return json(res,status(id));
    const match=path.match(/^\/api\/company\/catalog\/vsas\/([\w-]+)\/(\d+)$/);
    if(!match)fail(404,'Katalogteil fehlt.');
    const row=db.prepare(`SELECT v.data FROM vsas_chunks v JOIN vsas_connections c
      ON c.company_id=v.company_id AND c.snapshot=v.snapshot WHERE v.company_id=? AND v.snapshot=? AND v.seq=?`)
      .get(id,match[1],Number(match[2]));
    if(!row)fail(409,'Der Katalog wurde geändert. Bitte neu laden.');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(row.data);
  }
  return {start,close,tick,admin,catalog};
}
