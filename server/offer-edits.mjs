import {isDeepStrictEqual} from 'node:util';
import {fail} from './security.mjs';

// Called under BEGIN IMMEDIATE. Never replace another editor's unrelated rows,
// even if this browser still has a much older copy of the collection.
export function mergeOfferEdits(raw,changes){
 const rows=raw?JSON.parse(raw):[];
 if(!Array.isArray(rows))fail(409,'Gespeicherte Offerten konnten nicht gelesen werden.');
 if(!Array.isArray(changes)||!changes.length)fail(400,'Ungültige Offertenänderung.');
 const byId=new Map(rows.map(row=>[row.id,row])),touched=new Set();
 if(byId.size!==rows.length)fail(409,'Doppelte Offerten-ID.');
 for(const change of changes){
  const {id,before,after}=change??{};
  if(typeof id!=='string'||!id||id.length>200||touched.has(id)||
      (before===null&&after===null)||(before!==null&&before?.id!==id)||(after!==null&&after?.id!==id))
   fail(400,'Ungültige Offertenänderung.');
  touched.add(id);
  const live=byId.get(id)??null;
  if(isDeepStrictEqual(live,after))continue; // retry after a lost response
  if(!isDeepStrictEqual(live,before))fail(409,live?
   'Diese Offerte wurde inzwischen geändert. Bitte Entwurf sichern und neu laden.':
   'Diese Offerte ist nicht mehr verfügbar. Bitte Entwurf sichern und neu laden.');
  if(after===null)byId.delete(id);
  else byId.set(id,after);
 }
 return [...byId.values()];
}
