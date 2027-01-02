import {request} from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {products} from '../platform/products.mjs';
import {productScene} from '../platform/workflow-demo.mjs';
import {formatDocumentNumber, validateNumberSetting} from '../platform/number-format.mjs';
import {createApp} from '../server/app.mjs';
import {openDatabase} from '../server/db.mjs';

const root = resolve(import.meta.dirname,'..');
const home = readFileSync(resolve(root,'home.html'),'utf8');
const published = products.filter(product => product.promote !== false);
const sampleDocuments = ['offerte','schema','dispo','stuecknachweis','bauartnachweis','konformitaet'];

test('the office links to a parcel example and a separate signed order delivery', () => {
  const office=home.match(/<article [^>]*id="buero"[\s\S]*?<\/article>/)[0];
  assert.match(office,/produkte\/lieferscheine\.html[\s\S]*produkte\/regierapport\.html/);
  const page=readFileSync(resolve(root,'produkte/lieferscheine.html'),'utf8');
  const [slip,parcel,receipt]=[0,1,2].map(i=>productScene('lieferscheine',i));
  assert.ok(page.includes(slip));
  assert.match(slip,/LS-00042[\s\S]*Ohne Auftrag[\s\S]*Ohne Unterschrift/);
  assert.match(parcel,/LS-00042[\s\S]*Sichttasche C5[\s\S]*Elektro Linde AG[\s\S]*Ordner «Lieferscheine»/);
  assert.match(receipt,/LS-00043[\s\S]*Unterschrieben[\s\S]*AU-0100-100000[\s\S]*Auftragsordner/);
  assert.doesNotMatch(receipt,/LS-00042/);
});

test('the public workspace identifies the demo without a personal profile', () => {
  const header = home.match(/<div class="preview-top">([\s\S]*?)<\/div>/)[1];
  assert.equal(header.replace(/<[^>]+>/g,'').trim(),'SchaltBase Demo');
  assert.match(header,/<strong translate="no">SchaltBase Demo<\/strong>/);
});

test('the public order example matches the configured number format, recent projects and search', () => {
  const setting = validateNumberSetting('order',{mode:'centerLeader',prefix:'AU-',separator:'-',digits:3,next:0});
  const number = formatDocumentNumber(setting,'2026',{costCenter:'0100',leaderNumber:'100'});
  const [,label,parts] = home.match(/<div class="segments" translate="no" aria-label="([^"]+)">(.+?)<\/div>/);
  assert.equal(label,number);
  assert.deepEqual([...parts.matchAll(/<b>([^<]+)<\/b>/g)].map(m=>m[1]),['AU-', '0100-', '100', '000']);
  for (const section of ['preview-body','preview-results']) {
    const docs = home.split(`class="${section}"`)[1].split('class="preview-docs">')[1].split('</div>')[0];
    assert.ok(docs.includes(` · ${number}</span>`),section);
  }
});

test('all sample projects, favourite tools and demo tabs lead to an existing panel', () => {
  const tabs = [...home.matchAll(/data-demo="([^"]+)"/g)].map(m => m[1]);
  for (const [,name] of home.matchAll(/data-show-demo="([^"]+)"/g)) assert.ok(tabs.includes(name),name);
  const orderDemo = home.split('id="clip-orders"')[1].split('role="tabpanel"')[0];
  assert.match(home,/data-show-demo="orders" data-show-frame="proofs"/);
  assert.match(orderDemo,/data-frame="proofs"/);
  assert.ok(tabs.includes('rails'));
  for (const name of tabs) {
    assert.ok(home.includes(`aria-controls="panel-${name}"`));
    assert.ok(home.includes(`id="panel-${name}" role="tabpanel" aria-labelledby="tab-${name}"`));
  }
  const ids = [...home.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for (const [,id] of home.matchAll(/href="(?:\/home\.html)?#([^"]+)"/g)) assert.ok(ids.includes(id),id);
});

test('the public company information is linked from every example and the login', () => {
  const page = name => readFileSync(resolve(root,name+'.html'),'utf8');
  const footer = html => html.match(/<footer class="home-footer">[\s\S]*?<\/footer>/)?.[0];
  const legal = ['impressum', 'datenschutz'];
  for (const file of [...legal, ...published.map(p => 'produkte/'+p.id)]) {
    assert.equal(footer(page(file)),footer(home),file);
  }
  for (const name of legal) {
    const link = 'href="/'+name+'.html"';
    assert.ok(footer(home).includes(link));
    assert.ok(page('login').includes(link));
    assert.match(page(name),/href="mailto:info@schaltbase\.ch/);
  }
  for (const anchor of ['ueber-schaltbase','faq','datensicherheit']) {
    assert.ok(footer(home).includes('href="/home.html#'+anchor+'"'));
  }
  const form = home.match(/<dialog id="demoRequest"[\s\S]*?<\/dialog>/)[0];
  assert.match(form,/<a [^>]*href="\/datenschutz\.html#anfragen"[^>]*target="_blank"/);
  for (const [,anchor] of home.matchAll(/href="\/datenschutz\.html#([^"]+)"/g)) {
    assert.ok(page('datenschutz').includes('id="'+anchor+'"'),anchor);
  }
  assert.match(home,/<section class="faq"[\s\S]*?<details[\s\S]*?data-demo-request/);
});

test('the homepage only advertises Microsoft storage and Windows Server even with Google Drive configured', async t => {
  const db = openDatabase(':memory:');
  const previous = process.env;
  process.env = {...previous,SCHALTBASE_DRIVE_KEY:Buffer.alloc(32,1).toString('base64'),
    SCHALTBASE_GOOGLE_CLIENT_ID:'demo',SCHALTBASE_GOOGLE_CLIENT_SECRET:''};
  t.after(()=>{process.env=previous;db.close();});
  const server=createApp({db,root,origin:'http://localhost'});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>{server.closeAllConnections();server.close();});
  const page=()=>new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path:'/',headers:{host:'localhost'}},r=>{
      let body='';
      r.setEncoding('utf8');
      r.on('data',part=>body+=part);
      r.on('end',()=>resolve(body));
    });
    req.on('error',reject);req.end();
  });
  const initial=await page();
  assert.match(initial,/OneDrive[\s\S]*SharePoint[\s\S]*Windows Server/);
  assert.doesNotMatch(initial,/\bNAS\b|Synology|Docker Compose/);
  assert.doesNotMatch(initial,/Google Drive|data-google-drive|storage\.svg#google/);
  process.env.SCHALTBASE_GOOGLE_CLIENT_SECRET='local-test';
  assert.doesNotMatch(await page(),/Google Drive|data-google-drive|storage\.svg#google/);
});

test('public pages and assets are accessible while tool applications require a login', async t => {
  const db = openDatabase(':memory:');
  const origin = 'http://127.0.0.1:4173';
  const server = createApp({db,root,origin});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const get = path => new Promise((resolve,reject) => {
    const req = request({hostname:'127.0.0.1',port:server.address().port,path,headers:{host:new URL(origin).host}},r=>{
      let body = '';
      r.setEncoding('utf8');
      r.on('data',part=>body+=part);
      r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body}));
    });
    req.on('error',reject);
    req.end();
  });
  await t.test('the email signature links to a public double-resolution PNG over HTTPS', async () => {
    const html = readFileSync(resolve(root,'docs/schaltbase-signatur.html'),'utf8');
    const src = html.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1];
    assert.equal(src,'https://schaltbase.ch/platform/schaltbase-signatur.png');
    const path = new URL(src).pathname;
    const logo = await get(path);
    assert.equal(logo.status,200);
    assert.equal(logo.headers['content-type'],'image/png');
    const png = readFileSync(resolve(root,path.slice(1)));
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[92,92]);
    assert.match(html,/<img\b[^>]*width="46"[^>]*height="46"/);
  });
  const directory = home.match(/<section [^>]*id="werkzeuge"[\s\S]*?<\/section>/)[0];
  const sitemap = await get('/sitemap.xml');
  for (const name of ['impressum', 'datenschutz']) {
    const page = await get('/'+name+'.html');
    assert.equal(page.status,200);
    assert.match(page.headers['content-type'],/^text\/html/);
    assert.doesNotMatch(page.body,/id="schaltbase-session"/);
    assert.match(page.headers['x-robots-tag'],/noindex/);
  }
  for (const p of published) {
    const href = '/produkte/'+p.id+'.html';
    assert.ok(directory.includes('href="'+href+'"'),p.title);
    assert.ok(sitemap.body.includes(href),href);
    const page = await get(href);
    assert.equal(page.status,200,href);
    assert.equal(page.headers['x-robots-tag'],'index, follow');
    assert.ok(page.body.includes('href="'+p.app+'"'),p.app);
    assert.doesNotMatch(page.body,/id="schaltbase-session"/);
    const tool = await get(p.app.split('#')[0]);
    assert.equal(tool.status,302,p.app);
    assert.equal(tool.headers.location,'/login.html',p.app);
  }
  for (const url of ['/platform/workshop-model.mjs','/platform/demos/office.svg','/platform/demos/cabinet.svg','/platform/demos/breaker.svg','/platform/demos/circuit.svg',
    '/ui/storage.svg','/platform/legal.css','/platform/schaltbase-predrag.jpg','/platform/demos/schaltbase-hv-open.jpg','/platform/demos/schaltbase-hv-closed.jpg']) {
    assert.equal((await get(url)).status,200,url);
  }
  const folders = home.split('id="muster"')[1].split('</section>')[0];
  for (const name of sampleDocuments) {
    const url = '/platform/demos/muster-'+name+'.pdf';
    assert.ok(folders.includes('href="'+url+'" target="_blank" rel="noopener" hreflang="de"'),name);
    const pdf = await get(url);
    assert.equal(pdf.status,200,url);
    assert.equal(pdf.headers['content-type'],'application/pdf');
    assert.ok(pdf.body.startsWith('%PDF-'));
  }
});

test('public proof PDFs match the example assembly and are visibly non-binding', async () => {
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  for (const [id,title] of Object.entries({stuecknachweis:'Stücknachweis',bauartnachweis:'Bauartnachweis',konformitaet:'Konformitätserklärung'})) {
    const data = new Uint8Array(readFileSync(resolve(root,'platform/demos/muster-'+id+'.pdf')));
    const task = getDocument({data,useSystemFonts:true});
    try {
      const pdf = await task.promise;
      assert.equal(pdf.numPages,1);
      const page = await pdf.getPage(1);
      const content = (await page.getTextContent()).items.map(i=>i.str).join(' ');
      for (const text of [title,'UV Werkstatt','AU-00028','T-2026-0001','MUSTER','Ohne Prüfgültigkeit']) {
        assert.ok(content.includes(text),id+' '+text);
      }
      assert.ok(content.includes(id==='konformitaet'?'ENTWURF':'ZUR UNTERSCHRIFT'));
    } finally { await task.destroy(); }
  }
});

test('the public sample PDF imports as the eleven advertised devices in the CAD parser',async()=>{
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const {analyseSchema}=await import('../cad/pdf-schema.mjs');
  const task=getDocument({data:new Uint8Array(readFileSync(resolve(root,'platform/demos/muster-schema.pdf'))),useSystemFonts:true});
  try{
    const file=await task.promise,pages=[];
    assert.equal(file.numPages,3);
    for(let number=1;number<=file.numPages;number++){
      const page=await file.getPage(number),view=page.getViewport({scale:1});
      const items=(await page.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>{
        const [x,y]=view.convertToViewportPoint(i.transform[4],i.transform[5]);
        return {str:i.str.trim(),x:Math.round(x/view.width*1000),y:Math.round(y/view.height*1000),w:Math.round(i.width/view.width*1000)};
      });
      pages.push({number,items});
    }
    const pdfSchema=analyseSchema(pages),{rows}=pdfSchema;
    assert.equal(rows.length,11);
    assert.equal(rows.filter(r=>r.kind==='fils').length,3);
    assert.equal(rows.filter(r=>r.kind==='ls').length,8);
    assert.deepEqual(rows.filter(r=>r.current===16&&r.poles===3).map(r=>r.tag),['10F3','12F2','12F3']);
    const {project,addStandardPages}=await import('../cad/model.mjs');
    const {dispoVariants,calculateDispoVariant,cachedDispoBuild}=await import('../cad/dispo-variants.mjs');
    const {fetcher}=await import('./fixtures/smissline-project.mjs');
    const example=addStandardPages({...project('UV Werkstatt'),pdfSchema});
    const page=example.pages.find(p=>p.type==='dispo');
    const {result,error}=await calculateDispoVariant(example,page,dispoVariants(page)[0],cachedDispoBuild(fetcher));
    assert.ok(result,error);
    const placed=new Set(result.elements.map(el=>el.dispoSource?.key));
    for(const {tag} of rows)assert.ok(placed.has(tag),tag);
  }finally{await task.destroy();}
});
