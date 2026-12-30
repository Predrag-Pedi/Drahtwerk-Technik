import {isDeepStrictEqual} from 'node:util';
import {audit} from './db.mjs';
import {fail,rateLimit,text} from './security.mjs';
import {attachmentName} from '../offerten/document-data.mjs';
import {reportPdf} from './document-pdf.mjs';

function active(db,s){
 const layout=s.company.profile?.documentLayout;
 if(!layout?.reportSignature||s.support||s.permissions.reports!=='write')return null;
 const slot=key=>db.prepare('SELECT id FROM proof_images WHERE company_id=? AND slot=?').get(s.company.id,key)?.id;
 const signature=slot('user:'+s.user.id);
 return signature?{signature,stamp:layout.stamp?slot('stamp')||null:null}:null;
}

// Only within the same transaction as the customer's signature. Copies never inherit a seal.
export function sealReport(db,s,id,r,consent){
 if(r.status!=='signed'||!isDeepStrictEqual(consent,active(db,s)))fail(409,'Die Vorlage wurde inzwischen geändert. Bitte neu laden.');
 db.prepare('INSERT INTO report_seals(company_id,report_id,signature,stamp) VALUES (?,?,?,?)')
  .run(s.company.id,id,consent.signature,consent.stamp);
 r.signature.employeeSigned=true;
 audit(db,s.user.id,s.company.id,'report.signed',id);
}
export function savedReportPdf(db,company,id,r,profile,print=false){
 const author={};
 if(r.signature?.employeeSigned){
  const seal=db.prepare(`SELECT u.image AS signature,c.image AS stamp FROM report_seals p
   JOIN proof_images u ON u.company_id=p.company_id AND u.id=p.signature
   LEFT JOIN proof_images c ON c.company_id=p.company_id AND c.id=p.stamp
   WHERE p.company_id=? AND p.report_id=?`).get(company,id);
  if(!seal)fail(409,'Unterschrift nicht mehr verfügbar.');
  Object.assign(author,seal,{signedBy:r.signature.recordedBy});
 }
 return reportPdf(r,profile,author,print);
}
export async function reportOutput({db,s,req,res,method,body,json,requireArea,freshSession}){
 if(method!=='POST')fail(405,'Methode nicht erlaubt.');
 const b=await body(req,8*1024*1024);
 const check=()=>{
  s=freshSession(req,s);
  requireArea(s,'reports',!!(b.mail||b.approvalOnly));
  if(s.support&&(b.mail||b.approvalOnly))fail(403,'Im Supportzugriff nicht verfügbar.');
 };
 check();
 rateLimit(db,'report-preview:'+s.user.id,90);
 if(b.approvalOnly)return json(res,{approval:active(db,s)});
 const id=text(b.id,200);
 const read=()=>db.prepare("SELECT data FROM records WHERE company_id=? AND area='reports' AND id=?").get(s.company.id,id)?.data;
 const source=read();
 if(!source)fail(404,'Rapport nicht gefunden.');
 const r=JSON.parse(source);
 if(!isDeepStrictEqual(r,b.source))fail(409,'Der Rapport wurde inzwischen geändert. Bitte neu laden.');
 let output;
 try{output=await savedReportPdf(db,s.company.id,id,r,s.company.profile,b.print===true);}
 catch(e){
  if(e.status)throw e;
  if(['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_DLOPEN_FAILED'].includes(e.code)||e.message?.includes('native binding'))
   fail(503,'PDF-Dienst nicht installiert. Bitte die Serverinstallation prüfen.');
  fail(422,'PDF konnte nicht erstellt werden. Bitte Positionen, Firmenlogo und Dokumentumfang prüfen.');
 }
 check();
 if(read()!==source)fail(409,'Der Rapport wurde inzwischen geändert. Bitte neu laden.');
 if(b.print===true)return json(res,{pages:output});
 if(output.length>10*1024*1024)fail(413,'Das PDF ist grösser als 10 MB.');
 json(res,{filename:attachmentName({...r,documentType:'report'}),pdf:output.toString('base64')});
}
