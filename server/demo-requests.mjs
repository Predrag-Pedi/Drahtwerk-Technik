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

// The queue belongs to the platform, never to a selected customer. A row
// stays here until the SMTP service accepts the message or a developer removes it.
export function demoRequests({db,clock,sendDemo,body,json,requireRole,freshSession}){
 const count=()=>db.prepare('SELECT COUNT(*) AS n FROM demo_requests').get().n;
 const recent=new Map();
 async function deliver(id){
  if(!sendDemo)return false;
  const now=clock(),lease=now+120000;
  const row=db.prepare('UPDATE demo_requests SET sending_until=? WHERE id=? AND sending_until<=? RETURNING company,email,message').get(lease,id,now);
  if(!row)return false;
  try{
   await sendDemo(row);
  }catch{
   db.prepare('UPDATE demo_requests SET sending_until=0 WHERE id=? AND sending_until=?').run(id,lease);
   return false;
  }
  db.prepare('DELETE FROM demo_requests WHERE id=? AND sending_until=?').run(id,lease);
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
   const {lastInsertRowid}=db.prepare('INSERT INTO demo_requests(created_at,company,email,message) VALUES(?,?,?,?)')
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
   const total=count();
   if(url.searchParams.get('count')==='1')return json(res,{total});
   const page=Math.min(Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1),Math.ceil(total/20)||1);
   const rows=db.prepare('SELECT id,created_at,company,email,message,sending_until>? AS sending FROM demo_requests ORDER BY id LIMIT 20 OFFSET ?')
    .all(clock(),(page-1)*20);
   return json(res,{total,page,rows,configured:Boolean(sendDemo)});
  }
  const match=path.match(/^\/api\/admin\/demo-requests\/([1-9][0-9]{0,14})$/);
  if(!match||!['DELETE','POST'].includes(method))fail(405,'Methode nicht erlaubt.');
  await body(req,1024);
  authorize(freshSession(req,s));
  const id=Number(match[1]);
  if(method==='DELETE'){
   if(!db.prepare('DELETE FROM demo_requests WHERE id=? AND sending_until<=?').run(id,clock()).changes){
    fail(409,'Anfrage bereits verarbeitet oder gerade im Versand.');
   }
  }else{
   if(!sendDemo)fail(503,'E-Mail-Versand noch nicht eingerichtet.');
   if(!await deliver(id))fail(409,'Versand nicht bestätigt. Bitte den Eingang aktualisieren.');
  }
  return json(res,{ok:true});
 }
 return {submit,manage,count};
}
