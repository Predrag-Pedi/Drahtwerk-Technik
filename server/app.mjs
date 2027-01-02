import {bexioService} from './bexio.mjs';
import {bexioSettings} from './bexio-api.mjs';
import {gzip} from 'node:zlib';
import {checkCadOrder} from './cad-orders.mjs';
import {promisify} from 'node:util';
const compress=promisify(gzip);
import {recycleService,retain,checkNotDeleted,trackOfferRemoval,purgeExpired} from './recycle.mjs';
import {mergeOfferEdits} from './offer-edits.mjs';
import {demoRequests} from './demo-requests.mjs';
import {activityPage} from './activity.mjs';
import {validateCompanyTemplate} from '../cad/company-templates.mjs';
import {changeHistory,noticeDays,recordChanges,saveTrackedRecord} from './changes.mjs';
import {sealReport,reportOutput} from './report-output.mjs';
import {documentPreview} from './document-preview.mjs';
import {currentPrices,licence,publish} from './pricing.mjs';
import {sessionControl,idleMs} from './sessions.mjs';
import {saveBusiness,newLogin,editLogin} from './company-logins.mjs';
import {workspaceHandler} from './workspace.mjs';
import {checkAssignedNumbers} from './numbering.mjs';
import {projectService} from './projects.mjs';
import {projectRole} from './project-leaders.mjs';
import {planningHandler} from './planning.mjs';
import {inventoryService} from './inventory.mjs';
import {documentsHandler} from './documents.mjs';
import {employeeSignatureStates,retireProofImage} from './proof-signing.mjs';
import {supportService} from './support.mjs';
import {managementRequest} from '../platform/session-context.mjs';
import {publicSEO} from './seo.mjs';
import {vsasService,vsasSettings} from './vsas.mjs';
import {catalogHandler} from './catalog.mjs';
import {validateCustomer} from '../platform/customers-model.mjs';
import {validateReport, reportIsSigned} from '../regie/model.mjs';
import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {object,saveObject,publicUser,audit,developerWorkspace} from './db.mjs';
import {digest,fail,passwordHash,passwordMatches,temporaryCredentials,text,loginIdentifier,rateLimit} from './security.mjs';
import {demoPlan,modules,emptyProfile,profileFields,permissionsFor,pageModule,pageTool,permissionKeys,mayReadTool,licenseModule,swissDay,technicalTabs,planAllows} from '../platform/model.mjs';
import {validRequestHost,validRequestOrigin} from './request-host.mjs';
import {connectorRelease} from './connector.mjs';
import {filingService} from './filing.mjs';
import {workshopHandler} from './workshop.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
const areas={cad:'cad',cadTemplates:'cad',offers:'offers',heat:'heat',heatTemplate:'heat',reports:'reports',customers:'customers'};
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
const sessionPayload=s=>({user:s.user,...(s.bexio?{bexio:s.bexio}:{}),company:s.company,plan:s.plan,permissions:s.permissions,...(s.user.role==='developer'?{managementCompany:s.managementCompany,support:s.supportInfo}:{}),csrf:s.csrf,expiresAt:new Date(s.expires).toISOString()});
// Escape HTML delimiters even inside a non-executable JSON script element.
const sessionMarkup=s=>'<script type="application/json" id="schaltbase-session">'+JSON.stringify(sessionPayload(s)).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'</script>';
function validPermissions(value){if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Berechtigungen fehlen.');return Object.fromEntries(permissionKeys.map(k=>{const v=value[k]??(k==='orders'?value.offers:undefined)??(k==='customers'?(['cad','offers','heat','reports'].some(x=>value[x]==='write')?'write':['cad','offers','heat','reports'].some(x=>value[x]==='read')?'read':'none'):licenseModule(k)==='workshop'?value.workshop:'none')??'none';if(v!=='none'&&!mayReadTool(k,v))fail(400,'Ungültige Berechtigung.');return [k,v];}));}
function day(value){const s=text(value,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)fail(400,'Ungültiges Datum.');return s;}
function profile(value){const p=emptyProfile();for(const k of Object.keys(profileFields))p[k]=text(value?.[k]??'',k==='street'?400:200);const logo=value?.logo||'';if(logo&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(logo)||logo.length>700000)fail(400,'Logo: PNG, JPEG oder WebP, maximal 500 KB.');if(logo){const bytes=Buffer.from(logo.split(',')[1],'base64'),kind=logo.split(';')[0];if(kind.endsWith('png')&&!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||kind.endsWith('jpeg')&&(bytes.length<2||bytes.readUInt16BE(0)!==0xffd8)||kind.endsWith('webp')&&!(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'))fail(400,'Ungültige Bilddatei.');}p.logo=logo;return p;}
function plan(value,id){const name=text(value.name,80),selected=value.modules;if(!name||!Array.isArray(selected)||!selected.length||selected.some(k=>!Object.hasOwn(modules,k)))fail(400,'Paketname und gültige Module angeben.');if(!Number.isInteger(value.seats)||value.seats<1||value.seats>10000)fail(400,'Benutzeranzahl muss zwischen 1 und 10000 liegen.');return {id,name,modules:[...new Set(selected)],seats:value.seats};}
async function body(req,limit=64*1024*1024){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'JSON erforderlich.');let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>limit)fail(413,`Datei zu gross (maximal ${limit/1024/1024} MB pro Anfrage).`);chunks.push(chunk);}try{const v=JSON.parse(Buffer.concat(chunks).toString());if(!v||typeof v!=='object'||Array.isArray(v))fail(400,'Ungültige Anfrage.');return v;}catch{fail(400,'Ungültige JSON-Anfrage.');}}
export function createApp({db,root,origin,sendDemo=null,codespaceProxyPort=null,secure=origin.startsWith('https:'),clock=()=>Date.now(),vsas=vsasSettings(),bexio=bexioSettings()}){
 const allowed=new URL(origin);if(!secure&&!['localhost','127.0.0.1','[::1]'].includes(allowed.hostname))throw Error('Für öffentliche Adressen ist HTTPS erforderlich.');
 const seo=publicSEO(root,allowed.origin);
 const support=supportService({db,clock});
 const cookieName=secure?'__Host-session':'test-session';
 const sessions=sessionControl({db,clock,cookieName,support});
 const cookie=(res,value,age)=>res.setHeader('Set-Cookie',`${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict${age===undefined?'':'; Max-Age='+age}${secure?'; Secure':''}`);
 function session(req,{management=false,touch=true,hash=sessions.key(req)}={}){
  if(!hash)return null;
  const s=db.prepare('SELECT s.*,r.session_hash IS NOT NULL AS remembered FROM sessions s LEFT JOIN remembered_sessions r ON r.session_hash=s.hash WHERE s.hash=?').get(hash);if(!s)return null;
  const user=db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id);
  const now=clock(),idle=s.last_seen<=now-idleMs;
  if(!user?.enabled||user.deleted_at||s.expires<=now||(idle&&!s.remembered)){db.prepare('DELETE FROM sessions WHERE hash=?').run(s.hash);return null;}
  // Remembering a device never extends a temporary support grant across inactivity.
  if(idle&&user.role==='developer')support.closeSession(s.hash,user.id,'developer_session_ended');
  if(touch)db.prepare('UPDATE sessions SET last_seen=? WHERE hash=?').run(now,s.hash);
  const u=publicUser(user),dev=u.role==='developer',selected=dev&&s.company_id?object(db,'companies',s.company_id):null;
  // An old selected tenant remains an administrative selection only, including
  // sessions created before this separation. It must never scope tool records.
  const managementCompany=selected&&!selected.internalWorkspace?selected:null;
  const grant=dev&&!management?support.context(s,u):null;
  const company=dev?(management?managementCompany:grant?.company||developerWorkspace(db,u)):user.company_id?object(db,'companies',user.company_id):null;
  const p=licence(db,company);
  // Delivery slips are another view of the orders tool, including its licence and support scope.
  const rights=grant?.permissions||permissionsFor(u,company,p);
  const showBexio=bexio&&!grant&&!management&&company&&(u.role==='admin'||dev&&company.internalWorkspace)&&
   rights.offers==='write'&&rights.orders==='write'&&mayReadTool('customers',rights.customers);
  return {...s,user:u,company,plan:p,bexio:showBexio?{attention:bridge.needsAttention(company.id)}:null,permissions:{...rights,deliveries:rights.orders},management:dev&&management,managementCompany,touch,support:grant,supportInfo:grant?support.describe(grant.request,u):null};
 }
 function freshSession(req,previous){const current=session(req,{management:previous.management,touch:previous.touch});if(!current||current.user.mustChangePassword)fail(401,'Bitte erneut anmelden.');if(current.user.id!==previous.user.id||current.company?.id!==previous.company?.id||current.support?.request.id!==previous.support?.request.id)fail(409,'Anmeldung oder Betrieb wurde gewechselt. Bitte neu laden.');return current;}
 function requireRole(s,...roles){if(!roles.includes(s.user.role))fail(403,'Keine Berechtigung für diese Aktion.');}
 function requireArea(s,area,write=false){if(s.user.role==='developer'&&s.company&&(s.company.internalWorkspace?s.company.ownerId!==s.user.id:!s.support||s.support.company.id!==s.company.id))fail(403,'Für Firmendaten ist eine gültige Supportfreigabe erforderlich.');if(!s.company)fail(403,'Zuerst einen Betrieb auswählen.');const permission=s.permissions[areas[area]||area];if(!mayReadTool(areas[area]||area,permission)||write&&permission!=='write')fail(403,'Lizenz oder Benutzerberechtigung erlaubt diese Aktion nicht.');}
 function seatCheck(id,except=null){const c=object(db,'companies',id);if(!c||c.internalWorkspace)fail(404,'Betrieb nicht gefunden.');const count=db.prepare('SELECT COUNT(*) n FROM users WHERE company_id=? AND enabled=1 AND id!=?').get(id,except||'').n;if(count>=c.seats)fail(409,'Alle gebuchten Benutzerplätze sind belegt.');}
 const demo=demoRequests({db,clock,sendDemo,body,json,requireRole,freshSession});
 const release=connectorRelease(root,origin,secure);
 const bridge=bexioService({db,clock,settings:bexio,origin,body,json,requireArea,freshSession});
 const filing=filingService({db,origin,body,json,requireArea,freshSession,release,pairSession:hash=>session(null,{hash,touch:false})});
 const handleDocumentPreview=documentPreview({db,json,body,requireArea,freshSession});
 const inventory=inventoryService({db,body,json,freshSession,requireArea,clock});
 const workspace=workspaceHandler({db,body,json,freshSession,requireArea,clock});
 const projects=projectService({db,body,json,freshSession,requireArea,requireRole,clock});
 const {handle:handleDocuments,saveRecord,setDeliveryDate}=documentsHandler({db,body,json,freshSession,requireArea,clock,inventory,planningView:s=>handlePlanning.snapshot(s)});
 const handlePlanning=planningHandler({db,body,json,freshSession,requireArea,clock,setDeliveryDate});
 const vsasCatalog=vsasService({db,clock,settings:vsas,body,json,freshSession,requireArea,requireRole});
 const handleCatalog=catalogHandler({db,body,json,freshSession,requireArea,clock});
 const handleWorkshop=workshopHandler({db,root,body,json,freshSession,requireArea,clock});
 const recycle=recycleService({db,clock,json,body,requireArea,freshSession,restoreEvent:handlePlanning.restoreEvent});
 const cleanup=()=>{
  if(!db.isOpen)return;
  try{
   if(!db.prepare('SELECT 1 FROM recycle WHERE expires_at<=? LIMIT 1').get(clock()))return;
   db.exec('BEGIN IMMEDIATE');
   try{purgeExpired(db,clock());db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  }catch(e){console.error('Papierkorb konnte nicht bereinigt werden',e.message);}
 };
 cleanup();
 const timer=setInterval(cleanup,60*1000);timer.unref();
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; object-src 'none'; base-uri 'self'");if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
  try{
   if(!validRequestHost(req,allowed,codespaceProxyPort))fail(400,'Unbekannter Host.');
   const url=new URL(req.url,origin),path=decodeURIComponent(url.pathname),method=req.method;
   if(['GET','HEAD'].includes(method)&&['/robots.txt','/sitemap.xml'].includes(path)){
    // Public crawler discovery files must not inherit the private-page exclusion.
    res.removeHeader('X-Robots-Tag');
    res.setHeader('Content-Type',path==='/robots.txt'?'text/plain; charset=utf-8':'application/xml; charset=utf-8');return res.end(method==='HEAD'?undefined:path==='/robots.txt'?seo.robots:seo.sitemap);
   }
   if(path==='/health'&&method==='GET')return json(res,{ok:true,service:'company-planning-platform'});
   if(path==='/platform/runtime.js'&&method==='GET'){res.setHeader('Content-Type','text/javascript');return res.end('globalThis.__companyMode=true;\n'+await readFile(resolve(root,'platform/startup.js'),'utf8'));}
   if(path.startsWith('/api/')){
    if(path.startsWith('/api/connector/'))return await filing.connector(req,res,path);
    if(path==='/api/filing-agent'&&method==='POST')return await filing.poll(req,res);
    if(path==='/api/bexio-return'&&method==='GET')return bridge.returned(url,res);
    if(path==='/api/filing-return'&&method==='GET')return filing.returned(url,res);
    if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))fail(405,'Methode nicht erlaubt.');
    if(method!=='GET'&&!validRequestOrigin(req,allowed,codespaceProxyPort))fail(403,'Anfrage stammt nicht aus dieser Anwendung.');
    if(path==='/api/demo-requests'&&method==='POST')return await demo.submit(req,res);
    if(path==='/api/pricing'&&method==='GET')return json(res,currentPrices(db));
    if(path==='/api/login'&&method==='POST'){
     const b=await body(req),e=loginIdentifier(b.identifier??b.username??b.email);rateLimit(db,'ip:'+digest(req.socket.remoteAddress||''),30);rateLimit(db,'login:'+digest(e));
     const candidate=db.prepare('SELECT * FROM users WHERE email=?').get(e);
     if(!await passwordMatches(b.password,candidate?.password)||!candidate)fail(401,'Benutzername oder Passwort ist nicht korrekt.');
     const login=sessions.start(candidate,e,b.remember);
     cookie(res,login.sid,login.age);
     return json(res,{ok:true,mustChangePassword:login.mustChangePassword});
    }
    const checking=path==='/api/session/status'&&method==='GET';
    const s=session(req,{management:managementRequest(path.slice(4)),touch:!checking&&!path.startsWith('/api/company/catalog/vsas')&&path!=='/api/support/state'&&!(['/api/company/filing','/api/company/bexio','/api/company/workspace/today'].includes(path)&&url.searchParams.has('background'))});
    if(!s)return json(res,{error:'Bitte anmelden.',reason:sessions.reason(req)||undefined},401);
    if(checking)return json(res,{current:s.csrf===req.headers['x-csrf-token']});
    if(method!=='GET'&&req.headers['x-csrf-token']!==s.csrf)fail(403,'Sicherheitsprüfung fehlgeschlagen. Seite neu laden.');
    if(path==='/api/session'&&method==='GET')return json(res,sessionPayload(s));
    if(path==='/api/logout'&&method==='POST'){support.closeSession(s.hash,s.user.id);db.prepare('DELETE FROM sessions WHERE hash=?').run(s.hash);cookie(res,'',0);return json(res,{ok:true});}
    if(path==='/api/password'&&method==='POST'){const b=await body(req),u=db.prepare('SELECT * FROM users WHERE id=?').get(s.user.id);rateLimit(db,'password:'+s.user.id,5);if(!await passwordMatches(b.currentPassword,u.password))fail(400,'Aktuelles Passwort ist nicht korrekt.');if(b.password===b.currentPassword)fail(400,'Ein neues Passwort wählen.');const hash=await passwordHash(b.password),current=session(req),latest=db.prepare('SELECT password FROM users WHERE id=? AND deleted_at IS NULL').get(u.id);if(!current||current.user.id!==u.id||latest?.password!==u.password)fail(401,'Bitte erneut anmelden.');db.prepare('UPDATE users SET password=?,must_change=0 WHERE id=?').run(hash,u.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);cookie(res,'',0);audit(db,u.id,u.company_id,'password.changed');return json(res,{ok:true});}
    if((path.startsWith('/api/records/')||path.startsWith('/api/company'))&&(req.headers['x-company-id']!==(s.company?.id||'')||req.headers['x-user-id']!==s.user.id))fail(409,'Anmeldung oder Betrieb wurde in einem anderen Fenster gewechselt. Bitte neu laden.');
    if(s.user.mustChangePassword)fail(403,'Bitte zuerst das Startpasswort ändern.');
    if(path.startsWith('/api/support/')){await support.handle({req,res,path,method,s,body,json,freshSession});return;}
    if(path.startsWith('/api/records/')||path.startsWith('/api/company/workshop/')||path.startsWith('/api/company/catalog')||path.startsWith('/api/company/inventory')||/^\/api\/company\/(recycle|edition|orders|deliveries|document-settings|offer-number|numbering|project-view|workspace|planning|document-mail|filing|bexio|changes)(?:\/|$)/.test(path)||path.startsWith('/api/workshop-files/')){
     if(s.user.role==='developer'&&!path.startsWith('/api/workshop-files/')&&(req.headers['x-support-id']||'')!==(s.support?.request.id||''))fail(409,'Der Supportzugriff wurde gewechselt oder beendet. Bitte neu laden.');
     res.once('finish',()=>{if(res.statusCode>=200&&res.statusCode<300)support.recordAccess(s,path,method);});
    }
    if(path==='/api/session/company'&&method==='POST'){requireRole(s,'developer');const b=await body(req);requireRole(freshSession(req,s),'developer');let id=b.companyId||null;if(id){const target=object(db,'companies',id);if(!target||target.internalWorkspace&&target.ownerId!==s.user.id)fail(404,'Betrieb nicht gefunden.');if(target.internalWorkspace)id=null;}if(id!==s.company_id)support.closeSession(s.hash,s.user.id,'management_company_changed');db.prepare('UPDATE sessions SET company_id=? WHERE hash=?').run(id,s.hash);audit(db,s.user.id,id,'company.managementSelected');return json(res,{ok:true});}
    if(path==='/api/admin/demo-requests'||path.startsWith('/api/admin/demo-requests/')){
     return await demo.manage({req,res,s,method,path,url});
    }
    if(path==='/api/admin/pricing'&&method==='PUT'){
     requireRole(s,'developer');
     const input=await body(req,32768);
     requireRole(freshSession(req,s),'developer');
     return json(res,publish(db,input,s.user.id));
    }
    if(path==='/api/admin/audit'||path==='/api/company/users/history'){
     if(method!=='GET')fail(405,'Methode nicht erlaubt.');
     const platform=path==='/api/admin/audit';
     requireRole(s,platform?'developer':'admin');
     if(!platform&&!s.company)fail(403,'Kein Betrieb gewählt.');
     const page=await activityPage(db,s,url.searchParams,()=>res.destroyed);
     if(!res.destroyed)return json(res,page);
     return;
    }
    if(path==='/api/admin'&&method==='GET'){
     requireRole(s,'developer');
     return json(res,{...(!s.support?{
      pendingDemos:demo.count(),googleDriveConfigured:filing.googleDriveConfigured,
      googleDriveTests:db.prepare('SELECT company_id FROM google_drive_tests').all().map(r=>r.company_id)
     }:{}),pricing:currentPrices(db),
      subscriptions:db.prepare('SELECT data FROM subscriptions').all().map(r=>JSON.parse(r.data)),
      companies:db.prepare('SELECT data FROM companies').all().map(r=>JSON.parse(r.data)).filter(c=>!c.internalWorkspace),
      users:db.prepare('SELECT * FROM users WHERE deleted_at IS NULL ORDER BY email').all().map(publicUser),
      plans:[demoPlan,...db.prepare('SELECT data FROM plans').all().map(r=>JSON.parse(r.data))],
      audit:url.searchParams.get('audit')==='0'?[]:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all(),
      records:db.prepare('SELECT company_id,area,COUNT(*) count,SUM(length(CAST(data AS BLOB))) bytes FROM records GROUP BY company_id,area').all()});
    }
    const vsasCompany=path.match(/^\/api\/admin\/companies\/([^/]+)\/vsas$/);
    if(vsasCompany){await vsasCatalog.admin({req,res,id:vsasCompany[1],method,s});return;}
    if(path.startsWith('/api/company/catalog/vsas')){vsasCatalog.catalog({res,path,method,s});return;}
    const driveTest=path.match(/^\/api\/admin\/companies\/([^/]+)\/google-drive$/);
    if(driveTest&&method==='PATCH'){
     requireRole(s,'developer');
     const b=await body(req,1024),current=freshSession(req,s);
     requireRole(current,'developer');
     if(current.support)fail(403,'Im Supportzugang nicht verfügbar.');
     return json(res,filing.setGoogleTest(current.user.id,driveTest[1],b.enabled));
    }
    if(path==='/api/admin/plans'&&method==='POST'){requireRole(s,'developer');const b=await body(req),id=b.id?text(b.id,60):randomUUID();if(!/^[a-zA-Z0-9-]+$/.test(id))fail(400,'Ungültige Paket-ID.');const p=plan(b,id);saveObject(db,'plans',p);audit(db,s.user.id,null,'plan.saved',id);return json(res,p);}
    if(path==='/api/admin/companies'&&method==='POST'){requireRole(s,'developer');const b=await body(req);requireRole(freshSession(req,s),'developer');const old=b.id?object(db,'companies',text(b.id,80)):null;if(b.id&&(!old||old.internalWorkspace))fail(404,'Betrieb nicht gefunden.');
     const c={id:old?.id||randomUUID(),name:text(b.name,200),startsOn:day(b.startsOn),endsOn:day(b.endsOn),
      enabled:b.enabled===true,...(old?.changeNoticeDays!=null?{changeNoticeDays:old.changeNoticeDays}:{}),profile:old?.profile||emptyProfile(),spacingStartsEmpty:old?old.spacingStartsEmpty===true:true};
     if(!c.name||c.startsOn>c.endsOn)fail(400,'Name und Laufzeit prüfen.');
     if(b.demoRequest!==undefined&&s.support)fail(403,'Im Supportzugriff nicht verfügbar.');
     return json(res,saveBusiness(db,s.user.id,c,b));
    }
    if(path==='/api/admin/users'&&method==='POST'){
     requireRole(s,'developer');const b=await body(req);
     seatCheck(b.companyId);
     const e=newLogin(db,b),name=text(b.name,160);
     if(!name||!['admin','member','projectLeader'].includes(b.role))fail(400,'Name und Rolle angeben.');
     const perms=validPermissions(b.permissions),{password,hash}=await temporaryCredentials(b),id=randomUUID();
     requireRole(freshSession(req,s),'developer');
     db.exec('BEGIN IMMEDIATE');
     try{
      seatCheck(b.companyId);
      newLogin(db,b); // Recheck the prefix and availability after hashing.
      const roleFields=projectRole(db,b.companyId,b);
      db.prepare('INSERT INTO users(id,company_id,email,name,role,project_leader,cost_center,leader_number,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)').run(id,b.companyId,e,name,...roleFields,JSON.stringify(perms),hash,new Date().toISOString());
      audit(db,s.user.id,b.companyId,'user.created',id);
      db.exec('COMMIT');
     }catch(error){db.exec('ROLLBACK');throw error;}
     return json(res,{user:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)),temporaryPassword:password},201);
    }
    const rename=path.match(/^\/api\/admin\/users\/([^/]+)\/login$/);
    if(rename&&method==='PATCH'){
     requireRole(s,'developer');const b=await body(req);requireRole(freshSession(req,s),'developer');
     editLogin(db,s.user.id,rename[1],b);
     return json(res,{ok:true});
    }
    const reset=path.match(/^\/api\/admin\/users\/([^/]+)\/password$/);
    if(reset&&method==='POST'){
     requireRole(s,'developer');const b=await body(req);let u=db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(reset[1]);if(!u||u.role==='developer')fail(404,'Firmenbenutzer nicht gefunden.');
     const {password,hash}=await temporaryCredentials(b);requireRole(freshSession(req,s),'developer');u=db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(reset[1]);if(!u||u.role==='developer')fail(404,'Firmenbenutzer nicht gefunden.');
     retireProofImage(db,u.company_id,u.id);
     db.prepare('UPDATE users SET password=?,must_change=1 WHERE id=?').run(hash,u.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);audit(db,s.user.id,u.company_id,'user.passwordReset',u.id);return json(res,{temporaryPassword:password});
    }
    const removeUser=path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if(removeUser&&method==='DELETE'){
     requireRole(s,'developer');const u=db.prepare('SELECT * FROM users WHERE id=? AND deleted_at IS NULL').get(removeUser[1]);if(!u)fail(404,'Benutzer nicht gefunden.');if(u.role==='developer'||u.id===s.user.id)fail(403,'Entwicklerkonten können hier nicht entfernt werden.');
     if(u.role==='admin'&&u.enabled&&db.prepare("SELECT COUNT(*) n FROM users WHERE company_id=? AND role='admin' AND enabled=1 AND deleted_at IS NULL").get(u.company_id).n<=1)fail(409,'Zuerst einen anderen aktiven Firmenadministrator festlegen.');
     db.exec('BEGIN IMMEDIATE');
     try{
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
      retireProofImage(db,u.company_id,u.id);
      // Keep only a disabled, anonymous author reference so company records/files survive.
      db.prepare("UPDATE users SET email=?,contact_email='',name='Entfernter Benutzer',role='member',project_leader=0,cost_center='',leader_number='',permissions='{}',password='',enabled=0,must_change=0,deleted_at=? WHERE id=?").run('removed:'+u.id,new Date().toISOString(),u.id);
      audit(db,s.user.id,u.company_id,'user.removed',u.id);db.exec('COMMIT');
     }catch(error){db.exec('ROLLBACK');throw error;}
     return json(res,{ok:true});
    }
    if(path==='/api/company'&&method==='GET'){if(!s.company)fail(404,'Kein Betrieb ausgewählt.');return json(res,s.company);}
    if(path==='/api/company'&&method==='PUT'){requireRole(s,'developer','admin');if(!s.company)fail(404,'Kein Betrieb ausgewählt.');const b=await body(req),current=freshSession(req,s);requireRole(current,'developer','admin');const c={...object(db,'companies',current.company.id),profile:profile(b)};
     if(current.company.profile?.documentLayout)c.profile.documentLayout=current.company.profile.documentLayout;
     if(Object.hasOwn(b,'changeNoticeDays'))c.changeNoticeDays=noticeDays(b.changeNoticeDays);
     saveObject(db,'companies',c);audit(db,s.user.id,c.id,'profile.saved');return json(res,c);}
    if(path==='/api/company/changes')return json(res,changeHistory({db,s,method,url,requireArea,clock}));
    if(path==='/api/company/workspace'||path.startsWith('/api/company/workspace/'))return await workspace({req,res,s,method,path,url});
    if(path.startsWith('/api/company/project-view/')||path==='/api/company/users/project-team')return await projects({req,res,s,path,method});
    if(path==='/api/company/users'&&method==='GET'){requireRole(s,'developer','admin');if(!s.company)fail(404,'Kein Betrieb ausgewählt.');return json(res,employeeSignatureStates(db,s,sessions.employees(s.company.id)));}
    const endSession=path.match(/^\/api\/company\/users\/([^/]+)\/session$/);
    if(endSession&&method==='DELETE'){
     requireRole(s,'developer','admin');
     sessions.signOutEmployee(s,endSession[1]);
     return json(res,{ok:true});
    }
    const statusRoute=path.match(/^\/api\/company\/users\/([^/]+)\/status$/);
    if(statusRoute&&method==='PATCH'){
     requireRole(s,'developer','admin');const b=await body(req),current=freshSession(req,s);requireRole(current,'developer','admin');if(typeof b.enabled!=='boolean')fail(400,'Ungültiger Status.');
     const u=db.prepare('SELECT * FROM users WHERE id=? AND company_id=? AND deleted_at IS NULL').get(statusRoute[1],current.company?.id||'');if(!u||u.role==='developer')fail(404,'Benutzer nicht gefunden.');
     if(!b.enabled&&u.role==='admin'&&u.enabled&&db.prepare("SELECT COUNT(*) n FROM users WHERE company_id=? AND role='admin' AND enabled=1 AND deleted_at IS NULL").get(current.company.id).n<=1)fail(409,'Mindestens ein aktiver Firmenadministrator muss verbleiben.');
     if(b.enabled&&!u.enabled)seatCheck(current.company.id,u.id);
     db.prepare('UPDATE users SET enabled=? WHERE id=?').run(Number(b.enabled),u.id);if(!b.enabled)db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);audit(db,current.user.id,current.company.id,b.enabled?'user.activated':'user.deactivated',u.id);return json(res,{ok:true});
    }
    const userRoute=path.match(/^\/api\/company\/users\/([^/]+)$/);
    if(userRoute&&method==='PATCH'){
     requireRole(s,'developer','admin');if(!s.company)fail(404,'Kein Betrieb ausgewählt.');let u=db.prepare('SELECT * FROM users WHERE id=? AND company_id=? AND deleted_at IS NULL').get(userRoute[1],s.company.id);if(!u||u.role==='developer')fail(404,'Benutzer nicht gefunden.');const b=await body(req),current=freshSession(req,s);requireRole(current,'developer','admin');u=db.prepare('SELECT * FROM users WHERE id=? AND company_id=? AND deleted_at IS NULL').get(userRoute[1],current.company.id);if(!u||u.role==='developer')fail(404,'Benutzer nicht gefunden.');if(b.enabled===undefined)b.enabled=Boolean(u.enabled);const perms=validPermissions(b.permissions);if(!['admin','member','projectLeader'].includes(b.role)||typeof b.enabled!=='boolean')fail(400,'Rolle oder Benutzerstatus ungültig.');if(current.user.role!=='developer'&&(b.role==='admin'||u.role==='admin')&&b.role!==u.role)fail(403,'Firmenadministratoren werden durch den Plattformbetreiber bestimmt.');if(current.user.role!=='developer')for(const k of permissionKeys)if(perms[k]!=='none'&&!planAllows(current.plan,k))fail(403,'Dieses Modul ist im gebuchten Paket nicht enthalten.');
     if(u.role==='admin'&&u.enabled&&(!b.enabled||b.role!=='admin')&&db.prepare("SELECT COUNT(*) n FROM users WHERE company_id=? AND role='admin' AND enabled=1").get(s.company.id).n<=1)fail(409,'Mindestens ein aktiver Firmenadministrator muss verbleiben.');if(b.enabled&&!u.enabled)seatCheck(s.company.id,u.id);
     const roleFields=projectRole(db,current.company.id,b,u);
     db.prepare('UPDATE users SET role=?,project_leader=?,cost_center=?,leader_number=?,permissions=?,enabled=? WHERE id=?').run(...roleFields,JSON.stringify(perms),Number(b.enabled),u.id);db.prepare('DELETE FROM sessions WHERE user_id=? AND hash!=?').run(u.id,s.hash);audit(db,s.user.id,s.company.id,Boolean(u.enabled)!==b.enabled?(b.enabled?'user.activated':'user.deactivated'):'user.permissionsSaved',u.id);return json(res,publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)));
    }
    if(path.startsWith('/api/company/recycle/')||path.startsWith('/api/company/edition/')){
     cleanup();return await recycle({req,res,path,method,s});
    }
    if(path==='/api/company/bexio'||path.startsWith('/api/company/bexio/'))return await bridge.handle({req,res,path,method,s,url});
    if(path.startsWith('/api/company/filing'))return await filing.handle({req,res,path,method,s});
    if(path==='/api/company/document-mail/report')return await reportOutput({db,s,req,res,method,body,json,requireArea,freshSession});
    if(path==='/api/company/document-mail/pdf')return await handleDocumentPreview({req,res,method,s});
    if(/^\/api\/company\/(orders|deliveries|document-settings|offer-number|numbering)(?:\/|$)/.test(path)){await handleDocuments({req,res,path,method,s});return;}
    if(path.startsWith('/api/company/workshop/')||path.startsWith('/api/workshop-files/')){if(await handleWorkshop({req,res,path,method,s}))return;}
    if(/^\/api\/company\/planning(?:\/|$)/.test(path)){await handlePlanning({req,res,path,method,s});return;}
    if(path.startsWith('/api/company/inventory')){await inventory.handle({req,res,path,method,s});return;}
    if(path.startsWith('/api/company/catalog')){await handleCatalog({req,res,path,method,s});return;}
    const record=path.match(/^\/api\/records\/([A-Za-z]+)(?:\/([^/]+))?$/);
    if(record){const [,area,id]=record;if(!Object.hasOwn(areas,area))fail(404,'Unbekannter Bereich.');requireArea(s,area,method!=='GET');if(id&&id.length>200)fail(400,'Ungültige Datensatz-ID.');
     if(area==='offers'&&id==='catalog'&&db.prepare('SELECT 1 FROM catalog_heads WHERE company_id=?').get(s.company.id))fail(409,'Der Katalog verwendet ein neues Speicherformat. Bitte die Anwendung neu laden.');
     if(method==='GET'){if(!id)return json(res,db.prepare('SELECT id,data,revision,updated_at FROM records WHERE company_id=? AND area=?').all(s.company.id,area).map(r=>({id:r.id,value:JSON.parse(r.data),revision:r.revision,updatedAt:r.updated_at})));const r=db.prepare('SELECT data,revision,updated_at FROM records WHERE company_id=? AND area=? AND id=?').get(s.company.id,area,id);return json(res,r?{value:JSON.parse(r.data),revision:r.revision,updatedAt:r.updated_at}:{value:null,revision:0});}
     if(id&&['PUT','DELETE'].includes(method)){const b=await body(req),writer=freshSession(req,s);requireArea(writer,area,true);if(area==='offers'&&id==='catalog'&&db.prepare('SELECT 1 FROM catalog_heads WHERE company_id=?').get(s.company.id))fail(409,'Der Katalog verwendet ein neues Speicherformat. Bitte die Anwendung neu laden.');const lookup=()=>db.prepare('SELECT revision,data,length(CAST(data AS BLOB)) bytes FROM records WHERE company_id=? AND area=? AND id=?').get(writer.company.id,area,id);
      let old=lookup();
      const checkRevision=()=>{if(!Number.isInteger(b.revision)||b.revision!==(old?.revision||0))fail(409,'Ein anderer Benutzer hat diese Daten geändert. Bitte sichern und neu laden.');};
      if(method==='DELETE'){checkRevision();if(area==='reports'&&old&&reportIsSigned(JSON.parse(old.data)))fail(409,'Unterschriebene Rapporte bleiben als Nachweis erhalten.');
       db.exec('BEGIN IMMEDIATE');
       try{
        old=lookup();checkRevision();
        if(area==='offers'&&id==='offers')fail(409,'Offerten bitte einzeln löschen.');
        if(old&&area!=='offers')retain(db,writer,clock,area,id,old);
        db.prepare('DELETE FROM records WHERE company_id=? AND area=? AND id=?').run(writer.company.id,area,id);
        if(old)recordChanges(db,writer,clock,area,id,old.data,undefined);
        if(!old||area==='offers')audit(db,writer.user.id,writer.company.id,'record.deleted',area+':'+id);
        db.exec('COMMIT');
       }catch(error){db.exec('ROLLBACK');throw error;}
       return json(res,{ok:true,revision:0});}
      if(b.allocation)checkRevision();
      return json(res,saveRecord(writer,area,id,b,old,()=>{
      old=lookup();
      if(area==='offers'&&id==='offers'&&b.offerChanges!==undefined)b.value=mergeOfferEdits(old?.data,b.offerChanges);
      else checkRevision();
      if(b.value===undefined)fail(400,'Datensatz fehlt.');if(area==='customers')b.value=validateCustomer(b.value);
      if(area==='cad')checkCadOrder(db,writer,id,b.value,old,requireArea);
      if(area==='cadTemplates'){
       try{b.value=validateCompanyTemplate(b.value);}catch{fail(400,'Ungültige Schema-Firmenvorlage.');}
      }
      if(area==='reports'){
       const consent=b.value?.employeeApproval;
       b.value=validateReport(b.value,{
        previous:old?JSON.parse(old.data):null,author:writer.user.name,company:writer.company.profile||{},now:new Date(clock()).toISOString(),
        resolveOrder(orderId){
         requireArea(writer,'orders');
         if(!orderId)return '';
         const order=db.prepare("SELECT data ->> '$.number' AS number FROM records WHERE company_id=? AND area='orders' AND id=?").get(writer.company.id,orderId);
         if(!order?.number)fail(400,'Dieser Auftrag ist nicht verfügbar.');
         return order.number;
        }
       });
       if(consent)sealReport(db,writer,id,b.value,consent);
      }
      if(!old&&area!=='offers')checkNotDeleted(db,writer.company.id,area,id);
      checkAssignedNumbers(db,writer.company.id,area,id,b.value,old);
      if(area==='offers'&&id==='offers')trackOfferRemoval(db,writer,clock,old,b.value);
      const data=JSON.stringify(b.value),used=companyStorageBytes(db,s.company.id);if(used-(old?.bytes||0)+Buffer.byteLength(data)>companyStorageLimit)fail(413,'Speichergrenze des Testbetriebs erreicht (500 MB).');const revision=(old?.revision||0)+1;saveTrackedRecord(db,writer,clock,area,id,old,b.value,data,revision);if(area==='offers'&&id==='offers'&&b.offerChanges){
       for(const change of b.offerChanges)if(change.after)audit(db,s.user.id,s.company.id,'record.saved','offers:'+change.id);
      }else audit(db,s.user.id,s.company.id,'record.saved',area+':'+id);
      return {ok:true,revision};
      }));
     }
    }
    fail(404,'Schnittstelle nicht gefunden.');
   }
   if(!['GET','HEAD'].includes(method))fail(405,'Methode nicht erlaubt.');
   if(path==='/sw.js'){res.setHeader('Content-Type','text/javascript');return res.end("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k)))),self.registration.unregister()])));");}
   // Normalize before route/permission checks; redirect only verified page files.
   const pageWithSlash=/\.html\/+$/i.test(path);
   let name=path==='/'?'home.html':path.slice(1);
   // A second base URL lets the orders page retry a failed module graph
   // without reusing cached redirects. Apply the normal permissions below.
   if(/^order-modules\/(?:platform|ui|offerten)\/[\w-]+\.mjs$/.test(name)||name==='order-modules/platform/change-notice.css')name=name.slice('order-modules/'.length);
   if(pageWithSlash)name=name.replace(/\/+$/,'');if(!name||name.includes('\\')||name.split('/').some(p=>p.startsWith('.'))||!(/^(?:platform|ui|cad|offerten|waerme|ew|EW|Aufbauabstaende|produkte|regie)\//.test(name)||/^(?:home|impressum|datenschutz|index|portal|login|lager|planung|auftraege|lieferscheine|kunden|regierapport|cad|offerten|waermeberechnung|technik|ew|schienenrechner|drahtfarben|aufbauabstaende)\.html$/.test(name)||/^(?:icon-\d+\.png|manifest\.webmanifest|(?:ew|aufbau)-[\w-]+\.json|drahtfarben\.txt)$/.test(name)))fail(404,'Datei nicht gefunden.');
   const sharedDocumentAsset=/^offerten\/(core|sbr|offer-document|offer-pdf|image-pdf|document-data|document-mail|mail-data)\.(mjs|css)$/.test(name);
   const s=session(req),module=sharedDocumentAsset?null:pageModule(name),tool=sharedDocumentAsset?null:pageTool(name),privatePage=sharedDocumentAsset||['index.html','portal.html'].includes(name);if((module||tool||privatePage)&&(!s||s.user.mustChangePassword&&name!=='portal.html')){const reason=sessions.reason(req);res.writeHead(302,{Location:s?'/portal.html':'/login.html'+(reason?'?reason='+reason:'')});return res.end();}if(tool==='technical'){if(!Object.values(technicalTabs).some(k=>['read','write'].includes(s.permissions[k])))fail(403,'Keine technischen Tabellen freigeschaltet.');}else if(tool)requireArea(s,tool);
   // Expose just the browser builds, after the respective CAD / EW licence check.
   const pdfAsset=/^(?:cad|ew)\/pdfjs\/(pdf(?:\.worker)?\.min\.mjs)$/.exec(name);
   const documentAssets={
    'platform/pdf-lib.mjs':'pdf-lib/dist/pdf-lib.esm.min.js',
    'platform/fflate.mjs':'fflate/esm/browser.js',
    'platform/lato.ttf':'@expo-google-fonts/lato/400Regular/Lato_400Regular.ttf',
    'platform/lato-bold.ttf':'@expo-google-fonts/lato/700Bold/Lato_700Bold.ttf',
    'platform/open-sans.ttf':'@expo-google-fonts/open-sans/400Regular/OpenSans_400Regular.ttf',
    'platform/open-sans-bold.ttf':'@expo-google-fonts/open-sans/700Bold/OpenSans_700Bold.ttf'
   };
   const asset=pdfAsset?'node_modules/pdfjs-dist/legacy/build/'+pdfAsset[1]:documentAssets[name]?'node_modules/'+documentAssets[name]:name;
   const file=await realpath(resolve(root,asset)).catch(()=>null);if(!file||!file.startsWith(resolve(root)+sep))fail(404,'Datei nicht gefunden.');const info=await stat(file);if(!info.isFile())fail(404,'Datei nicht gefunden.');
   if(pageWithSlash||/\.(?:mjs|js)\/+$/i.test(name)){
    // Pages and relative module imports need a file URL, not a directory URL.
    // Keep section/filter parameters and bypass cached permanent redirects.
    const target=new URL(url);target.pathname=target.pathname.replace(/(?:\/|%2f)+$/gi,'');target.searchParams.set(pageWithSlash?'sb_page_path':'sb_module_path','1');
    res.writeHead(307,{Location:target.pathname+target.search});return res.end();
   }
   let bytes=await readFile(file),type={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf','.ttf':'font/ttf','.webmanifest':'application/manifest+json','.txt':'text/plain'}[extname(file)]||'application/octet-stream';
   if(name.endsWith('.html')){
    let html=bytes.toString();
    if(seo.isPublic(path)){res.setHeader('X-Robots-Tag','index, follow');html=html.replace(/<head>/i,'<head>'+seo.markup(path));}html=html.replace(/if\((['"]serviceWorker['"] in navigator|['"]serviceWorker['"]in navigator)/g,'if(!globalThis.__companyMode&&($1)').replaceAll('DRAHTWERK','SchaltBase').replaceAll('Drahtwerk','SchaltBase').replaceAll('TinLine','');html=html.replace(/<head>/i,()=>'<head>'+(s&&(module||tool||privatePage)?sessionMarkup(s):'')+'<script src="/platform/runtime.js"></script>'+(module||tool||privatePage?'<script type="module" src="/platform/shell.mjs"></script>':''));bytes=Buffer.from(html);}
   // The public brand favicon must not inherit the application's noindex rule.
   if(['platform/schaltbase-icon.png','platform/schaltbase-signatur.png'].includes(name)){
    res.removeHeader('X-Robots-Tag');
    res.setHeader('Cache-Control','public, max-age=86400');
   }
   // Never compress pages with session data. Compress the public landing
   // pages and static scripts/styles/dictionaries on clients that support it.
   if(bytes.length>1200&&(/\.(css|m?js|json)$/.test(name)||['home.html','impressum.html','datenschutz.html'].includes(name))){
    res.setHeader('Vary','Accept-Encoding');
    if(/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')){
     bytes=await compress(bytes,{level:4});res.setHeader('Content-Encoding','gzip');
    }
   }
   res.setHeader('Content-Type',type);res.setHeader('Content-Length',bytes.length);res.end(method==='HEAD'?undefined:bytes);
  }catch(error){const status=error.status||500;if(!res.headersSent)json(res,{error:status===500?'Interner Fehler. Bitte erneut versuchen.':error.message},status);else res.end();if(status===500)console.error('Request failed:',error.code||error.name);}
 });
 server.once('listening',bridge.start);
 server.once('listening',vsasCatalog.start);
 server.once('close',()=>{bridge.close();vsasCatalog.close();clearInterval(timer);filing.close();});
 return server;
}
