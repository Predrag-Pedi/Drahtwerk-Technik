import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm,symlink,writeFile,mkdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {cloudBroker,cloudDrive} from '../server/cloud-drive.mjs';
import {localDrive} from '../server/folder-agent.mjs';
import {directoryTree} from '../server/project-folders.mjs';
import {orderFolder} from '../server/order-folders.mjs';
import {openDatabase} from '../server/db.mjs';
import {defaults,validateTemplate,folderPlan,sample,validName,editableTemplate,editDirectory,projectKeys,plantKeys} from '../platform/filing-model.mjs';

test('folder templates expand by project and plant, handle missing type numbers and reject unsafe paths',()=>{
 const template=validateTemplate({...defaults(),dirs:{...defaults().dirs,plant:['Montage','Montage/Fotos']},orderBase:'Projekte/{jahr}/{kunde}/{nummer} {projekt}',photos:'Montage/Fotos'});
 const doc={...sample,customer:'A/B',plants:[{id:'one',name:'UV'},{id:'two',name:'UV'}]};
 const {base,folders}=folderPlan(template,'order',doc);
 assert.equal(base,'Projekte/2027/A_B/AU-0100-100000 Erweiterung Werkhalle');
 assert.deepEqual(folders.filter(f=>f.kind==='photos').map(f=>f.path),['01 – UV/Montage/Fotos','02 – UV/Montage/Fotos']);
 for(const k of ['../Bild','/Bild','C:\\Test','A//B','CON','test/..','Foto/{unknown}'])
  assert.throws(()=>validateTemplate({...template,photos:k}),e=>e.status===400);
 assert.throws(()=>validateTemplate({...template,orderBase:'{jahr}/{kunde}'}));
 assert.equal(validateTemplate({...template,reports:template.offer}).reports,template.offer);
 for(const s of ['.git','A.. ','a/b','A\\B','LPT1.pdf','a\u202eb.png'])assert.equal(validName(s),false);
});

test('compact folders use the project and plant roots and allow no extra directories',()=>{
 const t=validateTemplate(defaults());
 const paths=(t,stage)=>[...new Set(folderPlan(t,stage,sample).folders.map(x=>x.path))].filter(Boolean);
 assert.deepEqual(paths(t,'offer'),['Büro']);
 assert.deepEqual(paths(t,'order'),['Büro','Rapporte','T-2027-0001 – HV Hauptverteilung','T-2027-0002 – UV Werkstatt']);
 const flat=validateTemplate(t.dirs.project.reduce((v,path)=>editDirectory(v,'project',{path,remove:true}),t));
 for(const stage of ['offer','cancelled','report'])assert.deepEqual(paths(flat,stage),[]);
 assert.deepEqual(paths(flat,'order'),paths(t,'order').slice(2));
 assert.equal(flat.reports,'');
 assert.equal(t.reports,'Rapporte');
});

test('folder changes follow descendants and assignments without changing the original template',()=>{
 const t=editDirectory(defaults(),'plant',{name:'Montage'});
 const u=editDirectory(t,'plant',{parent:'Montage',name:'Bilder'});
 u.photos='Montage/Bilder';
 u.dispo=u.schema='Montage';
 const v=validateTemplate(editDirectory(u,'plant',{path:'Montage',name:'Werkstatt'}));
 assert.deepEqual(v.dirs.plant,['Werkstatt','Werkstatt/Bilder']);
 assert.equal(v.photos,'Werkstatt/Bilder');
 assert.equal(v.dispo,'Werkstatt');
 assert.equal(u.dispo,'Montage');
 assert.equal(editDirectory(v,'plant',{path:v.photos,remove:true}).photos,'Werkstatt');
 const w=editDirectory(v,'plant',{path:'Werkstatt',remove:true});
 assert.deepEqual(w.dirs.plant,[]);
 assert.equal(w.photos,'');
 assert.equal(w.schema,'');
 const manual=editDirectory(w,'project',{name:'Besprechungen'});
 for(const stage of ['offer','order'])assert.ok(folderPlan(manual,stage,sample).folders.some(f=>f.path==='Besprechungen'&&f.kind.startsWith('extra:')));
 for(const name of ['..','/Bild','a/b','x{y}','werkstatt','CON','X.','..'+String.fromCharCode(92)+'test',''])assert.throws(()=>editDirectory(v,'plant',{name}));
 assert.throws(()=>editDirectory(v,'plant',{path:'Werkstatt',parent:'Werkstatt/Bilder',name:'A'}));
 assert.throws(()=>validateTemplate({...v,photos:'Büro'}));
 assert.throws(()=>validateTemplate({...v,dirs:{...v.dirs,plant:['A/B']}}));
 assert.throws(()=>validateTemplate({...v,dirs:{...v.dirs,project:['Büro','Bu\u0308ro','Rapporte']}}));
 const collision=editDirectory(v,'project',{name:'T-2027-0001 – HV Hauptverteilung'});
 assert.throws(()=>validateTemplate(collision));
});

test('old templates keep their paths and can be edited without retyping them',()=>{
 const legacy={...defaults(),...Object.fromEntries([...projectKeys,...plantKeys].map(k=>[k,k])),plant:'Anlagen/{index}',photos:'Bilder/Werkstatt'};
 delete legacy.dirs;
 const old=validateTemplate(legacy),updated=validateTemplate(editableTemplate(old));
 assert.deepEqual(old,legacy);
 assert.ok(updated.dirs.plant.includes('Bilder'));
 for(const k of [...projectKeys,...plantKeys])assert.equal(updated[k],old[k]);
 assert.throws(()=>validateTemplate({...legacy,offer:legacy.reports}));
});

test('folder agent keeps uploads in the assigned folder, never adopts a foreign folder or overwrites an upload',async t=>{
 const root=await mkdtemp(resolve(tmpdir(),'sb-agent-'));
 t.after(()=>rm(root,{force:true,recursive:true}));
 const path=resolve(root,'allowed');await mkdir(path);
 await writeFile(resolve(root,'other.txt'),'outside');
 await symlink(resolve(root,'other.txt'),resolve(path,'link.txt'));
 const call=await localDrive(path);
 assert.deepEqual(await call({op:'list'}),[]);
 await assert.rejects(call({op:'list',dir:'../outside'}));
 await assert.rejects(call({op:'write',name:'../other.txt',data:'QQ=='}));
 await assert.rejects(call({op:'read',id:'link.txt'}));
 const tree=directoryTree({root:''},call);
 const dir=await tree.place({base:'Projekte/A'});
 await assert.rejects(tree.place({base:'Projekte/A'}),e=>e.status===409);
 await tree.write(dir,'test.txt',Buffer.from('Hallo'));
 await assert.rejects(tree.write(dir,'Test.txt',Buffer.from('Ersatz')),e=>e.status===409);
 assert.equal(await tree.read(dir,'test.txt'),Buffer.from('Hallo').toString('base64'));
 assert.equal(await readFile(resolve(root,'other.txt'),'utf8'),'outside');
});

const json=data=>new Response(JSON.stringify(data));
const graph='https://graph.microsoft.com/v1.0';
test('OneDrive order browser reads one level at a time, including folders outside the template',async t=>{
 const db=openDatabase(':memory:');
 t.after(()=>db.close());
 const config={company_id:'company',connector:'test',root:'root'};
 const template=defaults();
 for(const key of projectKeys)template[key]='Büro';
 const plan={project:'o:test',...folderPlan(template,'order',sample)};
 const items={
  root:[{id:'order',name:'Auftrag',folder:{}}],
  order:[{id:'shortcut',name:'Freigabe',folder:{},remoteItem:{}},{id:'manual',name:'Baupläne',folder:{}}],
  manual:[{id:'first',name:'EG',folder:{}}],
  first:[{id:'doc',name:'Leitungen.pdf',file:{},size:9}]
 };
 const reads=[];
 t.mock.method(globalThis,'fetch',async url=>{
  const id=new URL(url).pathname.split('/').at(-2);
  reads.push(id);
  if(id==='doc')return new Response('%PDF-Test');
  return json({value:items[id]});
 });
 const drive=directoryTree(config,cloudDrive('microsoft','test','drive'));
 const base=await drive.walk('Auftrag');
 const visit=trail=>orderFolder(db,config,plan,drive,base,trail,()=>true);
 const root=await visit([]);
 const [manual]=root.folders(await drive.children(root.dir));
 assert.deepEqual(root.folders(await drive.children(root.dir)).map(f=>f.name),['Baupläne']);
 assert.equal(manual.category,'external');
 assert.deepEqual(reads,['root','order']);
 const parent=await visit([manual.key]);
 const [floor]=parent.folders(await drive.children(parent.dir));
 const folder=await visit([manual.key,floor.key]);
 assert.equal(folder.path,'Baupläne/EG');
 assert.equal(await drive.read(folder.dir,'Leitungen.pdf'),Buffer.from('%PDF-Test').toString('base64'));
 assert.deepEqual(reads,['root','order','manual','first','doc']);
});

test('a readable nested target stays reachable through a restricted parent without exposing its other contents',async t=>{
 const db=openDatabase(':memory:');
 t.after(()=>db.close());
 const config={company_id:'company',connector:'test',root:'root'};
 const plan={project:'test',folders:[{path:'Büro',kind:'offer'},{path:'Büro/Auftrag',kind:'confirmation'}]};
 const item=name=>({name,uid:name,id:name,folder:true});
 const root=item('Projekt');
 const items={Projekt:[item('Büro')],Büro:[item('Auftrag'),item('Kalkulation')]};
 const drive=directoryTree(config,async({dir})=>items[dir]);
 const visit=trail=>orderFolder(db,config,plan,drive,root,trail,f=>f.kind==='confirmation');
 const [office]=(await visit([])).folders(items.Projekt);
 const parent=await visit([office.key]);
 assert.equal(parent.unclassified,false);
 const visible=parent.folders(items.Büro);
 assert.deepEqual(visible.map(f=>f.name),['Auftrag']);
 assert.equal((await visit([office.key,visible[0].key])).unclassified,true);
});

test('Graph and Google listing follows pagination, skips shortcuts and supports changes in the selected library',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  url=String(url);
  calls.push({url,...options});
  if(url.includes('/children?'))return json({value:[{name:'A',id:'a',folder:{}},{name:'shortcut',id:'b',remoteItem:{}}],'@odata.nextLink':graph+'/page2'});
  if(url.endsWith('/page2'))return json({value:[{id:'f',name:'test.pdf',file:{},size:3,eTag:'ver'}]});
  if(url.includes('/files?')&&options.method===undefined){
   if(url.includes('pageToken='))return json({files:[{id:'end',name:'test.txt'}]});
   return json({nextPageToken:'page',files:[{id:'1',name:'ref',mimeType:'application/vnd.google-apps.shortcut'}]});
  }
  if(url.includes('uploadType=resumable'))return new Response(null,{headers:{location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=demo'}});
  if(url.includes('/content')&&options.method!=='PUT')return new Response(null,{status:302,headers:{location:'https://demo.sharepoint.com/file'}});
  if(url==='https://demo.sharepoint.com/file')return new Response('demo');
  return json({id:'result',name:'test',folder:{}});
 });
 const ms=cloudDrive('sharepoint','mock','drive'),google=cloudDrive('google','mock','');
 assert.deepEqual((await ms({op:'list',dir:'root'})).map(x=>x.name),['A','test.pdf']);
 assert.equal((await google({op:'list',dir:'root'})).length,1);
 await ms({op:'move',dir:'new',id:'existing',name:'AU-03'});
 assert.deepEqual(JSON.parse(calls.at(-1).body),{name:'AU-03',parentReference:{id:'new'}});
 await google({op:'move',dir:'orders',oldDir:'quotes',id:'existing',name:'AU-03'});
 assert.match(calls.at(-1).url,/addParents=orders&removeParents=quotes/);
 await ms({op:'write',dir:'new',name:'abc.pdf',data:'QUJD'});
 assert.match(calls.at(-1).url,/conflictBehavior=fail/);
 await ms({op:'write',dir:'new',uid:'f',id:'f',etag:'ver',name:'abc.pdf',data:'REVG'});
 assert.equal(calls.at(-1).headers['If-Match'],'ver');
 assert.equal(await ms({op:'read',id:'f'}),Buffer.from('demo').toString('base64'));
 assert.equal(calls.at(-1).headers,undefined);
 await google({op:'write',dir:'orders',name:'Foto.jpg',data:Buffer.alloc(5500000).toString('base64')});
 assert.equal(calls.at(-1).method,'PUT');assert.equal(calls.at(-1).body.length,5500000);
});

test('OAuth selects a subfolder, binds only to originating session and company, and never returns refresh tokens to browser',async t=>{
 const env={SCHALTBASE_DRIVE_KEY:Buffer.alloc(32,1).toString('base64'),SCHALTBASE_MICROSOFT_CLIENT_ID:'app',SCHALTBASE_MICROSOFT_CLIENT_SECRET:'value',SCHALTBASE_GOOGLE_CLIENT_ID:'app',SCHALTBASE_GOOGLE_CLIENT_SECRET:'value'};
 const s={hash:'session',company:{id:'c'}};
 let permitted=true;
 const broker=cloudBroker('https://example.org',env,()=>permitted);
 assert.throws(()=>broker.begin(s,'sharepoint','https://example.com/sites/demo'));
 const folder={id:'project',name:'Ablage',folder:{}};
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.endsWith('/token'))return json({access_token:'short',refresh_token:'long-duration',expires_in:3000});
  if(url.includes('/sites/demo.sharepoint.com'))return json({id:'site1'});
  if(url.endsWith('/sites/site1/drives'))return json({value:[{id:'library',name:'Arbeitsordner'}]});
  if(url.includes('/drives?pageSize'))return json({drives:[]});
  if(url.includes('/files/root?'))return json({id:'root'});
  if(url.includes('/files?'))return json({files:[folder]});
  if(url.endsWith('/root'))return json({id:'root',parentReference:{driveId:'drive'}});
  return json({value:[folder]});
 });
 const scopes={
  microsoft:'offline_access Files.ReadWrite',
  sharepoint:'offline_access Files.ReadWrite.All Sites.Read.All',
  google:'https://www.googleapis.com/auth/drive'
 };
 for(const provider of Object.keys(scopes)){
  const url=new URL(broker.begin(s,provider,'https://demo.sharepoint.com/sites/demo').url);
  assert.equal(url.searchParams.get('scope'),scopes[provider]);
  assert.equal(url.searchParams.get('response_type'),'code');
  const state=url.searchParams.get('state');
  assert.equal(url.searchParams.get('redirect_uri'),'https://example.org/api/filing-return');
  const callback=new URL('https://example.org/api/filing-return?code=test&state='+state);
  broker.returned(callback,{writeHead(){},end(){}});
  assert.throws(()=>broker.returned(callback,{}));
  const select=(action,session=s)=>broker.select(session,{state,action,index:0});
  await assert.rejects(select('finish',{...s,hash:'different'}));
  await assert.rejects(select('finish',{...s,company:{id:'other'}}));
  let picker=await select('finish');
  if(provider!=='microsoft')picker=await select('open');
  assert.deepEqual(picker.names,['Ablage']);
  assert.doesNotMatch(JSON.stringify(picker),/long-duration/);
  await select('open');
  const bound=await select('bind');
  assert.notEqual(bound.secret,'long-duration');assert.equal(bound.root,'project');
  await assert.rejects(select('bind'));
  await assert.rejects(broker.connect({...bound,company_id:'other'},()=>{}));
  const drive=await broker.connect({...bound,company_id:'c'},()=>{});
  assert.equal((await drive({op:'list',dir:'project'}))[0].name,'Ablage');
  if(provider==='google'){
   permitted=false;
   await assert.rejects(drive({op:'list',dir:'project'}),{status:403});
   await assert.rejects(broker.connect({...bound,company_id:'c'},()=>{}),{status:403});
  }
 }
});
