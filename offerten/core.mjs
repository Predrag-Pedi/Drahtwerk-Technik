import {customerMaterials} from '../platform/material-model.mjs';
import {restoreSbr,offerItemName} from './sbr.mjs?v=20261111-8';
// All monetary inputs are CHF excluding VAT. Round sale unit price, then line totals.
export const uid=()=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const money=n=>new Intl.NumberFormat('de-CH',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
export const round=n=>Math.round((n+Number.EPSILON)*100)/100;
export function number(value){
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 let s=String(value??'').trim().replace(/[’'\s]/g,'');
 if(!s)return null;
 if(s.includes(',')&&s.includes('.')){if(s.lastIndexOf(',')>s.lastIndexOf('.'))s=s.replace(/\./g,'').replace(',','.');else s=s.replace(/,/g,'');}
 else s=s.replace(',','.');
 return /^\d+(?:\.\d+)?$/.test(s)?Number(s):null;
}
export const part=(name='Feld 1')=>({id:uid(),name,notes:'',items:[]});
export const plant=(name='Hauptverteilung')=>({id:uid(),name,type:'',width:'',height:'',depth:'',ip:'',colour:'',notes:'',parts:[part()]});
export const OFFER_STATUSES={open:'Offen',approved:'Genehmigt',cancelled:'Storniert'};
export const offerStatus=value=>Object.hasOwn(OFFER_STATUSES,value)?value:'open';
export const offer=()=>({id:uid(),status:'open',number:'',customer:'',address:'',project:'',date:new Date().toLocaleDateString('sv-SE'),intro:'Wir offerieren Ihnen die nachfolgend beschriebenen Schaltanlagen.',closing:'',markup:0,rate:0,discount:0,hideDiscount:false,vatRate:8.1,outputMode:'plant',plants:[plant()]});
export function line(item,doc){
 if(!item.name?.trim())throw Error('Eine Position hat keine Bezeichnung.');
 for(const [v,label] of [[item.qty,'Menge'],[item.price,'Grundpreis'],[item.minutes,'Montagezeit'],[doc.markup,'Materialzuschlag'],[doc.rate,'Stundensatz'],[doc.discount,'Rabatt']])if(!Number.isFinite(v)||v<0)throw Error(`${item.name}: ${label} fehlt oder ist ungültig.`);
 if(doc.discount>100)throw Error('Rabatt darf höchstens 100 % betragen.');
 const rate=item.rate??doc.rate;if(!Number.isFinite(rate)||rate<0)throw Error('Artikel-Stundensatz ist ungültig.');
 if(item.minutes>0&&rate===0)throw Error('Für Montagezeiten bitte einen Stundensatz eingeben.');
 const unit=round(item.price*(1+doc.markup/100)+item.minutes*rate/60);
 const total=round(unit*item.qty);if(!Number.isFinite(total)||total>1e12)throw Error('Positionsbetrag zu gross. Bitte Eingaben prüfen.');return {unit,total};
}
export function totals(doc){
 const plants=doc.plants.map(p=>({id:p.id,parts:p.parts.map(s=>({id:s.id,total:round(s.items.reduce((a,i)=>a+line(i,doc).total,0))}))}));
 for(const p of plants)p.total=round(p.parts.reduce((a,s)=>a+s.total,0));
 const subtotal=round(plants.reduce((a,p)=>a+p.total,0)),discount=round(subtotal*doc.discount/100);
 const total=round(subtotal-discount),vatRate=doc.vatRate??8.1;
 if(!Number.isFinite(vatRate)||vatRate<0||vatRate>100)throw Error('MWST-Satz muss zwischen 0 und 100 % liegen.');
 const vat=round(total*vatRate/100),cents=Math.round(total*100)+Math.round(vat*100);
 const adjustment=doc.roundToFive===true?Math.round(cents/5)*5-cents:0;
 return {plants,subtotal,discount,total,vatRate,vat,rounding:adjustment/100,gross:(cents+adjustment)/100};
}
// Customer-facing amounts: distribute the discounted total in cents, keeping every subtotal consistent.
export function offerPricing(doc){
 const base=totals(doc),prices=new Map();
 for(const p of doc.plants)for(const s of p.parts)for(const i of s.items)prices.set(i,line(i,doc));
 if(!doc.hideDiscount||!doc.discount)return {totals:base,line:i=>prices.get(i)};
 const entries=[...prices].map(([item,value])=>{const exact=base.subtotal?Math.round(base.total*100)*value.total/base.subtotal:0;return {item,value,cents:Math.floor(exact),fraction:exact-Math.floor(exact)};});
 let remainder=Math.round(base.total*100)-entries.reduce((n,e)=>n+e.cents,0);
 const ordered=[...entries].sort((a,b)=>b.fraction-a.fraction);
 for(let n=0;n<remainder;n++)ordered[n%ordered.length].cents++;
 for(const e of entries)prices.set(e.item,{unit:round(e.value.unit*(1-doc.discount/100)),total:e.cents/100});
 const plants=doc.plants.map(p=>{const parts=p.parts.map(s=>({id:s.id,total:round(s.items.reduce((n,i)=>n+prices.get(i).total,0))}));return {id:p.id,parts,total:round(parts.reduce((n,s)=>n+s.total,0))};});
 return {totals:{...base,plants,subtotal:base.total},line:i=>prices.get(i)};
}
export function description(p){if(typeof p.offerDescription==='string')return p.offerDescription;return [p.type,[p.width,p.height,p.depth].some(Boolean)?`B × H × T: ${p.width||'–'} × ${p.height||'–'} × ${p.depth||'–'} mm`:'',p.ip?`Schutzart: ${p.ip}`:'',p.colour?`Farbe: ${p.colour}`:'',p.notes].filter(Boolean).join('\n');}
// Imported catalogs often classify cabinets simply as "Artikel".
export function visibleInTotals(i){
 if(i.sbr||/^(schrank|gehäuse|feldverteiler|sbr(?:\s*[–-]\s*dynamisch)?)$/i.test(String(i.type||'').trim()))return true;
 const name=String(i.name||'');
 if(/\b(profil|profile|schiene|schienen|zubehör|seitenwand|sockel|tür|türen)\b/i.test(name.split(/[,;]/)[0]))return false;
 return /(?:^|[\s-])(?:standardschrank|standschrank|lagerschrank|schaltschrank|wandschrank|verteilerschrank|schrank|feldverteiler|SBR)(?=$|[\s,;–-])/i.test(name);
}
export const priceMode=value=>value===true?'detail':value===false?'summary':['detail','plant','summary','totals'].includes(value)?value:'plant';
export function offerText(doc,mode=true){
 mode=priceMode(mode);const pricing=offerPricing(doc),t=pricing.totals;if(!doc.plants.some(p=>p.parts.some(s=>s.items.length)))throw Error('Bitte zuerst Positionen hinzufügen.');
 const isOrder=doc.documentType==='order';
 const out=[`${isOrder?'AUFTRAGSBESTÄTIGUNG':'OFFERTE'}${doc.number?' '+doc.number:''}`,doc.project,doc.customer,doc.recipientAddress,doc.address,doc.validUntil?`Gültig bis: ${doc.validUntil}`:'',doc.contact?`Ihr Ansprechpartner: ${doc.contact}`:'',doc.customerNumber?`Kundennummer: ${doc.customerNumber}`:'',doc.date?`Datum: ${doc.date}`:'',isOrder?`Offerte: ${doc.sourceOfferNumber||''}`:'',isOrder&&doc.deliveryDate?`Lieferdatum: ${doc.deliveryDate}`:'',isOrder&&doc.reference?`Ihre Referenz: ${doc.reference}`:'','',doc.intro,''];
 doc.plants.forEach((p,pi)=>{out.push(`${pi+1}. ${p.name}`,description(p),'');
 if(mode==='totals'){
 p.parts.forEach((s,si)=>{out.push(`${pi+1}.${si+1} ${s.name}`,s.notes);
 s.items.forEach((i,ii)=>{if(visibleInTotals(i))out.push(`${pi+1}.${si+1}.${ii+1} ${offerItemName(i)}\t${i.qty} ${i.unit||'Stk.'}`);});});
 out.push('Total '+p.name+': CHF '+money(t.plants[pi].total),'');return;}
 out.push(mode==='detail'?'Pos. / Artikelbezeichnung\tMenge\tEinheit\tEinzelpreis CHF\tBetrag CHF':'Pos. / Artikelbezeichnung\tMenge\tEinheit');
 p.parts.forEach((s,si)=>{out.push('',`${pi+1}.${si+1} ${s.name}`,s.notes);
 s.items.forEach((i,ii)=>{const l=pricing.line(i);out.push(`${pi+1}.${si+1}.${ii+1} ${offerItemName(i)}\t${i.qty}\t${i.unit||'Stk.'}${mode==='detail'?'\t'+money(l.unit)+'\t'+money(l.total):''}`);});
 if(mode!=='plant')out.push(`Total ${s.name}: CHF ${money(t.plants[pi].parts[si].total)}`);});out.push('',`Total ${p.name}: CHF ${money(t.plants[pi].total)}`,'');});
 out.push('ZUSAMMENSTELLUNG');t.plants.forEach((p,i)=>out.push(`${i+1}. ${doc.plants[i].name}\tCHF ${money(p.total)}`));
 out.push(`Zwischentotal: CHF ${money(t.subtotal)}`);if(doc.discount&&!doc.hideDiscount)out.push(`Rabatt ${doc.discount} %: −CHF ${money(t.discount)}`);out.push(`${isOrder?'Auftragstotal':'Angebotstotal'} exkl. MWST: CHF ${money(t.total)}`,`Zzgl. MWST ${money(t.vatRate)} %: CHF ${money(t.vat)}`,...(t.rounding?['5-Rappen-Rundung: CHF '+money(t.rounding)]:[]),`${isOrder?'Auftragstotal':'Angebotstotal'} inkl. MWST: CHF ${money(t.gross)}`,'',doc.closing);
 if(doc.customerMaterials?.length)out.push('ANGELIEFERTES MATERIAL · Vom Kunden bereitzustellen',...doc.customerMaterials.map(r=>`${r.qty} ${r.unit} · ${r.article} ${r.name}${r.notes?' · '+r.notes:''}`));
 return out.filter(x=>x!==undefined).join('\n').replace(/\n{3,}/g,'\n\n');
}

export function parseCSV(text,delimiter){
 text=text.replace(/^\uFEFF/,'');
 if(!delimiter){const head=text.split(/\r?\n/)[0];delimiter=[';','\t',','].sort((a,b)=>head.split(b).length-head.split(a).length)[0];}
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted||cell==='')quoted=!quoted;else cell+=c;}else if(c===delimiter&&!quoted){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)throw Error('CSV: Anführungszeichen nicht geschlossen.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length<2)throw Error('CSV benötigt eine Kopfzeile und mindestens einen Artikel.');
 return rows;
}
export function catalogRows(rows,map){
 if(['article','name','price'].some(k=>map[k]===undefined||map[k]===''))throw Error('Artikelnummer, Bezeichnung und Preis zuweisen.');
 const seen=new Set();
 return rows.slice(1).map((r,idx)=>{const get=k=>map[k]!==''&&map[k]!==undefined?String(r[Number(map[k])]??'').trim():'';
 const article=get('article'),name=get('name'),price=number(get('price')),base=get('per')?number(get('per')):1,minutes=get('minutes')?number(get('minutes')):0;
 if(!article||!name||price===null||base===null||base<=0||minutes===null)throw Error(`CSV-Zeile ${idx+2}: Artikel, Bezeichnung, Preis, Preiseinheit oder Minuten ungültig.`);
 if(seen.has(article))throw Error(`CSV-Zeile ${idx+2}: doppelte Artikelnummer ${article}. Bitte eindeutige Artikelnummern verwenden.`);seen.add(article);
 const rate=get('rate')?number(get('rate')):null;if(get('rate')&&rate===null)throw Error(`CSV-Zeile ${idx+2}: Stundensatz ungültig.`);
 return {article,name,price:price/base,minutes,rate,type:get('type')||'Artikel',source:'import',unit:get('unit')||'Stk.',category:get('category')||'Allgemein',brand:get('brand')};});
}
// Reconstruct imported backups from explicitly allowed fields, never assign arbitrary keys.
export function validateOffer(raw){
 const fail=()=>{throw Error('Ungültige Offertendatei.');};const str=v=>typeof v==='string'&&v.length<50000?v:fail();
 const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:fail();
 if(!raw||!Array.isArray(raw.plants)||!raw.plants.length)fail();
 if(raw.hideDiscount!==undefined&&typeof raw.hideDiscount!=='boolean')fail();
 if(raw.roundToFive!==undefined&&typeof raw.roundToFive!=='boolean')fail();
 const d={id:uid(),...(typeof raw.customerId==='string'&&/^[\w-]{1,120}$/.test(raw.customerId)?{customerId:raw.customerId}:{}),...(raw.roundToFive?{roundToFive:true}:{}),customerMaterials:customerMaterials(raw.customerMaterials),hideDiscount:raw.hideDiscount===true,status:offerStatus(raw.status),outputMode:priceMode(raw.outputMode)};for(const k of ['number','customer','address','project','date','intro','closing'])d[k]=str(raw[k]);for(const k of ['markup','rate','discount'])d[k]=num(raw[k]);if(d.discount>100)fail();d.vatRate=raw.vatRate===undefined?8.1:num(raw.vatRate);if(d.vatRate>100)fail();for(const k of ['recipientAddress','validUntil','contact','customerNumber','customerEmail','customerPhone'])d[k]=raw[k]===undefined?'':str(raw[k]);
 d.plants=raw.plants.map(p=>{const q={id:uid(),...(p.offerDescription!==undefined?{offerDescription:str(p.offerDescription)}:{})};for(const k of ['name','type','width','height','depth','ip','colour','notes'])q[k]=str(p[k]);if(!Array.isArray(p.parts)||!p.parts.length)fail();q.parts=p.parts.map(s=>{if(!Array.isArray(s.items))fail();return {id:uid(),name:str(s.name),notes:str(s.notes),items:s.items.map(i=>({id:uid(),...(i.offerDescription!==undefined?{offerDescription:str(i.offerDescription)}:{}),...(i.sbr?{sbr:restoreSbr(i.sbr)}:{}),...(i.cuts?{cuts:validateCuts(i.cuts)}:{}),article:str(i.article),name:str(i.name),unit:str(i.unit),qty:num(i.qty),price:i.price===null?null:num(i.price),minutes:num(i.minutes),rate:i.rate==null?null:num(i.rate),type:i.type===undefined?'Artikel':str(i.type)}))};});return q;});return d;
}

function validateCuts(cuts){if(!Array.isArray(cuts)||cuts.length>200)throw Error('Zuschnittliste ungültig.');return cuts.map(c=>{if(!Number.isFinite(c.lengthMm)||c.lengthMm<=0||c.lengthMm>100000||!Number.isInteger(c.count)||c.count<=0||c.count>10000)throw Error('Zuschnittlänge und Stückzahl prüfen.');return {lengthMm:c.lengthMm,count:c.count};});}
