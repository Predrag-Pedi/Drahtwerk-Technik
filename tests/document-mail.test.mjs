import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {createTransport} from 'nodemailer';
import {offer} from '../offerten/core.mjs';
import {attachmentName} from '../offerten/document-data.mjs';
import {emlDraft,mailFields,singleAddress} from '../offerten/mail-data.mjs';
import {customerSnapshot} from '../platform/customers-model.mjs';
import {createApp} from '../server/app.mjs';
import {openDatabase,saveObject} from '../server/db.mjs';
import {digest,token} from '../server/security.mjs';
import {smtpAccount} from '../server/document-delivery.mjs';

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

test('SMTP settings are company specific and disabled by default',()=>{
 const entry={host:'mail.example.org',from:'mail@example.org',user:'mail',pass:'fake'};
 const settings=entries=>({SCHALTBASE_SMTP_ACCOUNTS:JSON.stringify(entries)});
 assert.equal(smtpAccount('a',{}),null);
 assert.equal(smtpAccount('b',settings({a:entry})),null);
 assert.equal(smtpAccount('a',settings({a:{...entry,port:25}})),null);
 assert.equal(smtpAccount('a',settings({a:null,'*':entry})),null);
 assert.equal(smtpAccount('a',settings({a:{...entry,port:587}})).from,entry.from);
});

test('company document preview and delivery use the same PDF, session and stored revision',async t=>{
 const db=openDatabase(':memory:'),origin='http://localhost',auth={},outbox=[];
 let now=Date.now(),configured=true,rejectMail=false;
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
 const local=createTransport({streamTransport:true,buffer:true});
 const mailAccount=id=>configured&&id==='a'?{from:'versand@example.org',async deliver(mail){
  if(rejectMail)throw Error('private smtp detail');
  outbox.push({mail,raw:(await local.sendMail(mail)).message.toString()});
 }}:null;
 const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin,mailAccount,clock:()=>now});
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
  configured=false;
  const draft=await post('pdf',preview);
  assert.equal(draft.status,200);assert.ok(!draft.draft);assert.ok(draft.pdf);
  configured=true;
 });
 await t.test('an explicit send uses the inspected attachment once and only once',async()=>{
  const p=await post('pdf',preview);
  assert.equal(p.status,200);assert.ok(p.draft);assert.equal(outbox.length,0);
  const send={...fields,draft:p.draft,from:'ignored@example.org',pdf:'ignored'};
  assert.equal((await post('send',send,'other')).status,409);
  assert.equal((await post('send',send,'reader')).status,409);
  assert.equal((await post('send',{...send,subject:'A\r\nBcc: test@example.org'})).status,400);
  assert.equal((await post('send',{...send,to:'a@example.org,b@example.org'})).status,400);
  const responses=await Promise.all([post('send',send),post('send',send)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal(outbox.length,1);
  const {mail,raw}=outbox[0];
  assert.match(raw,/Content-Type: application\/pdf/);
  assert.equal(mail.to,fields.to);assert.equal(mail.from,'versand@example.org');assert.equal(mail.replyTo,profile.email);
  assert.equal(mail.attachments.length,1);assert.equal(mail.attachments[0].content.toString('base64'),p.pdf);
  assert.equal(mail.attachments[0].content.subarray(0,5).toString(),'%PDF-');
 });
 await t.test('changes and expiration invalidate an open send window',async()=>{
  const p=await post('pdf',preview);
  save.run('offers','offers',JSON.stringify([{...quote,discount:2}]),new Date().toISOString());
  assert.equal((await post('send',{...fields,draft:p.draft})).status,409);
  save.run('offers','offers',JSON.stringify([quote]),new Date().toISOString());
  const again=await post('pdf',preview);
  now+=601000;
  assert.equal((await post('send',{...fields,draft:again.draft})).status,409);
  assert.equal(outbox.length,1);
 });
 await t.test('order-only users can send confirmations and mail errors are safe to display',async()=>{
  const payload={area:'orders',mode:'plant',id:'o',revision:1,mail:true};
  assert.equal((await post('pdf',payload)).status,403);
  assert.equal((await post('pdf',{...payload,revision:2},'orders')).status,409);
  const p=await post('pdf',payload,'orders');
  assert.match(p.filename,/^Auftragsbestätigung AU-/);
  assert.equal((await post('send',{...mailFields(order,profile),draft:p.draft},'orders')).status,200);
  rejectMail=true;
  const again=await post('pdf',payload,'orders');
  const bad=await post('send',{...fields,draft:again.draft},'orders');
  assert.equal(bad.status,502);assert.doesNotMatch(bad.error,/private smtp detail/);
  assert.equal(outbox.length,2);
 });
 await t.test('history is limited to the allowed tool and excludes the recipient and text',async()=>{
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
