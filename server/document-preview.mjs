import {audit} from './db.mjs';
import {isDeepStrictEqual} from 'node:util';
import {fail,rateLimit,text} from './security.mjs';
import {validateOffer,priceMode} from '../offerten/core.mjs';
import {attachmentName} from '../offerten/document-data.mjs';
import {documentPdf} from './document-pdf.mjs';

const maxBytes=10*1024*1024;
const stale='Das Dokument wurde geändert. Bitte neu laden und vor dem Versand prüfen.';

// The API only renders the saved document. The browser builds the entire
// message locally and the user's email client handles the actual delivery.
export function documentPreview({db,json,body,requireArea,freshSession}){
 function stored(s,area,id){
  const row=db.prepare('SELECT data,revision FROM records WHERE company_id=? AND area=? AND id=?')
   .get(s.company.id,area,area==='offers'?'offers':id);
  const data=row&&JSON.parse(row.data);
  const source=area==='offers'?(Array.isArray(data)&&data.find(d=>d.id===id)):data;
  if(!source||source.id!==id)fail(404,'Gespeichertes Dokument nicht gefunden.');
  return {source,revision:row.revision,profile:area==='orders'?source.companyProfile||{}:s.company.profile||{}};
 }
 function author(s,area,id,profile){
  const company=s.company.id,kind=area==='orders'?'order':'offer',layout=profile.documentLayout;
  const owner=db.prepare('SELECT leader_id FROM project_owners WHERE company_id=? AND kind=? AND document_id=?').get(company,kind,id)
    ||db.prepare('SELECT leader_id FROM number_details WHERE company_id=? AND kind=? AND document_id=?').get(company,kind,id);
  const leader=owner?.leader_id?db.prepare('SELECT name FROM users WHERE company_id=? AND id=? AND deleted_at IS NULL').get(company,owner.leader_id)?.name:'';
  if(!layout?.[kind+'Signature']||s.support||s.permissions[area]!=='write'||(owner?.leader_id&&owner.leader_id!==s.user.id))return {leader};
  const slot=db.prepare('SELECT id,image FROM proof_images WHERE company_id=? AND slot=?');
  const signature=slot.get(company,'user:'+s.user.id),stamp=layout.stamp&&slot.get(company,'stamp');
  return {leader,signature,stamp,approval:signature?{signature:signature.id,stamp:stamp?.id||null}:null};
 }
 function permit(s,area,forDraft){
  requireArea(s,area,forDraft);
  if(forDraft&&s.support)fail(403,'Im Supportzugriff sind keine E-Mail-Entwürfe möglich.');
 }
 return async({req,res,method,s:session})=>{
  if(method!=='POST')fail(405,'Methode nicht erlaubt.');
  const b=await body(req,10*1024*1024);
  const s=freshSession(req,session);
  const {area,mode}=b;
  if(!['offers','orders'].includes(area)||mode!==priceMode(mode))fail(400,'Dokument und Preisanzeige prüfen.');
  const id=text(b.id,100);
  permit(s,area,b.mail===true);
  const {source,profile,revision}=stored(s,area,id);
  if(area==='orders'?revision!==b.revision:!isDeepStrictEqual({...source,vatRate:source.vatRate??8.1},b.source))fail(409,stale);
  const doc=area==='orders'?source:{...source,documentType:'offer'};
  rateLimit(db,'doc-preview:'+s.user.id,90);
  const person=author(s,area,id,profile);
  if(b.approvalOnly===true)return json(res,{approval:person.approval||null});
  if(b.sign&&(!person.approval||!isDeepStrictEqual(b.sign,person.approval)))fail(409,'Die Vorlage wurde inzwischen geändert. Bitte neu laden.');
  const authorInfo={leader:person.leader};
  if(b.sign)Object.assign(authorInfo,{signedBy:s.user.name,signature:person.signature.image,stamp:person.stamp?.image});
  let pdf;
  try{
   if(area==='offers')validateOffer(doc);
   pdf=await documentPdf(doc,mode,profile,authorInfo);
  }catch(error){
   if(['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_DLOPEN_FAILED'].includes(error.code)||error.message?.includes('native binding'))
    fail(503,'PDF-Dienst nicht installiert. Bitte die Serverinstallation prüfen.');
   fail(422,'PDF konnte nicht erstellt werden. Bitte Positionen, Firmenlogo und Dokumentumfang prüfen.');
  }
  if(pdf.length>maxBytes)fail(413,'Das PDF ist grösser als 10 MB.');
  const current=freshSession(req,s);
  permit(current,area,b.mail===true);
  if(b.sign){
   const live=stored(current,area,id);
   if(!isDeepStrictEqual(source,live.source)||!isDeepStrictEqual(profile,live.profile)||!isDeepStrictEqual(author(current,area,id,live.profile).approval,b.sign))fail(409,stale);
   audit(db,current.user.id,current.company.id,area==='orders'?'order.confirmationSigned':'offer.signed',id);
  }
  json(res,{filename:attachmentName(doc),pdf:pdf.toString('base64')});
 };
}
