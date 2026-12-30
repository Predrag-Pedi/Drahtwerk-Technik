import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {audit} from './db.mjs';
import {fail,rateLimit} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {proofKinds,proofStatus} from '../platform/proof-model.mjs';

// Templates are private to the user (or the company for its stamp). The same
// immutable version can be referenced by many approvals. Orders only carry
// the signer and time, never the images or a URL that grants access to them.
function collect(db,company){
 db.prepare(`DELETE FROM proof_images WHERE company_id=? AND slot IS NULL
  AND NOT EXISTS (SELECT 1 FROM proof_seals WHERE company_id=proof_images.company_id AND signature=proof_images.id)
  AND NOT EXISTS (SELECT 1 FROM proof_seals WHERE company_id=proof_images.company_id AND stamp=proof_images.id)`).run(company);
}
export function retireProofImage(db,company,user){
 const slot=user===null?'stamp':'user:'+user;
 if(db.prepare('UPDATE proof_images SET slot=NULL WHERE company_id=? AND slot=?').run(company,slot).changes)collect(db,company);
}
function allowed(s,stamp=false){
 if(s.support||stamp&&!['admin','developer'].includes(s.user.role))fail(403,'Keine Berechtigung für diese Aktion.');
}
function versions(db,s){
 const query=db.prepare('SELECT id FROM proof_images WHERE company_id=? AND slot=?');
 return {signature:query.get(s.company.id,'user:'+s.user.id)?.id||null,stamp:query.get(s.company.id,'stamp')?.id||null};
}

// The client re-encodes PNG/JPEG/WebP as a compact PNG. Bound the bitmap
// before decoding it and re-encode the pixels to exclude embedded metadata.
async function normalizedImage(data){
 const invalid=()=>fail(400,'Bitte ein lesbares Bild mit sichtbarer Unterschrift oder sichtbarem Stempel wählen.');
 if(typeof data!=='string'||data.length>700000||!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(data))invalid();
 const bytes=Buffer.from(data.split(',')[1],'base64');
 if(bytes.length<33||!bytes.subarray(0,16).equals(Buffer.from('89504e470d0a1a0a0000000d49484452','hex'))||
  !bytes.readUInt32BE(16)||bytes.readUInt32BE(16)>960||!bytes.readUInt32BE(20)||bytes.readUInt32BE(20)>480)invalid();
 const canvas=await import('@napi-rs/canvas').catch(()=>fail(503,'PDF-Dienst nicht installiert. Bitte die Serverinstallation prüfen.'));
 const img=await canvas.loadImage(bytes).catch(invalid);
 const c=canvas.createCanvas(img.width,img.height),ctx=c.getContext('2d');
 ctx.drawImage(img,0,0);
 const pixels=ctx.getImageData(0,0,c.width,c.height).data;
 let ink=0;
 for(let i=0;i<pixels.length;i+=4){
  if(pixels[i+3]>50&&Math.min(pixels[i],pixels[i+1],pixels[i+2])<200&&++ink>12)break;
 }
 if(ink<=12)invalid();
 const image=c.toDataURL('image/png');
 if(image.length>700000)fail(413,'Das Bild ist zu gross. Bitte enger zuschneiden.');
 return image;
}
export async function imageRequest({db,s,req,method,kind,body,freshSession,requireArea,atomic}){
 const stamp=kind==='stamp';
 requireArea(s,'orders',true);allowed(s,stamp);
 if(!kind&&method==='GET')return versions(db,s);
 if(!kind||!['GET','PUT'].includes(method))fail(405,'Methode nicht erlaubt.');
 const slot=stamp?'stamp':'user:'+s.user.id;
 const template=()=>db.prepare('SELECT id,image FROM proof_images WHERE company_id=? AND slot=?').get(s.company.id,slot)??{id:null,image:null};
 if(method==='GET')return template();
 const b=await body(req,710000);
 rateLimit(db,'proof-image:'+s.user.id,30);
 const image=b.image===null?null:await normalizedImage(b.image);
 const current=freshSession(req,s);
 requireArea(current,'orders',true);allowed(current,stamp);
 return atomic(()=>{
  if(template().id!==b.id)fail(409,'Die Vorlage wurde inzwischen geändert. Bitte neu laden.');
  retireProofImage(db,s.company.id,stamp?null:s.user.id);
  if(image){
   if(companyStorageBytes(db,s.company.id)+image.length>companyStorageLimit)fail(413,'Speichergrenze des Betriebs erreicht.');
   db.prepare('INSERT INTO proof_images(company_id,id,slot,image) VALUES (?,?,?,?)').run(s.company.id,randomUUID(),slot,image);
  }
  audit(db,s.user.id,s.company.id,'proof.'+kind+(image?'Saved':'Removed'));
  return template();
 });
}

// Called inside the order transaction. Any signature supplied in the form
// itself has already been discarded by validateProofs.
export function applySignatures(db,s,clock,order,plant,prior,value,request){
 const company=s.company.id;
 const plain=structuredClone(prior);
 for(const k of proofKinds)delete plain[k].signed;
 const changed=proofKinds.filter(k=>!isDeepStrictEqual(plain[k],value[k]));
 const common=!isDeepStrictEqual(plain.common,value.common);
 if(value.declaration.confirmed&&(common||changed.length)&&request.release!==true)
  fail(409,'Die Konformitätserklärung muss nach Änderungen erneut freigegeben werden.');
 const invalidated=proofKinds.filter(k=>prior[k].signed&&(common||changed.includes(k)||k==='declaration'&&changed.length));
 if(invalidated.length){
  allowed(s);
  if(request.invalidate!==true)fail(409,'Die betroffenen Unterschriften müssen nach Änderungen erneut bestätigt werden.');
  for(const k of invalidated){
   db.prepare('DELETE FROM proof_seals WHERE company_id=? AND order_id=? AND plant_id=? AND kind=?').run(company,order.id,plant.id,k);
   audit(db,s.user.id,company,'order.unsigned',order.id);
  }
  collect(db,company);
 }
 for(const k of proofKinds)if(prior[k].signed&&!invalidated.includes(k))value[k].signed=prior[k].signed;
 if(request.sign===undefined)return;
 allowed(s);
 const {kind,signature,stamp}=request.sign||{},active=versions(db,s);
 if(!proofKinds.includes(kind)||value[kind].signed||!proofStatus(value,plant)[kind].complete)
  fail(400,'Nur vollständig ausgefüllte, freigegebene Dokumente können unterschrieben werden.');
 if(value[kind].person!==s.user.name.trim())fail(403,'Du kannst nur mit deinem eigenen Namen unterschreiben.');
 if(!signature||signature!==active.signature||stamp!==active.stamp)
  fail(409,'Die Vorlage wurde inzwischen geändert. Bitte neu laden.');
 db.prepare('INSERT INTO proof_seals(company_id,order_id,plant_id,kind,signature,stamp) VALUES (?,?,?,?,?,?)')
  .run(company,order.id,plant.id,kind,signature,stamp);
 value[kind].signed={userId:s.user.id,name:s.user.name.trim(),at:new Date(clock()).toISOString(),stamped:Boolean(stamp)};
 audit(db,s.user.id,company,'order.signed',order.id);
}

export function proofImages(db,company,order,plant){
 const rows=db.prepare(`SELECT p.kind,u.image AS signature,c.image AS stamp FROM proof_seals p
  JOIN proof_images u ON u.company_id=p.company_id AND u.id=p.signature
  LEFT JOIN proof_images c ON c.company_id=p.company_id AND c.id=p.stamp
  WHERE p.company_id=? AND p.order_id=? AND p.plant_id=?`).all(company,order.id,plant.id);
 return Object.fromEntries(rows.map(row=>[row.kind,row]));
}
