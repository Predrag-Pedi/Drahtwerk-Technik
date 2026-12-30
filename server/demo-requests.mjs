import {audit,object} from './db.mjs';
import {swissDay} from '../platform/model.mjs';
import {demoStages,endingSoon,trialDays} from '../platform/demo-model.mjs';
import {digest,email as mailbox,fail,rateLimit,text} from './security.mjs';

export function demoFields(data){
 const company=text(data.company,100),message=text(data.message,700);
 if(!company||!message||/[\r\n]/.test(company))fail(400,'Bitte Firma und Nachricht ausfüllen.');
 const email=mailbox(text(data.email,160));
 if(!/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)){
  fail(400,'Gültige E-Mail-Adresse eingeben.');
 }
 return {company,email,message};
}

// SMTP delivery and follow-up are independent. The inbox is platform-only.
export function demoRequests({db,clock,sendDemo,body,json,requireRole,freshSession}){
 const count=()=>db.prepare("SELECT COUNT(*) AS n FROM demo_requests WHERE progress='new'").get().n;
 const queued=()=>db.prepare('SELECT COUNT(*) AS n FROM demo_requests WHERE sent_at IS NULL').get().n;
 const recent=new Map();
 async function deliver(id){
  if(!sendDemo)return false;
  const now=clock(),lease=now+120000;
  const row=db.prepare('UPDATE demo_requests SET sending_until=? WHERE id=? AND sent_at IS NULL AND sending_until<=? RETURNING company,email,message').get(lease,id,now);
  if(!row)return false;
  try{
   await sendDemo(row);
  }catch{
   db.prepare('UPDATE demo_requests SET sending_until=0 WHERE id=? AND sending_until=?').run(id,lease);
   return false;
  }
  db.prepare('DELETE FROM demo_requests WHERE id=? AND sending_until=? AND tracked=0').run(id,lease);
  db.prepare('UPDATE demo_requests SET sent_at=?,sending_until=0 WHERE id=? AND sending_until=?').run(clock(),id,lease);
  return true;
 }
 async function submit(req,res){
  // Never trust a visitor-supplied forwarding header or recipient.
  rateLimit(db,'demo:ip:'+digest(req.socket.remoteAddress||''),60);
  const data=demoFields(await body(req,8192));
  const now=clock(),key=digest(JSON.stringify(data));
  for(const [k,until] of recent)if(until<=now)recent.delete(k);
  if(!recent.has(key)){
   rateLimit(db,'demo:address:'+digest(data.email),4,3600000);
   rateLimit(db,'demo:total',120);
   const {lastInsertRowid}=db.prepare('INSERT INTO demo_requests(created_at,company,email,message,tracked) VALUES(?,?,?,?,1)')
    .run(now,data.company,data.email,data.message);
   recent.set(key,now+600000);
   // Acceptance means durably saved. A slow mail server must not block the form.
   if(sendDemo)deliver(lastInsertRowid).catch(()=>console.error('Demo-Anfrage für späteren Versand vorgemerkt.'));
  }
  return json(res,{ok:true},202);
 }
 function authorize(s){
  requireRole(s,'developer');
  if(s.support)fail(403,'Im Supportzugriff nicht verfügbar.');
 }
 async function manage({req,res,s,method,path,url}){
  authorize(s);
  if(path==='/api/admin/demo-requests'&&method==='GET'){
   const params=url.searchParams;
   if(params.get('overview')==='1'){
    const today=swissDay(new Date(clock()));
    const expiring=db.prepare('SELECT data FROM companies').all()
      .filter(r=>endingSoon(trialDays(JSON.parse(r.data),today))).length;
    return json(res,{total:count(),expiring});
   }
   if(params.get('count')==='1')return json(res,{total:queued()});
   // The original inbox endpoint continues to expose only unsent messages.
   const all=params.get('all')==='1',stage=params.get('stage')||'',term=(params.get('q')||'').trim().slice(0,120);
   const where=[],values=[];
   if(!all||stage==='unsent')where.push('sent_at IS NULL');
   if(stage&&stage!=='unsent'){
    if(!Object.hasOwn(demoStages,stage))fail(400,'Status prüfen.');
    where.push('progress=?');values.push(stage);
   }
   if(term){
    where.push("instr(lower(company||' '||email),lower(?))>0");values.push(term);
   }
   const from=' FROM demo_requests'+(where.length?' WHERE '+where.join(' AND '):'');
   const total=db.prepare('SELECT COUNT(*) AS n'+from).get(...values).n;
   const page=Math.min(Math.max(1,Number.parseInt(params.get('page'),10)||1),Math.ceil(total/20)||1);
   const rows=db.prepare('SELECT id,created_at,company,email,message,sent_at,progress,notes,company_id,revision,sending_until>? AS sending'+
      from+' ORDER BY id DESC LIMIT 20 OFFSET ?').all(clock(),...values,(page-1)*20);
   return json(res,{total,page,rows,pending:count(),configured:Boolean(sendDemo)});
  }
  const match=path.match(/^\/api\/admin\/demo-requests\/([1-9][0-9]{0,14})$/);
  if(!match||!['DELETE','POST','PUT'].includes(method))fail(405,'Methode nicht erlaubt.');
  const input=await body(req,12288);
  authorize(freshSession(req,s));
  const id=Number(match[1]);
  if(method==='PUT'){
   const progress=text(input.progress,20),notes=text(input.notes,2000);
   if(!Object.hasOwn(demoStages,progress))fail(400,'Status prüfen.');
   const companyId=text(input.companyId??'',80)||null;
   const company=companyId&&object(db,'companies',companyId);
   if(companyId&&(!company||company.internalWorkspace))fail(400,'Betrieb nicht gefunden.');
   if(!Number.isInteger(input.revision)||!db.prepare(`UPDATE demo_requests
       SET notes=?,progress=?,company_id=?,tracked=1,revision=revision+1 WHERE id=? AND revision=?`)
       .run(notes,progress,companyId,id,input.revision).changes)fail(409,'Anfrage wurde geändert. Bitte aktualisieren.');
   audit(db,s.user.id,null,'demo.updated',String(id));
  }else if(method==='DELETE'){
   if(!db.prepare('DELETE FROM demo_requests WHERE id=? AND sending_until<=? AND revision=?').run(id,clock(),input.revision??0).changes){
    fail(409,'Anfrage bereits verarbeitet oder gerade im Versand.');
   }
   audit(db,s.user.id,null,'demo.deleted',String(id));
  }else{
   if(!sendDemo)fail(503,'E-Mail-Versand noch nicht eingerichtet.');
   if(!await deliver(id))fail(409,'Versand nicht bestätigt. Bitte den Eingang aktualisieren.');
  }
  return json(res,{ok:true});
 }
 return {submit,manage,count};
}
