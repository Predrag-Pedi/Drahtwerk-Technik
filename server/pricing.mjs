import {randomUUID} from 'node:crypto';
import {object,saveObject,audit} from './db.mjs';
import {fail} from './security.mjs';
import {catalogue,quote} from '../platform/pricing.mjs';
import {demoPlan} from '../platform/model.mjs';

export const currentPrices=db=>catalogue(object(db,'prices','public'));
function validated(fn){
 try{return fn();}catch(error){fail(400,error.message);}
}
const stale=()=>fail(409,'Die Preise haben sich geändert. Bitte neu laden und die Auswahl prüfen.');

export function publish(db,input,actor){
 const next=validated(()=>catalogue(input));
 db.exec('BEGIN IMMEDIATE');
 try{
  if(next.revision!==currentPrices(db).revision)stale();
  next.revision++;
  saveObject(db,'prices',{id:'public',...next});
  audit(db,actor,null,'pricing.published',String(next.revision));
  db.exec('COMMIT');
  return next;
 }catch(error){db.exec('ROLLBACK');throw error;}
}

// Public prices can change. Only an explicit new selection replaces an
// agreement, in the same transaction as the company's login/seat changes.
export function assignLicence(db,company,old,input){
 if(old&&input.previousPlanId!==undefined&&input.previousPlanId!==old.planId)
  fail(409,'Die Lizenz wurde geändert. Bitte neu laden.');
 if(input.subscription!==undefined){
  const choice=input.subscription,c=currentPrices(db);
  if(choice?.revision!==c.revision)stale();
  const terms=validated(()=>quote(c,choice.packageId,choice.users,choice.annual,choice.modules));
  company.planId='paid:'+randomUUID();
  company.seats=terms.seats;
  saveObject(db,'subscriptions',{id:company.id,planId:company.planId,terms});
 }else if(old?.planId?.startsWith('paid:')&&old.planId===input.planId){
  if(input.seats!==undefined&&input.seats!==old.seats)fail(400,'Für eine andere Platzzahl das gewünschte Paket neu auswählen.');
  company.planId=old.planId;
  company.seats=old.seats;
 }else{
  const plan=input.planId===demoPlan.id?demoPlan:typeof input.planId==='string'&&object(db,'plans',input.planId);
  if(!plan)fail(400,'Paket wählen.');
  company.planId=plan.id;
  company.seats=input.seats??plan.seats;
  if(old?.planId?.startsWith('paid:'))db.prepare('DELETE FROM subscriptions WHERE id=?').run(old.id);
 }
 if(!Number.isInteger(company.seats)||company.seats<1||company.seats>10000)fail(400,'Benutzerplätze prüfen.');
 const used=db.prepare('SELECT COUNT(*) n FROM users WHERE company_id=? AND enabled=1 AND deleted_at IS NULL').get(company.id).n;
 if(company.seats<used)fail(409,'Zuerst Benutzer deaktivieren, bevor Plätze reduziert werden.');
}

export function licence(db,company){
 if(!company?.planId)return null;
 if(company.planId===demoPlan.id)return {...demoPlan,seats:company.seats};
 if(!company.planId.startsWith('paid:'))return object(db,'plans',company.planId);
 const stored=object(db,'subscriptions',company.id);
 if(stored?.planId!==company.planId)return null;
 const {name,seats,modules}=stored.terms;
 return {id:company.planId,name,seats,modules};
}
