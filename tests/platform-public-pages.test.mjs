import {request} from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {products} from '../platform/products.mjs';
import {formatDocumentNumber, validateNumberSetting} from '../platform/number-format.mjs';
import {createApp} from '../server/app.mjs';
import {openDatabase} from '../server/db.mjs';

const root = resolve(import.meta.dirname,'..');
const home = readFileSync(resolve(root,'home.html'),'utf8');
const published = products.filter(product => product.promote !== false);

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
    '/platform/legal.css','/platform/schaltbase-predrag.jpg','/platform/demos/schaltbase-hv-open.jpg','/platform/demos/schaltbase-hv-closed.jpg']) {
    assert.equal((await get(url)).status,200,url);
  }
});
