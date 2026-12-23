import {isDeepStrictEqual} from 'node:util';
import {fail,rateLimit,text,token,digest} from './security.mjs';
import {audit} from './db.mjs';
import {validateOffer,priceMode} from '../offerten/core.mjs';
import {attachmentName} from '../offerten/document-data.mjs';
import {singleAddress} from '../offerten/mail-data.mjs';
import {documentPdf} from './document-pdf.mjs';

// Operator-managed credentials only. A global sender requires explicit opt-in.
// A company ID always takes precedence over the shared mailbox.
export function smtpAccount(company,env=process.env){
 let accounts;
 try{accounts=JSON.parse(env.SCHALTBASE_SMTP_ACCOUNTS||'{}');}catch{return null;}
 if(!accounts||typeof accounts!=='object')return null;
 const entry=Object.hasOwn(accounts,company)?accounts[company]:accounts['*'];
 if(!entry?.host||!entry.user||!entry.pass||!singleAddress(entry.from))return null;
 const port=Number(entry.port||465);
 if(![465,587].includes(port))return null;
 return {from:entry.from,async deliver(mail){
  const {default:nodemailer}=await import('nodemailer');
  const transport=nodemailer.createTransport({
   host:entry.host,port,secure:port===465,requireTLS:true,tls:{minVersion:'TLSv1.2'},
   auth:{user:entry.user,pass:entry.pass},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:30000,
   disableFileAccess:true,disableUrlAccess:true
  });
  const result=await transport.sendMail(mail);
  if(result.accepted.length!==1)throw Error('Mail rejected');
 }};
}

const stale='Das Dokument wurde geändert. Bitte neu laden und vor dem Versand prüfen.';
const expired='Die Versandvorschau ist abgelaufen. Bitte das Versandfenster erneut öffnen.';
const ttl=10*60*1000;
const maxBytes=10*1024*1024;

export function documentDelivery({db,clock,json,body,requireArea,freshSession,account=smtpAccount}){
 // Retain the exact bytes that the author can inspect. Tokens can only be
 // consumed by the same session once. Nothing is written to the public tree.
 const drafts=new Map();
 function remove(id){
  clearTimeout(drafts.get(id)?.timer);drafts.delete(id);
 }
 function remember(session,draft){
  let bytes=draft.pdf.length;
  for(const [id,entry] of drafts){
   if(entry.session===session.hash||entry.expires<=clock())remove(id);
   else bytes+=entry.pdf.length;
  }
  while(bytes>32*1024*1024||drafts.size>=100){
   const [id,item]=drafts.entries().next().value;
   bytes-=item.pdf.length;remove(id);
  }
  const key=token();
  drafts.set(key,{...draft,session:session.hash,user:session.user.id,company:session.company.id,
   expires:clock()+ttl,timer:setTimeout(()=>remove(key),ttl).unref()});
  return key;
 }
 function stored(s,area,id){
  const row=db.prepare('SELECT data,revision FROM records WHERE company_id=? AND area=? AND id=?')
   .get(s.company.id,area,area==='offers'?'offers':id);
  const data=row&&JSON.parse(row.data);
  const source=area==='offers'?(Array.isArray(data)&&data.find(d=>d.id===id)):data;
  if(!source||source.id!==id)fail(404,'Gespeichertes Dokument nicht gefunden.');
  return {source,revision:row.revision,profile:area==='orders'?source.companyProfile||{}:s.company.profile||{}};
 }
 function permit(s,area,send){
  requireArea(s,area,send);
  if(send&&s.support)fail(403,'Im Supportzugriff ist kein E-Mail-Versand möglich.');
 }
 async function prepare(req,res,s,b){
  const {area,mode}=b;
  if(!['offers','orders'].includes(area)||mode!==priceMode(mode))fail(400,'Dokument und Preisanzeige prüfen.');
  const id=text(b.id,100);
  permit(s,area,b.mail===true);
  const {source,profile,revision}=stored(s,area,id);
  if(area==='orders'?revision!==b.revision:!isDeepStrictEqual({...source,vatRate:source.vatRate??8.1},b.source))fail(409,stale);
  const doc=area==='orders'?source:{...source,documentType:'offer'};
  const mailer=b.mail===true?account(s.company.id):null;
  rateLimit(db,'doc-preview:'+s.user.id,90);
  let pdf;
  try{
   if(area==='offers')validateOffer(doc);
   pdf=await documentPdf(doc,mode,profile);
  }catch(error){
   if(['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_DLOPEN_FAILED'].includes(error.code)||error.message?.includes('native binding'))
    fail(503,'PDF-Dienst nicht installiert. Bitte die Serverinstallation prüfen.');
   fail(422,'PDF konnte nicht erstellt werden. Bitte Positionen, Firmenlogo und Dokumentumfang prüfen.');
  }
  if(pdf.length>maxBytes)fail(413,'Das PDF ist grösser als 10 MB.');
  const current=freshSession(req,s);permit(current,area,b.mail===true);
  const filename=attachmentName(doc),replyTo=singleAddress(current.company.profile?.email)?current.company.profile.email:'';
  const draft=mailer?remember(current,{id,area,filename,pdf,signature:digest(JSON.stringify([source,profile])),from:mailer.from,replyTo}):null;
  json(res,{filename,pdf:pdf.toString('base64'),draft,from:mailer?.from||'',replyTo});
 }
 async function send(req,res,s,b){
  const item=drafts.get(b.draft);
  if(!item||item.session!==s.hash||item.company!==s.company.id||item.user!==s.user.id||item.expires<=clock())fail(409,expired);
  permit(s,item.area,true);
  const to=text(b.to,254),subject=text(b.subject,200),message=text(b.message,10000);
  if(!singleAddress(b.to)||!subject||/[\r\n]/.test(b.subject)||!message)fail(400,'Bitte Empfänger, Betreff und Nachricht prüfen.');
  const {source,profile}=stored(s,item.area,item.id);
  if(digest(JSON.stringify([source,profile]))!==item.signature)fail(409,stale);
  const mailer=account(s.company.id);
  if(!mailer||mailer.from!==item.from)fail(409,expired);
  rateLimit(db,'doc-mail:'+s.user.id,20);
  rateLimit(db,'company-mail:'+s.company.id,100);
  remove(b.draft);
  // The history needs only the tool and the number at the time of delivery.
  const target=item.area+':'+(source.number||item.id);
  try{
   await mailer.deliver({from:mailer.from,to,subject,text:message,replyTo:item.replyTo||undefined,
    attachments:[{filename:item.filename,content:item.pdf,contentType:'application/pdf'}]});
  }catch{
   audit(db,s.user.id,s.company.id,'document.mailError',target);
   fail(502,'Der Mailserver hat den Versand nicht bestätigt. Bitte vor einem erneuten Versuch den Versand prüfen.');
  }
  audit(db,s.user.id,s.company.id,'document.mailed',target);
  json(res,{sent:true});
 }
 return async({req,res,path,method,s})=>{
  if(method!=='POST')fail(405,'Methode nicht erlaubt.');
  const sending=path.endsWith('/send');
  const b=await body(req,sending?64*1024:10*1024*1024);
  if(!b||typeof b!=='object')fail(400,'Dokument prüfen.');
  await (sending?send:prepare)(req,res,freshSession(req,s),b);
 };
}
