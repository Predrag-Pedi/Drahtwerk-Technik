import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail,text,rateLimit} from './security.mjs';
import {bexioAPI,validId} from './bexio-api.mjs';
import {bexioWorker,contactInfo,searchContacts} from './bexio-sync.mjs';
import {customerSummary,setCustomerSync} from './bexio-customers.mjs';
import {stopDeliveries,retryableDeliveries} from './bexio-deliveries.mjs';

const errors={
 auth:'Bitte bexio erneut verbinden.',identity:'Die bexio-Firma konnte nicht ermittelt werden.',
 rights:'Bitte die Zugriffsrechte in bexio prüfen.',currency:'Bitte CHF in bexio einrichten.',
 limit:'bexio ist ausgelastet. Bitte später erneut versuchen.',network:'bexio ist gerade nicht erreichbar.',
 rejected:'bexio hat die Anfrage abgelehnt. Bitte die Einstellungen prüfen.'
};
function selection(b,rates,previous={}){
 const mode=b.mode;
 if(!['plant','total'].includes(mode))fail(400,'Bitte die Gruppierung wählen.');
 const tax=b.tax===0?{id:0,rate:0,label:'Ohne MWST'}:rates.find(t=>t.id===b.tax);
 if(!tax)fail(400,'Bitte den MWST-Satz auswählen.');
 const rounding=b.rounding??previous.rounding??'cent';
 if(!['cent','five'].includes(rounding))fail(400,'Bitte die Rundung wählen.');
 return {tax,mode,rounding};
}
export function bexioService({db,clock,settings,origin,body,json,requireArea,freshSession}){
 const api=bexioAPI({db,settings,origin,clock});
 const worker=bexioWorker({db,api,clock});
 const row=c=>db.prepare('SELECT * FROM bexio_connections WHERE company_id=?').get(c);
 const job=(c,id)=>db.prepare('SELECT * FROM bexio_jobs WHERE company_id=? AND offer_id=?').get(c,id);
 const check=s=>{
  if(!settings)fail(404,'bexio ist auf diesem Server noch nicht eingerichtet.');
  if(s.support||s.user.role!=='admin'&&!(s.user.role==='developer'&&s.company?.internalWorkspace))fail(403,'Nur für Firmenadministratoren.');
  requireArea(s,'offers',true);requireArea(s,'orders',true);requireArea(s,'customers');
 };
 function status(c){
  const link=row(c);
  if(!link?.secret)return {connected:false};
  const {mode,rates,tax,rounding='cent',deliveries=false,deliveryAccess=false}=JSON.parse(link.config);
  const jobs=db.prepare(`SELECT offer_id AS id,number,status,quote_nr AS quote,sale_nr AS sale,updated,
    COALESCE(json_extract(payload,'$.name'),(SELECT json_extract(r.data,'$.customer') FROM records r
     WHERE r.company_id=bexio_jobs.company_id AND r.area='orders' AND r.id=bexio_jobs.order_id)) AS customer,
    order_id IS NOT NULL AS ordered, ticket, comparison, rejection
   FROM bexio_jobs WHERE company_id=? AND status!='paused'
   ORDER BY (status IN ('draft','order')) ASC, updated DESC LIMIT 100`).all(c);
  for(const j of jobs){
   if(j.status==='rejected'&&j.rejection)j.rejection=JSON.parse(j.rejection);
   else delete j.rejection;
   if(!j.comparison||j.status==='queued'){delete j.comparison;continue;}
   const {kind,expected,actual}=JSON.parse(j.comparison);
   j.comparison={kind,expected,actual};
  }
  const notes=db.prepare(`SELECT note_id AS id,number,order_nr AS orderNumber,status,updated,remote_nr AS remote,ticket
    FROM bexio_deliveries WHERE company_id=? AND status!='paused'
    ORDER BY (status='draft'),updated DESC LIMIT 100`).all(c);
  for(const n of notes)n.retry=deliveries&&retryableDeliveries.includes(n.status);
  return {connected:true,name:link.name,mode,rates,tax:tax.id,rounding,authError:!!link.auth_error,jobs,
   customers:customerSummary(db,c),deliveries,deliveryAccess,notes};
 }
 function needsAttention(c){
  return !!settings&&!!db.prepare(`SELECT 1 FROM bexio_connections b WHERE company_id=? AND secret IS NOT NULL
    AND (auth_error OR EXISTS(SELECT 1 FROM bexio_jobs WHERE company_id=b.company_id AND status NOT IN ('draft','order','queued','paused','stopped'))
    OR EXISTS(SELECT 1 FROM bexio_customer_sync WHERE company_id=b.company_id AND status NOT IN ('queued','done'))
    OR EXISTS(SELECT 1 FROM bexio_deliveries WHERE company_id=b.company_id AND status NOT IN ('draft','queued','paused','waiting','stopped')) )`).get(c);
 }
 function connect(s,b){
  const c=s.company.id;
  const {remote,name,secret,rates,currency,owner,deliveries}=api.take(s,b.state);
  const current=row(c);
  if(current&&current.remote!==remote)fail(409,'Dieser Betrieb ist bereits einer anderen bexio-Firma zugeordnet. Bitte die ursprüngliche Firma verbinden.');
  const config=JSON.stringify({...selection(b,rates,JSON.parse(current?.config||'{}')),rates,currency,owner,deliveries,deliveryAccess:deliveries});
  db.prepare(`INSERT INTO bexio_connections(company_id,remote,name,generation,secret,config)
   VALUES(?,?,?,?,?,?) ON CONFLICT(company_id) DO UPDATE SET name=excluded.name,generation=excluded.generation,
   secret=excluded.secret,config=excluded.config,auth_error=0`).run(c,remote,name,randomUUID(),secret,config);
  db.prepare("UPDATE bexio_jobs SET due=?,status='queued' WHERE company_id=? AND status IN ('auth','rights','tax') AND sending IS NULL").run(clock(),c);
  api.invalidate(c);
  if(!deliveries)stopDeliveries(db,c);
  else db.prepare("UPDATE bexio_deliveries SET due=?,status='queued' WHERE company_id=? AND status IN ('auth','rights') AND sending=0").run(clock(),c);
  db.prepare("UPDATE bexio_customer_sync SET due=?,status='queued' WHERE company_id=? AND status IN ('auth','rights')").run(clock(),c);
  audit(db,s.user.id,c,'bexio.connected');
 }
 async function route({method,path,req,res,s,url}){
  check(s);
  const c=s.company.id,action=path.slice('/api/company/bexio'.length);
  if(!action&&method==='GET'){
   if(!url.searchParams.has('offer'))return json(res,status(c));
   const link=row(c),id=text(url.searchParams.get('offer'),200);
   const j=link?.secret&&job(c,id);
   return json(res,j?{status:link.auth_error?'auth':j.status,quote:j.quote_nr,sale:j.sale_nr}:{});
  }
  if(method!=='POST')fail(405,'Methode nicht erlaubt.');
  const b=await body(req,8192),guard=()=>check(freshSession(req,s));
  guard();
  if(action==='/begin'){
   rateLimit(db,'bexio-login:'+s.user.id,20);
   return json(res,api.begin(s,b.deliveries===true));
  }
  if(action==='/preview'){
   const preview=await api.preview(s,b.state,guard);
   const saved=JSON.parse(row(c)?.config||'{}');
   if(saved.mode)Object.assign(preview,{mode:saved.mode,tax:saved.tax.id,rounding:saved.rounding});
   return json(res,preview);
  }
  if(action==='/confirm'){
   connect(s,b);
   return json(res,status(c));
  }
  const link=row(c);
  if(!link?.secret)fail(409,'Bitte zuerst bexio verbinden.');
  if(action==='/disconnect'){
   api.invalidate(c);
   stopDeliveries(db,c);
   db.prepare('DELETE FROM bexio_customer_sync WHERE company_id=?').run(c);
   db.prepare('UPDATE bexio_connections SET secret=NULL,generation=?,auth_error=0 WHERE company_id=?').run(randomUUID(),c);
   db.prepare(`UPDATE bexio_jobs SET due=NULL,ticket=?,payload=NULL,comparison=NULL,rejection=NULL,status=CASE
    WHEN sending IS NOT NULL OR status='verify' THEN 'verify' ELSE 'paused' END
    WHERE company_id=? AND sale IS NULL`).run(randomUUID(),c);
   audit(db,s.user.id,c,'bexio.disconnected');
   return json(res,status(c));
  }
  if(action==='/settings'){
   const cfg=JSON.parse(link.config);
   Object.assign(cfg,selection(b,cfg.rates,cfg));
   db.prepare('UPDATE bexio_connections SET config=? WHERE company_id=?').run(JSON.stringify(cfg),c);
   db.prepare("UPDATE bexio_jobs SET due=?,status='queued' WHERE company_id=? AND status='tax' AND sending IS NULL").run(clock(),c);
   audit(db,s.user.id,c,'bexio.settings');
   return json(res,status(c));
  }
  if(action==='/customers-sync'||action==='/customers-stop'){
   requireArea(freshSession(req,s),'customers',true);
   if(action==='/customers-sync')rateLimit(db,'bexio-import:'+c,10,60000);
   setCustomerSync(db,s,action==='/customers-sync',clock());
   return json(res,status(c));
  }
  if(action==='/deliveries-on'||action==='/deliveries-off'){
   const cfg=JSON.parse(link.config);
   cfg.deliveries=action==='/deliveries-on';
   if(cfg.deliveries&&!cfg.deliveryAccess)fail(409,'Bitte die Berechtigung für Lieferungen in bexio bestätigen.');
   db.prepare('UPDATE bexio_connections SET config=? WHERE company_id=?').run(JSON.stringify(cfg),c);
   if(!cfg.deliveries)stopDeliveries(db,c);
   audit(db,s.user.id,c,cfg.deliveries?'bexio.deliveries.enabled':'bexio.deliveries.disabled');
   return json(res,status(c));
  }
  const id=text(b.id,200);
  if(action==='/delivery-retry'){
   const n=db.prepare('SELECT status,ticket FROM bexio_deliveries WHERE company_id=? AND note_id=?').get(c,id);
   if(!JSON.parse(link.config).deliveries||!n||n.ticket!==b.ticket||!retryableDeliveries.includes(n.status)||
    !db.prepare("UPDATE bexio_deliveries SET status='queued',due=?,ticket=? WHERE company_id=? AND note_id=? AND ticket=? AND sending=0 AND remote IS NULL")
     .run(clock(),randomUUID(),c,id,n.ticket).changes)fail(409,'Die Übertragung hat sich geändert. Bitte aktualisieren.');
   return json(res,status(c));
  }
  function current(){
   guard();
   const j=job(c,id);
   if(row(c)?.generation!==link.generation||!j||j.ticket!==b.ticket||!j.payload||j.sale||j.sending)
    fail(409,'Die Übertragung hat sich geändert. Bitte aktualisieren.');
   return j;
  }
  const j=current();
  if(action==='/confirm-rounding'){
   const comparison=j.comparison&&JSON.parse(j.comparison);
   if(j.status!=='rounding'||!j.order_id||!j.quote||!j.snapshot||!comparison?.proof||
      comparison.kind!=='rounding'||comparison.expected!==b.expected||comparison.actual!==b.actual)
    fail(409,'Die Übertragung hat sich geändert. Bitte aktualisieren.');
   db.exec('BEGIN IMMEDIATE');
   try{
    const result=db.prepare(`UPDATE bexio_jobs SET due=?,ticket=?,status='queued',comparison=?
     WHERE company_id=? AND offer_id=? AND ticket=? AND status='rounding' AND sale IS NULL AND sending IS NULL`)
     .run(clock(),randomUUID(),JSON.stringify({...comparison,confirmed:true}),c,id,j.ticket);
    if(!result.changes)fail(409,'Die Übertragung hat sich geändert. Bitte aktualisieren.');
    audit(db,s.user.id,c,'bexio.rounding.confirmed',id);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   return json(res,status(c));
  }
  if(action==='/retry'){
   if(!['difference','network','limit','rights','tax','rejected','conflict'].includes(j.status))
    fail(409,'Dieser Vorgang kann nicht erneut gestartet werden.');
   db.prepare("UPDATE bexio_jobs SET due=?,ticket=?,status='queued',comparison=NULL,rejection=NULL WHERE company_id=? AND offer_id=?").run(clock(),randomUUID(),c,id);
   return json(res,status(c));
  }
  if(j.status!=='match')fail(409,'Die Kundenzuordnung ist nicht mehr offen.');
  rateLimit(db,'bexio-contacts:'+s.user.id,80,60000);
  const request=(path,opts)=>api.request(link,path,{...opts,guard:current});
  if(action==='/search'){
   const term=text(b.term,150);
   if(!term)fail(400,'Bitte Suchbegriff eingeben.');
   const hits=await searchContacts(request,term.includes('@')?'mail':'name_1',term,'like');
   current();
   return json(res,{contacts:hits.map(contactInfo)});
  }
  if(action==='/match'&&validId(b.contact)){
   const contact=await request('/2.0/contact/'+b.contact);
   current();
   if(contact?.id!==b.contact)fail(409,'Der Kontakt ist nicht mehr verfügbar.');
   db.prepare(`INSERT INTO bexio_contacts VALUES(?,?,?) ON CONFLICT(company_id,customer)
    DO UPDATE SET contact=excluded.contact`).run(c,j.customer,b.contact);
   db.prepare("UPDATE bexio_jobs SET due=?,status='queued' WHERE company_id=? AND customer=? AND status='match'").run(clock(),c,j.customer);
   audit(db,s.user.id,c,'bexio.contact',id);
   return json(res,status(c));
  }
  fail(400,'Ungültige Aktion.');
 }
 let timer;
 return {
  start(){
   if(!settings)return;
   timer=setInterval(()=>{
    api.removeExpired();
    worker.tick().catch(()=>console.error('bexio-Auftragsprüfung fehlgeschlagen.'));
   },2000);
   timer.unref();
  },
  close(){clearInterval(timer);worker.close();api.clear();},
  returned:api.returned,needsAttention,tick:worker.tick,
  async handle(args){
   try{return await route(args);}
   catch(e){
    if(e.status)throw e;
    fail(502,errors[e.reason]||'Bitte die bexio-Verbindung prüfen.');
   }
  }
 };
}
