import {audit,publicUser} from './db.mjs';
import {digest,fail,token} from './security.mjs';

export const idleMs=30*60*1000;
const rememberedSeconds=30*24*60*60;
const normalSeconds=8*60*60;

export function sessionControl({db,clock,cookieName,support}){
 const key=req=>{
  const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  return raw?digest(raw):null;
 };
 function reason(req){
  const hash=key(req);
  return hash&&db.prepare('SELECT reason FROM session_notices WHERE hash=? AND expires>?').get(hash,clock())?.reason;
 }

 // Never store a cookie, identity, or browser fingerprint in an expiry notice.
 function end(userId,reason,now){
  for(const row of db.prepare('SELECT hash FROM sessions WHERE user_id=?').all(userId))
   support.closeSession(row.hash,userId,'developer_session_ended');
  db.prepare(`INSERT OR REPLACE INTO session_notices(hash,reason,expires)
    SELECT hash,?,expires FROM sessions WHERE user_id=? AND expires>? AND
    (last_seen>? OR hash IN (SELECT session_hash FROM remembered_sessions))`).run(reason,userId,now,now-idleMs);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
 }

 // The password check is asynchronous. Re-read the account under the write lock
 // so that concurrent logins and account changes cannot create two sessions.
 function start(candidate,identifier,remember){
  db.exec('BEGIN IMMEDIATE');
  try{
   const u=db.prepare('SELECT * FROM users WHERE id=?').get(candidate.id);
   if(!u?.enabled||u.deleted_at||u.email!==identifier||u.password!==candidate.password)
    fail(401,'Benutzername oder Passwort ist nicht korrekt.');
   const sid=token(),hash=digest(sid),now=clock(),persistent=remember===true&&!u.must_change;
   const age=persistent?rememberedSeconds:normalSeconds;
   db.prepare('DELETE FROM session_notices WHERE expires<=?').run(now);
   end(u.id,'replaced',now);
   db.prepare(`DELETE FROM sessions WHERE expires<=? OR (last_seen<=? AND NOT EXISTS
     (SELECT 1 FROM remembered_sessions r WHERE r.session_hash=sessions.hash))`).run(now,now-idleMs);
   db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(hash,u.id,u.role==='developer'?null:u.company_id,token(),now+age*1000,now);
   if(persistent)db.prepare('INSERT INTO remembered_sessions(session_hash) VALUES (?)').run(hash);
   audit(db,u.id,u.company_id,'login');
   db.exec('COMMIT');
   return {sid,age:persistent?age:undefined,mustChangePassword:Boolean(u.must_change)};
  }catch(error){db.exec('ROLLBACK');throw error;}
 }

 function employees(companyId){
  const now=clock();
  return db.prepare(`SELECT u.*,s.last_seen,r.session_hash IS NOT NULL AS persistent FROM users u
   LEFT JOIN sessions s ON s.user_id=u.id AND s.expires>? AND
    (s.last_seen>? OR s.hash IN (SELECT session_hash FROM remembered_sessions))
   LEFT JOIN remembered_sessions r ON r.session_hash=s.hash
   WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.email`).all(now,now-idleMs,companyId).map(row=>({
    ...publicUser(row),session:row.enabled&&row.last_seen!=null?
     {lastSeen:new Date(row.last_seen).toISOString(),remembered:Boolean(row.persistent)}:null
   }));
 }
 function signOutEmployee(actor,id){
  const companyId=actor.company?.id;
  if(!companyId||!db.prepare("SELECT id FROM users WHERE company_id=? AND id=? AND role!='developer' AND deleted_at IS NULL").get(companyId,id))
   fail(404,'Benutzer nicht gefunden.');
  if(id===actor.user.id)fail(403,'Bitte über das eigene Konto abmelden.');
  db.exec('BEGIN IMMEDIATE');
  try{
   end(id,'admin',clock());
   audit(db,actor.user.id,companyId,'user.signedOut',id);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
 }
 return {key,reason,start,employees,signOutEmployee};
}
