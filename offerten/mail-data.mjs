import {documentTitle} from './document-data.mjs';

// Accept a single mailbox only. Never interpret a name or a list as headers.
export function singleAddress(value){
 if(typeof value!=='string'||value.length>254||/[\r\n]/.test(value))return false;
 const [local,domain,...rest]=value.split('@');
 return !rest.length&&local.length<=64&&/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local)&&
  !!domain&&domain.includes('.')&&domain.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s));
}
export function mailFields(doc,profile){
 const order=doc.documentType==='order',title=documentTitle(doc);
 const subject=[title,doc.project].filter(Boolean).join(' – ').replace(/\s+/g,' ').trim().slice(0,200).toWellFormed();
 const greeting=doc.contact?'Guten Tag '+doc.contact:'Guten Tag';
 const intro=doc.documentType==='report'?'Im Anhang erhalten Sie unseren Regierapport zu den ausgeführten Arbeiten.':order?'Vielen Dank für Ihren Auftrag. Im Anhang erhalten Sie unsere Auftragsbestätigung.':'Vielen Dank für Ihre Anfrage. Im Anhang erhalten Sie unsere Offerte.';
 const message=[greeting,intro,'Bei Fragen stehen wir Ihnen gerne zur Verfügung.','Freundliche Grüsse'+(profile.name?'\n'+profile.name:'')].join('\n\n');
 return {to:(doc.customerEmail||'').trim(),subject,message};
}

const base64=bytes=>{
 let s='';
 for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s);
};
const encode=value=>base64(new TextEncoder().encode(value));
function encodedSubject(subject){
 const words=[];
 let part='';
 for(const ch of subject){
  if(encode(part+ch).length>56){words.push(part);part='';}
  part+=ch;
 }
 return [...words,part].map(s=>'=?UTF-8?B?'+encode(s)+'?=').join('\r\n ');
}
const fold=s=>s.match(/.{1,76}/g).join('\r\n');

export function validFields({to,subject,message}){
 return singleAddress(to)&&!!subject.trim()&&subject.length<=200&&!/[\r\n]/.test(subject)&&
  !!message.trim()&&message.length<=10000;
}
const check=fields=>{
 if(!validFields(fields))throw Error('Bitte Empfänger, Betreff und Nachricht prüfen.');
};
const crlf=value=>value.replace(/\r\n?|\n/g,'\r\n');

// mailto opens a composer but has no portable attachment support. It is only
// offered as an explicit fallback for clients that cannot edit .eml files.
export function mailtoDraft(fields){
 check(fields);
 const [local,domain]=fields.to.split('@');
 const address=encodeURIComponent(local)+'@'+domain;
 return 'mailto:'+address+'?subject='+encodeURIComponent(fields.subject.toWellFormed())+
  '&body='+encodeURIComponent(crlf(fields.message.toWellFormed()));
}

// X-Unsent asks Outlook to open the message for editing. Omitting From lets
// the person composing the email choose their own account in the mail app.
export function emlDraft(fields,filename,attachment){
 check(fields);
 const {to,subject,message}=fields;
 const boundary='sb-'+crypto.randomUUID();
 const safe=filename.replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue')
  .normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\w. -]/g,'_');
 return new Blob([[
  'X-Unsent: 1','To: '+to,'Subject: '+encodedSubject(subject),'MIME-Version: 1.0',
  `Content-Type: multipart/mixed; boundary="${boundary}"`,'','--'+boundary,
  'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
  fold(encode(crlf(message))),'--'+boundary,
  `Content-Type: application/pdf; name="${safe}"`,'Content-Transfer-Encoding: base64',
  `Content-Disposition: attachment; filename="${safe}";`,
  " filename*=UTF-8''"+encodeURIComponent(filename),'',fold(attachment),'--'+boundary+'--',''
 ].join('\r\n')],{type:'message/rfc822'});
}
export {base64};
