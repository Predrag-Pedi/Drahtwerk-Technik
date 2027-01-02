import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail,rateLimit,text} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {proofImages,signatureChanges} from './proof-signing.mjs';

// Render before acquiring the write lock, while the original seals still exist.
// The caller verifies the plant version again inside the committing transaction.
export async function previousProofs(db,s,order,plant,prior,value,request){
 const keys=signatureChanges(s,prior,value,request);
 if(!keys.length)return [];
 const {proofPdf}=await import('./document-pdf.mjs');
 const images=proofImages(db,s.company.id,order,plant),files=[];
 for(const kind of keys){
  const {name,at}=prior[kind].signed,version=prior.versions?.[kind]||1;
  const pdf=await proofPdf(order,plant,kind,images);
  files.push({kind,version,name,at,pdf});
 }
 return files;
}

export function addProofFile(db,company,order,plant,{kind,version,name,at,pdf}){
 if(companyStorageBytes(db,company)+pdf.length>companyStorageLimit)fail(413,'Speichergrenze des Betriebs erreicht.');
 db.prepare('INSERT INTO proof_files(company_id,order_id,plant_id,id,kind,version,name,created_at,pdf) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(company,order,plant,randomUUID(),kind,version,name,at,pdf);
}

export async function proofFiles({db,s,req,method,id,file,record,body,freshSession,requireArea,atomic,clock}){
 const company=s.company.id;
 function order(session){
  requireArea(session,'orders',method!=='GET');
  const row=record(company,'orders',id);
  if(!row)fail(404,'Auftrag nicht gefunden.');
  return JSON.parse(row.data);
 }
 order(s);
 if(method==='GET'){
  if(!file)return db.prepare(`SELECT id,plant_id AS plantId,kind,version,name,created_at AS createdAt,length(pdf) AS size
    FROM proof_files WHERE company_id=? AND order_id=? ORDER BY created_at DESC`).all(company,id);
  const row=db.prepare('SELECT pdf FROM proof_files WHERE company_id=? AND order_id=? AND id=?').get(company,id,file);
  if(!row)fail(404,'Datei nicht gefunden.');
  return {pdf:Buffer.from(row.pdf).toString('base64')};
 }
 if(method!=='POST'||file)fail(405,'Methode nicht erlaubt.');
 if(s.support)fail(403,'Keine Berechtigung für diese Aktion.');
 rateLimit(db,'proof-upload:'+s.user.id,25);
 const b=await body(req,14500000),name=text(b.name,160);
 const bad=()=>fail(400,'Bitte ein lesbares, unverschlüsseltes Prüfprotokoll als PDF bis 10 MB wählen.');
 if(!/\.pdf$/i.test(name)||/[\\/]/.test(name)||typeof b.pdf!=='string')bad();
 const pdf=Buffer.from(b.pdf,'base64');
 if(pdf.length>10*1024*1024||!pdf.subarray(0,5).equals(Buffer.from('%PDF-'))||!pdf.subarray(-1024).includes('%%EOF'))bad();
 const {PDFDocument}=await import('pdf-lib');
 try{
  const doc=await PDFDocument.load(pdf,{updateMetadata:false});
  if(!doc.getPageCount()||doc.getPageCount()>200)bad();
 }catch{bad();}
 return atomic(()=>{
  const current=freshSession(req,s),data=order(current);
  if(current.support||current.company.id!==company)fail(403,'Keine Berechtigung für diese Aktion.');
  if(!data.plants.some(p=>p.id===b.plantId))fail(404,'Anlage nicht gefunden.');
  if(db.prepare('SELECT 1 FROM active_filing WHERE company_id=? AND provider IS NOT NULL').get(company))
   fail(409,'Die Projektablage ist aktiv. Bitte das Prüfprotokoll im externen Anlagenordner ablegen.');
  addProofFile(db,company,id,b.plantId,{kind:'protocol',version:null,name,at:new Date(clock()).toISOString(),pdf});
  audit(db,s.user.id,company,'order.protocolAdded',id);
  return {ok:true};
 });
}
