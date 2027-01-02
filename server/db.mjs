import {defaults} from '../platform/pricing.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {initialPlans,emptyProfile} from '../platform/model.mjs';
export function openDatabase(path){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
 const db=new DatabaseSync(path,{timeout:5000});if(path!==':memory:')chmodSync(path,0o600);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS prices(id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS company_login_prefix ON companies(lower(json_extract(data,'$.loginPrefix'))) WHERE json_extract(data,'$.loginPrefix') IS NOT NULL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,company_id TEXT REFERENCES companies(id),email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('developer','admin','member')),permissions TEXT NOT NULL,password TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,must_change INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),company_id TEXT REFERENCES companies(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL,last_seen INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS session_notices(hash TEXT PRIMARY KEY,reason TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS session_owner ON sessions(user_id);
 CREATE TABLE IF NOT EXISTS remembered_sessions(session_hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS records(company_id TEXT NOT NULL REFERENCES companies(id),area TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,updated_by TEXT NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL,PRIMARY KEY(company_id,area,id));
 CREATE TABLE IF NOT EXISTS proof_files(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, order_id TEXT NOT NULL, plant_id TEXT NOT NULL,
  id TEXT NOT NULL, kind TEXT NOT NULL, version INTEGER, name TEXT NOT NULL, created_at TEXT NOT NULL, pdf BLOB NOT NULL,
  PRIMARY KEY(company_id,order_id,id), UNIQUE(company_id,order_id,plant_id,kind,version));
 CREATE TABLE IF NOT EXISTS proof_images(
  company_id TEXT NOT NULL REFERENCES companies(id),id TEXT NOT NULL,slot TEXT,image TEXT NOT NULL,
  PRIMARY KEY(company_id,id), UNIQUE(company_id,slot));
 -- Never include provider credentials or work queues in portal responses or company exports.
 CREATE TABLE IF NOT EXISTS bexio_connections(
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  remote TEXT NOT NULL, name TEXT NOT NULL, generation TEXT NOT NULL, secret TEXT,
  config TEXT NOT NULL, auth_error INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS bexio_contacts(
  company_id TEXT NOT NULL REFERENCES bexio_connections(company_id) ON DELETE CASCADE,
  customer TEXT NOT NULL, contact INTEGER NOT NULL, PRIMARY KEY(company_id,customer));
 CREATE TABLE IF NOT EXISTS bexio_jobs(
  company_id TEXT NOT NULL REFERENCES bexio_connections(company_id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL, order_id TEXT, number TEXT NOT NULL, customer TEXT NOT NULL,
  payload TEXT, ticket TEXT NOT NULL, due INTEGER, status TEXT NOT NULL, updated INTEGER NOT NULL,
  quote INTEGER, quote_nr TEXT, sale INTEGER, sale_nr TEXT, snapshot TEXT, sending TEXT, comparison TEXT, rejection TEXT,
  lease INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(company_id,offer_id), UNIQUE(company_id,quote), UNIQUE(company_id,sale));
 CREATE INDEX IF NOT EXISTS bexio_due ON bexio_jobs(due);
 CREATE TABLE IF NOT EXISTS bexio_customer_sync(
  company_id TEXT PRIMARY KEY REFERENCES bexio_connections(company_id) ON DELETE CASCADE,
  actor TEXT NOT NULL, ticket TEXT NOT NULL, due INTEGER NOT NULL, lease INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, updated INTEGER, report TEXT);
 CREATE TABLE IF NOT EXISTS bexio_customer_links(
  company_id TEXT NOT NULL REFERENCES bexio_connections(company_id) ON DELETE CASCADE,
  contact INTEGER NOT NULL, local_id TEXT NOT NULL, baseline TEXT NOT NULL,
  PRIMARY KEY(company_id,contact), UNIQUE(company_id,local_id));
 CREATE TABLE IF NOT EXISTS bexio_deliveries(
  company_id TEXT NOT NULL REFERENCES bexio_connections(company_id) ON DELETE CASCADE,
  note_id TEXT NOT NULL, order_id TEXT NOT NULL, number TEXT NOT NULL, order_nr TEXT NOT NULL,
  status TEXT NOT NULL, due INTEGER, updated INTEGER NOT NULL, ticket TEXT NOT NULL,
  lease INTEGER NOT NULL DEFAULT 0, sending INTEGER NOT NULL DEFAULT 0, remote INTEGER, remote_nr TEXT,
  PRIMARY KEY(company_id,note_id), UNIQUE(company_id,remote));
 CREATE INDEX IF NOT EXISTS bexio_delivery_due ON bexio_deliveries(due);
 CREATE TABLE IF NOT EXISTS filing(
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,template TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,
  provider TEXT,secret TEXT,root TEXT,drive TEXT,path TEXT,connector TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS filing_agent ON filing(secret) WHERE provider='local';
 -- Keep developer grants separate from editable company profiles and licences.
 CREATE TABLE IF NOT EXISTS google_drive_tests(
  company_id TEXT PRIMARY KEY NOT NULL REFERENCES companies(id) ON DELETE CASCADE);
 CREATE TEMP VIEW google_drive_access AS
  SELECT id AS company_id FROM companies
  WHERE id IN (SELECT company_id FROM google_drive_tests) OR json_type(data,'$.internalWorkspace')='true';
 -- Pausing a test preserves its binding. Only management can see a paused row.
 CREATE TEMP VIEW active_filing AS
  SELECT * FROM filing f WHERE provider IS NOT 'google'
   OR EXISTS (SELECT 1 FROM google_drive_access a WHERE a.company_id=f.company_id);
 CREATE TABLE IF NOT EXISTS filing_sync(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,connector TEXT NOT NULL,
  completed INTEGER NOT NULL,PRIMARY KEY(company_id,connector));
 CREATE TABLE IF NOT EXISTS filing_devices(
  company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,host TEXT NOT NULL,folder TEXT NOT NULL,
  version TEXT NOT NULL,paired INTEGER NOT NULL,seen INTEGER,transfer INTEGER,fault TEXT);
 CREATE TABLE IF NOT EXISTS filing_links(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,connector TEXT NOT NULL,project TEXT NOT NULL,
  template TEXT NOT NULL,base TEXT NOT NULL,remote_id TEXT NOT NULL,order_id TEXT,PRIMARY KEY(company_id,connector,project));
 CREATE TABLE IF NOT EXISTS filing_jobs(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,area TEXT NOT NULL,ref TEXT NOT NULL,
  ticket TEXT NOT NULL,scheduled INTEGER,error TEXT,updated INTEGER,PRIMARY KEY(company_id,area,ref));
 CREATE INDEX IF NOT EXISTS filing_due ON filing_jobs(scheduled);
 CREATE TABLE IF NOT EXISTS filing_pdfs(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,connector TEXT NOT NULL,
  project TEXT NOT NULL,filename TEXT NOT NULL,remote_id TEXT NOT NULL,source TEXT NOT NULL,
  PRIMARY KEY(company_id,connector,project,filename));
 CREATE TABLE IF NOT EXISTS filing_entries(
  company_id TEXT NOT NULL,connector TEXT NOT NULL,project TEXT NOT NULL,
  filename TEXT NOT NULL,remote_id TEXT NOT NULL,kind TEXT NOT NULL,generated INTEGER NOT NULL,
  PRIMARY KEY(company_id,connector,project,filename),
  FOREIGN KEY(company_id,connector,project) REFERENCES filing_links(company_id,connector,project) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS report_seals(
  company_id TEXT NOT NULL,report_id TEXT NOT NULL,signature TEXT NOT NULL,stamp TEXT,
  PRIMARY KEY(company_id,report_id),
  FOREIGN KEY(company_id,signature) REFERENCES proof_images(company_id,id),
  FOREIGN KEY(company_id,stamp) REFERENCES proof_images(company_id,id));
 CREATE TABLE IF NOT EXISTS proof_seals(
  company_id TEXT NOT NULL,order_id TEXT NOT NULL,plant_id TEXT NOT NULL,kind TEXT NOT NULL,
  signature TEXT NOT NULL,stamp TEXT,PRIMARY KEY(company_id,order_id,plant_id,kind),
  FOREIGN KEY(company_id,signature) REFERENCES proof_images(company_id,id),
  FOREIGN KEY(company_id,stamp) REFERENCES proof_images(company_id,id));
 CREATE INDEX IF NOT EXISTS proof_signature_used ON proof_seals(company_id,signature);
 CREATE INDEX IF NOT EXISTS proof_stamp_used ON proof_seals(company_id,stamp);
 CREATE TABLE IF NOT EXISTS recycle(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, area TEXT NOT NULL, record_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE, title TEXT NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL,
  deleted_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(company_id,area,record_id));
 CREATE INDEX IF NOT EXISTS recycle_expiry ON recycle(expires_at);
 CREATE TABLE IF NOT EXISTS document_editions(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, area TEXT NOT NULL,
  version INTEGER NOT NULL, PRIMARY KEY(company_id,area));
 CREATE TRIGGER IF NOT EXISTS edition_insert AFTER INSERT ON records
 WHEN new.area IN ('offers','orders','reports','cad','cadTemplates','customers','heat','planningEvents')
 BEGIN
  INSERT INTO document_editions VALUES(new.company_id,new.area,1)
  ON CONFLICT(company_id,area) DO UPDATE SET version=version+1;
 END;
 CREATE TRIGGER IF NOT EXISTS edition_update AFTER UPDATE ON records
 WHEN new.area IN ('offers','orders','reports','cad','cadTemplates','customers','heat','planningEvents')
 BEGIN
  INSERT INTO document_editions VALUES(new.company_id,new.area,1)
  ON CONFLICT(company_id,area) DO UPDATE SET version=version+1;
 END;
 CREATE TRIGGER IF NOT EXISTS edition_delete AFTER DELETE ON records
 WHEN old.area IN ('offers','orders','reports','cad','cadTemplates','customers','heat','planningEvents')
 BEGIN
  INSERT INTO document_editions VALUES(old.company_id,old.area,1)
  ON CONFLICT(company_id,area) DO UPDATE SET version=version+1;
 END;
 CREATE TABLE IF NOT EXISTS document_numbers(company_id TEXT NOT NULL REFERENCES companies(id),kind TEXT NOT NULL,number TEXT NOT NULL COLLATE NOCASE,document_id TEXT NOT NULL,PRIMARY KEY(company_id,kind,number),UNIQUE(company_id,kind,document_id));
 CREATE TABLE IF NOT EXISTS document_series(company_id TEXT NOT NULL REFERENCES companies(id),kind TEXT NOT NULL,scope TEXT NOT NULL,next INTEGER NOT NULL,PRIMARY KEY(company_id,kind,scope));
 CREATE TABLE IF NOT EXISTS number_details(company_id TEXT NOT NULL,kind TEXT NOT NULL,document_id TEXT NOT NULL,scope TEXT NOT NULL,serial INTEGER NOT NULL,leader_id TEXT,PRIMARY KEY(company_id,kind,document_id),FOREIGN KEY(company_id,kind,document_id) REFERENCES document_numbers(company_id,kind,document_id));
 CREATE INDEX IF NOT EXISTS number_details_scope ON number_details(company_id,kind,scope);
 CREATE TABLE IF NOT EXISTS project_owners(
  company_id TEXT NOT NULL REFERENCES companies(id), kind TEXT NOT NULL, document_id TEXT NOT NULL,
  leader_id TEXT REFERENCES users(id), revision INTEGER NOT NULL, PRIMARY KEY(company_id,kind,document_id));
 CREATE TABLE IF NOT EXISTS workspaces(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  favourites TEXT, recent TEXT NOT NULL DEFAULT '[]', PRIMARY KEY(company_id,user_id));
 CREATE TABLE IF NOT EXISTS workspace_tasks(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, text TEXT NOT NULL, due TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL, PRIMARY KEY(company_id,user_id,id));
 CREATE TABLE IF NOT EXISTS planning_views(
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  staff_ids TEXT NOT NULL, PRIMARY KEY(company_id,user_id));
 CREATE TABLE IF NOT EXISTS project_views(
  company_id TEXT NOT NULL REFERENCES companies(id), user_id TEXT NOT NULL REFERENCES users(id), area TEXT NOT NULL,
  scope TEXT NOT NULL, cost_center TEXT NOT NULL, PRIMARY KEY(company_id,user_id,area));
 CREATE TABLE IF NOT EXISTS project_deputies(
  company_id TEXT NOT NULL REFERENCES companies(id), leader_id TEXT NOT NULL REFERENCES users(id),
  deputy_id TEXT NOT NULL REFERENCES users(id), starts_on TEXT NOT NULL, ends_on TEXT NOT NULL,
  PRIMARY KEY(company_id,leader_id));
 CREATE TABLE IF NOT EXISTS order_sources(company_id TEXT NOT NULL REFERENCES companies(id),offer_id TEXT NOT NULL,order_id TEXT NOT NULL,PRIMARY KEY(company_id,offer_id),UNIQUE(company_id,order_id));
 CREATE TABLE IF NOT EXISTS tool_changes(
  id INTEGER PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  tool TEXT NOT NULL, record_key TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  changed_at INTEGER NOT NULL, subject TEXT NOT NULL, details TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS changes_by_tool ON tool_changes(company_id,tool,id DESC);
 CREATE INDEX IF NOT EXISTS changes_by_record ON tool_changes(company_id,tool,record_key,id DESC);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at TEXT NOT NULL,actor TEXT,company_id TEXT,action TEXT NOT NULL,target TEXT);
 CREATE INDEX IF NOT EXISTS audit_by_company ON audit(company_id,id DESC);
 CREATE INDEX IF NOT EXISTS audit_by_actor ON audit(actor,id DESC);
 CREATE TABLE IF NOT EXISTS demo_requests(
  id INTEGER PRIMARY KEY AUTOINCREMENT,created_at INTEGER NOT NULL,
  company TEXT NOT NULL,email TEXT NOT NULL,message TEXT NOT NULL,
  sending_until INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS login_attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS workshop_templates(company_id TEXT NOT NULL REFERENCES companies(id),tool TEXT NOT NULL,data TEXT,revision INTEGER NOT NULL,updated_by TEXT NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL,PRIMARY KEY(company_id,tool));
 CREATE TABLE IF NOT EXISTS recycle_files(token TEXT PRIMARY KEY REFERENCES recycle(token) ON DELETE CASCADE, bytes BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS workshop_files(id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES companies(id),tool TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,uploaded_by TEXT NOT NULL REFERENCES users(id),uploaded_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS catalog_imports(id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES companies(id),user_id TEXT NOT NULL REFERENCES users(id),revision INTEGER NOT NULL,count INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS catalog_chunks(upload_id TEXT NOT NULL REFERENCES catalog_imports(id) ON DELETE CASCADE,seq INTEGER NOT NULL,data TEXT NOT NULL,bytes INTEGER NOT NULL,count INTEGER NOT NULL,PRIMARY KEY(upload_id,seq));
 CREATE TABLE IF NOT EXISTS vsas_connections(
   company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
   credentials BLOB NOT NULL, snapshot TEXT, updated INTEGER, count INTEGER NOT NULL DEFAULT 0,
   chunks INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0,
   attempt INTEGER, error TEXT, run TEXT, retry_at INTEGER NOT NULL DEFAULT 0
 );
 CREATE TABLE IF NOT EXISTS vsas_chunks(
   company_id TEXT NOT NULL REFERENCES vsas_connections(company_id) ON DELETE CASCADE,
   snapshot TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL,
   PRIMARY KEY(company_id,snapshot,seq)
 );
 CREATE TABLE IF NOT EXISTS catalog_heads(company_id TEXT PRIMARY KEY REFERENCES companies(id),upload_id TEXT NOT NULL REFERENCES catalog_imports(id),revision INTEGER NOT NULL,count INTEGER NOT NULL,chunks INTEGER NOT NULL,bytes INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS workshop_files_company ON workshop_files(company_id,tool);
 CREATE TABLE IF NOT EXISTS support_requests(id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES companies(id),developer_id TEXT NOT NULL REFERENCES users(id),session_hash TEXT NOT NULL,reason TEXT NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('read','write')),duration_minutes INTEGER NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL,request_expires INTEGER NOT NULL,approved_by TEXT REFERENCES users(id),approved_at INTEGER,expires_at INTEGER,permissions TEXT,ended_at INTEGER,end_reason TEXT);
 CREATE TABLE IF NOT EXISTS support_recipients(request_id TEXT NOT NULL REFERENCES support_requests(id),user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(request_id,user_id));
 CREATE TABLE IF NOT EXISTS support_context(session_hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,request_id TEXT NOT NULL REFERENCES support_requests(id));
 CREATE TABLE IF NOT EXISTS support_presence(session_hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,last_seen INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS support_requests_session ON support_requests(session_hash,status);
 CREATE INDEX IF NOT EXISTS support_requests_company ON support_requests(company_id,status);
 CREATE INDEX IF NOT EXISTS support_recipients_user ON support_recipients(user_id,request_id);
 `);
 const jobColumns=new Set(db.prepare('PRAGMA table_info(bexio_jobs)').all().map(c=>c.name));
 for(const column of ['comparison','rejection'])if(!jobColumns.has(column))
  db.exec(`ALTER TABLE bexio_jobs ADD COLUMN ${column} TEXT`);
 // Older requests were collected only for forwarding. Keep their original
 // deletion rule unless a developer explicitly starts processing one.
 const demoColumns=new Set(db.prepare('PRAGMA table_info(demo_requests)').all().map(c=>c.name));
 for(const [column,definition] of Object.entries({
  sent_at:'INTEGER', progress:"TEXT NOT NULL DEFAULT 'new'", notes:"TEXT NOT NULL DEFAULT ''",
  company_id:'TEXT REFERENCES companies(id) ON DELETE SET NULL',revision:'INTEGER NOT NULL DEFAULT 0',
  tracked:'INTEGER NOT NULL DEFAULT 0'
 }))if(!demoColumns.has(column))db.exec(`ALTER TABLE demo_requests ADD COLUMN ${column} ${definition}`);
 // Keep author references when removing an account; existing installations migrate on startup.
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='deleted_at'))db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');

 // Additive, restart-safe migration. Existing users keep their roles and rights.
 const columns=new Set(db.prepare('PRAGMA table_info(users)').all().map(c=>c.name));
 if(!columns.has('contact_email'))db.exec("ALTER TABLE users ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''");
 if(!columns.has('project_leader'))db.exec('ALTER TABLE users ADD COLUMN project_leader INTEGER NOT NULL DEFAULT 0');
 if(!columns.has('cost_center'))db.exec("ALTER TABLE users ADD COLUMN cost_center TEXT NOT NULL DEFAULT ''");
 if(!columns.has('leader_number'))db.exec("ALTER TABLE users ADD COLUMN leader_number TEXT NOT NULL DEFAULT ''");
 db.exec("CREATE UNIQUE INDEX IF NOT EXISTS project_leader_code ON users(company_id,cost_center,leader_number) WHERE project_leader=1 AND leader_number!='' AND deleted_at IS NULL");

 for(const p of initialPlans)db.prepare('INSERT OR IGNORE INTO plans VALUES (?,?)').run(p.id,JSON.stringify(p));
 // One-time addition to built-in packages. Existing users still need explicit report rights.
 if(db.prepare('PRAGMA user_version').get().user_version<4){
  for(const id of ['basis','planung','komplett']){
   const row=db.prepare('SELECT data FROM plans WHERE id=?').get(id);
   if(row){const plan=JSON.parse(row.data);if(!plan.modules.includes('reports')){plan.modules.push('reports');db.prepare('UPDATE plans SET data=? WHERE id=?').run(JSON.stringify(plan),id);}}
  }
  db.exec('PRAGMA user_version=4');
 }
 // Retire the accounting role without rebuilding users or removing their records/sessions.
 // Legacy installations keep the now unused column; new databases do not create it.
 if(db.prepare('PRAGMA user_version').get().user_version<5){
  db.exec('BEGIN IMMEDIATE');
  try{
   if(db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='accounting_role'))db.exec('UPDATE users SET accounting_role=0 WHERE accounting_role!=0');
   db.exec(`UPDATE users SET permissions=json_remove(permissions,'$.accounting') WHERE json_type(permissions,'$.accounting') IS NOT NULL;
    UPDATE support_requests SET permissions=json_remove(permissions,'$.accounting') WHERE permissions IS NOT NULL AND json_type(permissions,'$.accounting') IS NOT NULL;
    PRAGMA user_version=5; COMMIT;`);
  }catch(error){db.exec('ROLLBACK');db.close();throw error;}
 }
 if(db.prepare('PRAGMA user_version').get().user_version<6){
  db.exec('BEGIN IMMEDIATE');try{for(const id of ['basis','planung','komplett']){const row=db.prepare('SELECT data FROM plans WHERE id=?').get(id);if(row){const p=JSON.parse(row.data);if(!p.modules.includes('inventory')){p.modules.push('inventory');db.prepare('UPDATE plans SET data=? WHERE id=?').run(JSON.stringify(p),id);}}}db.exec('PRAGMA user_version=6; COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 }
 if(db.prepare('PRAGMA user_version').get().user_version<7){
  db.exec('BEGIN IMMEDIATE');
  try{
   const plan=object(db,'plans','komplett');
   if(plan&&!plan.modules.includes('planning'))saveObject(db,'plans',{...plan,modules:[...plan.modules,'planning']});
   db.exec('PRAGMA user_version=7; COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 db.prepare("INSERT OR IGNORE INTO prices(id,data) VALUES ('public',?)").run(JSON.stringify(defaults));
 // On an upgrade retain the most recently used browser per account.
 db.exec(`DELETE FROM sessions WHERE hash IN (
   SELECT hash FROM (SELECT hash,row_number() OVER (PARTITION BY user_id ORDER BY last_seen DESC,rowid DESC) AS position FROM sessions)
   WHERE position>1)`);
 return db;
}
export const rows=(db,table)=>db.prepare(`SELECT * FROM ${table}`).all(); // table is internal, never request data
export const object=(db,table,id)=>{const r=db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);return r?JSON.parse(r.data):null;};
export const saveObject=(db,table,value)=>db.prepare(`INSERT INTO ${table}(id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`).run(value.id,JSON.stringify(value));
export const publicRole=u=>u.role==='member'&&u.project_leader?'projectLeader':u.role;
export const publicUser=u=>u&&({id:u.id,companyId:u.company_id,login:u.email,username:u.email.includes('@')?'':u.email,email:u.email.includes('@')?u.email:(u.contact_email||''),name:u.name,role:publicRole(u),...(publicRole(u)==='projectLeader'?{costCenter:u.cost_center,leaderNumber:u.leader_number}:{}),permissions:JSON.parse(u.permissions),enabled:Boolean(u.enabled),mustChangePassword:Boolean(u.must_change),createdAt:u.created_at});
export function audit(db,actor,company,action,target=''){db.prepare('INSERT INTO audit(at,actor,company_id,action,target) VALUES (?,?,?,?,?)').run(new Date().toISOString(),actor,company,action,target);}

// A separate tenant lets a developer use every tool immediately without choosing a customer.
export function developerWorkspace(db,user){
 const id='developer-'+user.id;
 let company=object(db,'companies',id);
 if(!company){company={id,name:'Entwickler-Arbeitsplatz',internalWorkspace:true,ownerId:user.id,planId:'komplett',startsOn:'2000-01-01',endsOn:'9999-12-31',enabled:true,seats:1,profile:emptyProfile()};saveObject(db,'companies',company);}
 return company;
}
