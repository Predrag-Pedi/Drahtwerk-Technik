import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {offer} from '../offerten/core.mjs';
import {attachmentName} from '../offerten/document-data.mjs';
import {emlDraft,mailFields,mailtoDraft,singleAddress,validFields} from '../offerten/mail-data.mjs';
import {customerSnapshot} from '../platform/customers-model.mjs';
import {createApp} from '../server/app.mjs';
import {audit,openDatabase,saveObject} from '../server/db.mjs';
import {digest,token} from '../server/security.mjs';

const profile={name:'SchaltBase Demo',email:'antwort@example.org'};
const contact={name:'Projektleitung',email:'projekt@example.org'};
function fixture(){
 const d={...offer(),id:'q',number:'OF-0100-100000',project:'Umbau · Hauptverteilung',customer:profile.name,
  contact:contact.name,customerEmail:contact.email,internalNotes:'Nur intern'};
 d.plants[0].parts[0].items=[{article:'A1',name:'Schrank',type:'Schrank',unit:'Stk.',qty:1,price:410,minutes:0}];
 return d;
}

test('customer and contact defaults, editable draft with PDF, no additional recipients',async()=>{
 const d=fixture(),fields=mailFields(d,profile);
 assert.equal(fields.to,customerSnapshot(profile,contact).email);
 assert.equal(customerSnapshot(profile,{...contact,email:''}).email,profile.email);
 assert.match(fields.message,/Guten Tag Projektleitung/);
 assert.doesNotMatch(fields.message,/Nur intern/);
 assert.equal(mailFields({...d,customerEmail:''},profile).to,'');
 assert.match(mailFields({...d,documentType:'order'},profile).subject,/^Auftragsbestätigung/);
 assert.ok(singleAddress('info+projekte@example.org'));
 for(const value of ['','a@b.ch, c@b.ch','a@b.ch\r\nBcc:c@b.ch','a@b.ch;','<a@b.ch>'])assert.ok(!singleAddress(value));
 const draft=await emlDraft({...fields,to:'neu@example.org'},attachmentName(d),'JVBERi0=').text();
 assert.match(draft,/^X-Unsent: 1\r\nTo: neu@example.org\r\n/);
 assert.match(draft,/Content-Type: application\/pdf/);
 assert.match(draft,/filename="Offerte OF-0100-100000 - Umbau Hauptverteilung.pdf"/);
 assert.match(draft,/\r\nJVBERi0=\r\n/);
 assert.throws(()=>emlDraft({...fields,subject:'Hallo\nAn: anders'},'test.pdf','AA=='));
});

test('opening a mail application directly keeps recipient, subject and body separate',()=>{
 const fields={to:'team+projekt@example.org',subject:'Bestätigung & Abgänge #12',message:'Grüezi\n\nBudget? &bcc=nur-text@example.org'};
 const url=new URL(mailtoDraft(fields));
 assert.equal(url.protocol,'mailto:');
 assert.equal(decodeURIComponent(url.pathname),fields.to);
 assert.equal(url.searchParams.get('subject'),fields.subject);
 assert.equal(url.searchParams.get('body'),fields.message.replaceAll('\n','\r\n'));
 assert.deepEqual([...url.searchParams.keys()],['subject','body']);
 for(const invalid of [{to:''},{to:'info@example.org?bcc=other@example.org'},{subject:'\r\nBcc: other@example.org'},{message:' '}]){
  assert.ok(!validFields({...fields,...invalid}));
  assert.throws(()=>mailtoDraft({...fields,...invalid}));
  assert.throws(()=>emlDraft({...fields,...invalid},'test.pdf','AA=='));
 }
});

test('the server renders only the PDF for the saved document and the browser prepares the draft',async t=>{
 const db=openDatabase(':memory:'),origin='http://localhost',auth={},now=Date.now();
 const quote=fixture(),order={...quote,id:'o',number:'AU-0100-100000',documentType:'order',companyProfile:profile};
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:id,planId:'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',enabled:true,seats:10,profile});
 for(const [id,company,perms] of [['writer','a',{offers:'write',orders:'none'}],['reader','a',{offers:'read',orders:'none'}],['orders','a',{orders:'write'}],['other','b',{offers:'write'}]]){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
   .run(id,company,id,id,id==='orders'?'admin':'member',JSON.stringify(perms),'unused',new Date().toISOString());
  const sid=token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,company,'csrf',now+3600000,now);
  auth[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':company};
 }
 const save=db.prepare("INSERT OR REPLACE INTO records VALUES ('a',?,?,?,1,'writer',?)");
 save.run('offers','offers',JSON.stringify([quote]),new Date().toISOString());
 save.run('orders','o',JSON.stringify(order),new Date().toISOString());
 const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin});
 await new Promise(done=>app.listen(0,'127.0.0.1',done));
 t.after(async()=>{await new Promise(done=>app.close(done));db.close();});
 function post(action,body,actor='writer',headers={}){
  return new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:app.address().port,path:'/api/company/document-mail/'+action,
    method:'POST',headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...auth[actor],...headers}},res=>{
    let data='';res.on('data',c=>data+=c);
    res.on('end',()=>resolve({status:res.statusCode,...JSON.parse(data)}));
   });
   req.on('error',reject);req.end(JSON.stringify(body));
  });
 }
 const preview={area:'offers',id:'q',mode:'detail',mail:true,source:quote};
 const fields={...mailFields(quote,profile),to:'bearbeitet@example.org'};
 await t.test('write required, read-only download allowed and stale/foreign data refused',async()=>{
  assert.equal((await post('pdf',preview,'writer',{'X-CSRF-Token':'invalid'})).status,403);
  assert.equal((await post('pdf',preview,'other')).status,404);
  assert.equal((await post('pdf',preview,'orders')).status,403);
  assert.equal((await post('pdf',preview,'reader')).status,403);
  assert.equal((await post('pdf',{...preview,source:{...quote,project:'geändert'}})).status,409);
  const download=await post('pdf',{...preview,mail:false},'reader');
  assert.equal(download.status,200);assert.ok(!download.draft);
  assert.deepEqual(Object.keys(download).sort(),['filename','pdf','status']);
 });
 await t.test('draft attaches the preview unchanged, the old send endpoint is unavailable',async()=>{
  const p=await post('pdf',preview);
  assert.equal(p.status,200);
  assert.deepEqual(Object.keys(p).sort(),['filename','pdf','status']);
  const raw=await emlDraft(fields,p.filename,p.pdf).text();
  assert.doesNotMatch(raw,/^(?:From|Cc|Bcc|Reply-To):/im);
  const [headers,body,file]=raw.split(/^--sb-[\da-f-]+(?:--)?\r\n/gm);
  assert.ok(headers.includes('To: '+fields.to+'\r\n'));
  const decode=part=>Buffer.from(part.split('\r\n\r\n')[1],'base64');
  assert.equal(decode(body).toString(),fields.message.replaceAll('\n','\r\n'));
  assert.equal(decode(file).toString('base64'),p.pdf);
  assert.equal(decode(file).subarray(0,5).toString(),'%PDF-');
  assert.equal((await post('send',{...fields,draft:'obsolete'})).status,404);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action IN ('document.mailed','document.mailError')").get().n,0);
 });
 await t.test('only an authorised order user can prepare the current confirmation',async()=>{
  const payload={area:'orders',mode:'plant',id:'o',revision:1,mail:true};
  assert.equal((await post('pdf',payload)).status,403);
  assert.equal((await post('pdf',{...payload,revision:2},'orders')).status,409);
  const p=await post('pdf',payload,'orders');
  assert.equal(p.status,200);
  assert.match(p.filename,/^Auftragsbestätigung AU-/);
  assert.deepEqual(Object.keys(p).sort(),['filename','pdf','status']);
 });
 await t.test('historical delivery events remain limited to the allowed tool',async()=>{
  audit(db,'writer','a','document.mailed','offers:'+quote.number);
  audit(db,'orders','a','document.mailed','orders:'+order.number);
  audit(db,'orders','a','document.mailError','orders:'+order.number);
  const rows=await new Promise((resolve,reject)=>{
   http.get({hostname:'127.0.0.1',port:app.address().port,path:'/api/company/users/history',
    headers:{Host:'localhost',...auth.orders}},res=>{
    let data='';res.on('data',c=>data+=c);
    res.on('end',()=>resolve(JSON.parse(data)));
   }).on('error',reject);
  });
  assert.deepEqual(rows.map(row=>row.action),['document.mailError','document.mailed']);
  assert.ok(rows.every(row=>row.target==='Auftragsbestätigung · '+order.number));
  assert.doesNotMatch(JSON.stringify(rows),/example.org|Guten Tag/);
 });
});
