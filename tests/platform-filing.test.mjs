import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm,symlink,writeFile,mkdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {cloudBroker,cloudDrive} from '../server/cloud-drive.mjs';
import {localDrive} from '../server/folder-agent.mjs';
import {directoryTree} from '../server/project-folders.mjs';
import {defaults,validateTemplate,folderPlan,sample,validName} from '../platform/filing-model.mjs';

test('folder templates expand by project and plant, handle missing type numbers and reject unsafe paths',()=>{
 const template=validateTemplate({...defaults(),orderBase:'Projekte/{jahr}/{kunde}/{nummer} {projekt}',photos:'Montage/Fotos'});
 const doc={...sample,customer:'A/B',plants:[{id:'one',name:'UV'},{id:'two',name:'UV'}]};
 const {base,folders}=folderPlan(template,'order',doc);
 assert.equal(base,'Projekte/2027/A_B/AU-0100-100000 Erweiterung Werkhalle');
 assert.deepEqual(folders.filter(f=>f.kind==='photos').map(f=>f.path),['04 Anlagen/01 – UV/Montage/Fotos','04 Anlagen/02 – UV/Montage/Fotos']);
 for(const k of ['../Bild','/Bild','C:\\Test','A//B','CON','test/..','Foto/{unknown}'])
  assert.throws(()=>validateTemplate({...template,photos:k}),e=>e.status===400);
 assert.throws(()=>validateTemplate({...template,orderBase:'{jahr}/{kunde}'}));
 assert.throws(()=>validateTemplate({...template,reports:template.offer}));
 for(const s of ['.git','A.. ','a/b','A\\B','LPT1.pdf','a\u202eb.png'])assert.equal(validName(s),false);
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
 const broker=cloudBroker('https://example.org',env);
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
 for(const provider of ['microsoft','sharepoint','google']){
  const url=new URL(broker.begin(s,provider,'https://demo.sharepoint.com/sites/demo').url);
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
 }
});
