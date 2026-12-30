import {demoPlan} from '../platform/model.mjs';
import {assignLicence} from './pricing.mjs';
import {validPrefix,validLoginPart} from '../platform/login-names.mjs';
import {audit,object,saveObject} from './db.mjs';
import {fail,loginIdentifier,text} from './security.mjs';

const stale=()=>fail(409,'Die Anmeldenamen haben sich geändert. Bitte die Vorschau neu laden.');
const inUse=()=>fail(409,'Dieser Anmeldename ist bereits vergeben.');
const reserved=db=>db.prepare('SELECT id FROM users WHERE email=?');

function fullLogin(company,input) {
  const prefix=company.loginPrefix;
  if(!prefix||input.loginPrefix!==prefix)stale();
  const local=text(input.loginPart,64).toLowerCase();
  if(!validLoginPart(local,prefix))fail(400,'Vorname und Nachname mit einem Punkt trennen. Nur a–z, 0–9, Punkt, Bindestrich oder Unterstrich verwenden.');
  return loginIdentifier(prefix+'.'+local);
}

export function newLogin(db,input) {
  const company=object(db,'companies',input.companyId);
  // During rollout, older clients may still provision an unconverted business.
  const login=company.loginPrefix||input.loginPart!==undefined?fullLogin(company,input):
    loginIdentifier(input.identifier??input.username??input.email);
  if(reserved(db).get(login))inUse();
  return login;
}

function transaction(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result=fn();
    db.exec('COMMIT');
    return result;
  }catch(error){
    db.exec('ROLLBACK');
    throw error;
  }
}

function applyLogin(db,actor,user,login) {
  if(user.email===login)return;
  // Keep previous email addresses as contact details only. An account has
  // exactly one valid login. Sessions on all devices end with the change.
  db.prepare(`UPDATE users SET contact_email=CASE WHEN instr(email,'@')>0 THEN email ELSE contact_email END,
    email=? WHERE id=?`).run(login,user.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
  audit(db,actor,user.company_id,'user.loginChanged',user.id);
}

export function editLogin(db,actor,id,input) {
  transaction(db,()=>{
    const user=db.prepare("SELECT * FROM users WHERE id=? AND deleted_at IS NULL AND role!='developer'").get(id);
    if(!user)fail(404,'Firmenbenutzer nicht gefunden.');
    if(user.company_id!==input.companyId||user.email!==input.previous)stale();
    const company=object(db,'companies',user.company_id);
    const login=fullLogin(company,input);
    const owner=reserved(db).get(login);
    if(owner&&owner.id!==id)inUse();
    applyLogin(db,actor,user,login);
  });
}

// The complete preview is checked again inside the write transaction, including
// disabled accounts. A concurrent rename or a new account invalidates the list.
function migrate(db,actor,company,input) {
  const users=db.prepare(`SELECT id,email,company_id FROM users WHERE company_id=? AND
    role!='developer' AND deleted_at IS NULL`).all(company.id);
  const changes=input.loginChanges??[];
  if(!Array.isArray(changes)||changes.length!==users.length)stale();
  const byId=new Map(changes.map(row=>[row?.id,row]));
  const owners=reserved(db),used=new Set();
  for(const user of users){
    const target=byId.get(user.id);
    if(!target||target.previous!==user.email)stale();
    const login=fullLogin(company,{loginPrefix:company.loginPrefix,loginPart:target.part});
    const owner=owners.get(login);
    if(used.has(login)||owner&&owner.id!==user.id)inUse();
    used.add(login);
    user.next=login;
  }
  for(const user of users)applyLogin(db,actor,user,user.next);
}

export function saveBusiness(db,actor,company,input) {
  return transaction(db,()=>{
    const old=object(db,'companies',company.id);
    assignLicence(db,company,old,input);
    const current=old?.loginPrefix||'';
    const prefix=input.loginPrefix===undefined&&old?current:text(input.loginPrefix??'',10).toLowerCase();
    if((prefix||current||!old)&&!validPrefix(prefix))fail(400,'Firmenkürzel mit 2 bis 10 Buchstaben oder Ziffern eingeben.');
    if(input.previousLoginPrefix!==undefined&&input.previousLoginPrefix!==current)stale();
    if(prefix)company.loginPrefix=prefix;
    if(current!==prefix){
      if(db.prepare("SELECT 1 FROM companies WHERE lower(json_extract(data,'$.loginPrefix'))=? AND id!=?").get(prefix,company.id))
        fail(409,'Dieses Firmenkürzel ist bereits vergeben.');
      if(old)migrate(db,actor,company,input);
    }
    saveObject(db,'companies',company);
    // Link only on successful licence creation. A stale request rolls back
    // the new company, its prefix and the licence in the same transaction.
    if(input.demoRequest!==undefined){
      const r=input.demoRequest;
      if(old||company.planId!==demoPlan.id||!Number.isInteger(r?.id)||!Number.isInteger(r.revision)||
        !db.prepare("UPDATE demo_requests SET company_id=?,progress='active',tracked=1,revision=revision+1 WHERE id=? AND company_id IS NULL AND revision=?")
          .run(company.id,r.id,r.revision).changes)fail(409,'Anfrage wurde geändert. Bitte aktualisieren.');
      audit(db,actor,null,'demo.updated',String(r.id));
    }
    if(old?.planId===demoPlan.id&&company.planId!==demoPlan.id)
      db.prepare("UPDATE demo_requests SET progress='customer',revision=revision+1 WHERE company_id=? AND progress='active'").run(company.id);
    audit(db,actor,company.id,'company.saved',company.id);
    return company;
  });
}
