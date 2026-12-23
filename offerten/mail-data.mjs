import {documentTitle} from './document-data.mjs';

// Exactly one mailbox. Display names, lists and control characters do not
// belong in this form. This check also runs on the server.
export function singleAddress(value){
 if(typeof value!=='string'||value.length>254||/[\r\n]/.test(value))return false;
 const [local,domain,...rest]=value.split('@');
 return !rest.length&&local.length<=64&&/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local)&&
  !!domain&&domain.includes('.')&&domain.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s));
}
export function mailFields(doc,profile){
 const order=doc.documentType==='order',title=documentTitle(doc);
 const subject=[title,doc.project].filter(Boolean).join(' – ').replace(/\s+/g,' ').trim().slice(0,200);
 const greeting=doc.contact?'Guten Tag '+doc.contact:'Guten Tag';
 const intro=order?'Vielen Dank für Ihren Auftrag. Im Anhang erhalten Sie unsere Auftragsbestätigung.':'Vielen Dank für Ihre Anfrage. Im Anhang erhalten Sie unsere Offerte.';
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

// An RFC 822 draft is useful with Outlook and Thunderbird even if a company
// has no SMTP account. mailto: itself cannot carry attachments.
export function emlDraft({to,subject,message},filename,attachment){
 if(!singleAddress(to)||!subject.trim()||/[\r\n]/.test(subject)||!message.trim())throw Error('Bitte Empfänger, Betreff und Nachricht prüfen.');
 const boundary='sb-'+crypto.randomUUID();
 const safe=filename.replace(/[^\w. -]/g,'_');
 return new Blob([[
  'X-Unsent: 1','To: '+to,'Subject: '+encodedSubject(subject),'MIME-Version: 1.0',
  `Content-Type: multipart/mixed; boundary="${boundary}"`,'','--'+boundary,
  'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
  fold(encode(message.replace(/\r?\n/g,'\r\n'))),'--'+boundary,
  'Content-Type: application/pdf','Content-Transfer-Encoding: base64',
  `Content-Disposition: attachment; filename="${safe}";`,
  " filename*=UTF-8''"+encodeURIComponent(filename),'',fold(attachment),'--'+boundary+'--',''
 ].join('\r\n')],{type:'message/rfc822'});
}
export {base64};
