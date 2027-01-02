import {layoutFor,printFont} from '../platform/document-layout.mjs';
import {offerItemName} from './sbr.mjs?v=20261111-8';
import {visibleInTotals,description,money} from './core.mjs?v=20261111-16';
import {documentData,documentName,documentTitle,localDate} from './document-data.mjs';
import {companyProfile,addressLines} from '../platform/client.mjs';
import {pockets} from '../platform/delivery-model.mjs';
import {safeLogo} from '../platform/branding.mjs';
import {imagePdf} from './image-pdf.mjs?v=20261111-4';

const ink='#182d43',slate='#485d70',line='#ced7df',tint='#f1f5f8';
const L=38,R=557,W=R-L,limit=772;
const mm=72/25.4;
export const a4=[595.28,841.89];

// Lay out in points first, so the browser canvas and the server's searchable
// PDF have the same content, margins, page breaks and repeated column titles.
export async function renderOfferPages(d,mode='plant',env={}){
 let data;
 try{data=documentData(d,mode);}
 catch(error){
  // Incomplete drafts still get a working copy, never invented prices or totals.
  if(!env.archive||d.documentType==='order'||d.status==='approved')throw error;
  return businessPages(d,{incomplete:true,facts:[['Datum',localDate(d.date)]],title:documentTitle(d),
   recipient:[d.customer,d.contact,d.recipientAddress].filter(Boolean)},env);
 }
 return businessPages(d,data,env);
}
const deliveryRecipient=r=>[r.customer,r.contact,r.recipientAddress?r.location:r.customerAddress].filter(Boolean);
export function renderDeliveryPages(r,env={}){
 const d={...r,documentType:'delivery'};
 return businessPages(d,{
  title:documentTitle(d),recipient:deliveryRecipient(r),
  facts:[['Lieferdatum',localDate(r.date)],['Auftrag',r.orderNumber],['Referenz',r.reference]].filter(([,v])=>v)
 },env);
}
export function renderReportPages(r,env={}){
 const d={...r,documentType:'report'};
 return businessPages(d,{
  title:documentTitle(d),recipient:[r.customer,r.contact,r.customerAddress].filter(Boolean),
  facts:[['Einsatzdatum',localDate(r.date)],['Auftrag',r.orderNumber],['Kundennummer',r.customerNumber],['Verantwortlich',r.employee]].filter(([,v])=>v)
 },env);
}
function textMetrics(create,family){
 const measure=create().getContext('2d');
 const font=(size,bold)=>`${bold?'bold ':''}${size}px ${family(bold)}`;
 function width(value,size,bold){measure.font=font(size,bold);return measure.measureText(String(value)).width;}
 function wrap(value,w,size=10,bold=false){
  const result=[];
  for(const para of String(value??'').replace(/\r\n?/g,'\n').split('\n')){
   let row='';
   for(const word of para.trim().split(/\s+/)){
    const next=row?row+' '+word:word;
    if(width(next,size,bold)<=w){row=next;continue;}
    if(row)result.push(row);
    row=word;
    if(width(word,size,bold)>w){
     row='';
     for(const char of word){
      if(row&&width(row+char,size,bold)>w){result.push(row);row='';}
      row+=char;
     }
    }
   }
   result.push(row);
  }
  return result;
 }
 return {font,width,wrap};
}
// Keep the complete block inside the pouch window, even when a name wraps.
function parcelAddress(recipient,box,wrap){
 const w=box.width*mm;
 for(let size=12;size>=8;size-=.5){
  const rows=recipient.flatMap((s,i)=>wrap(s,w,size,i===0).map(v=>({v,bold:i===0})));
  const step=size*1.23,h=rows.length*step;
  if(h<=box.height*mm)return {rows,step,size,w,x:box.x*mm,top:box.y*mm+(box.height*mm-h)/2};
 }
}
export function parcelAddressFits(note,create,family){
 return !!parcelAddress(deliveryRecipient(note),pockets[note.format].address,textMetrics(create,family).wrap);
}
async function businessPages(d,data,env){
 const report=d.documentType==='report'||d.documentType==='delivery';
 const {title,facts,recipient,detail,pricing}=data;
 const mode=data.mode;
 const brand=env.profile||companyProfile(),src=safeLogo(brand.logo);
 const layout=layoutFor(brand),blue=layout.inkAccent,family=await printFont(layout,env);
 const signature=env.signature?await env.loadImage(env.signature):null;
 const stamp=env.stamp?await env.loadImage(env.stamp):null;
 if(env.leader)facts.push(['Projektleitung',env.leader]);
 const logo=!src?null:await (env.loadImage?env.loadImage(src):new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Firmenlogo konnte nicht geladen werden.'));img.src=src;
 }));
 const create=env.createCanvas||(()=>document.createElement('canvas'));
 const {font,width,wrap}=textMetrics(create,family),pages=[];
 let page,y,columns=false,repeat=null;
 function text(value,x,top,size=10,bold=false,color=ink,right=false,max=W){
  const s=String(value??'');if(!s)return;
  const measured=width(s,size,bold);
  if(measured>max)size*=max/measured;
  const left=right?x-width(s,size,bold):x;
  page.push(ctx=>{ctx.font=font(size,bold);ctx.fillStyle=color;ctx.textBaseline='top';ctx.fillText(s,left,top);});
 }
 function rect(x,top,w,h,color){page.push(ctx=>{ctx.fillStyle=color;ctx.fillRect(x,top,w,h);});}
 const rule=(top,color=line)=>rect(L,top,W,.65,color);
 const heads=detail?['Pos.','Artikelbezeichnung','Menge / Einheit','Einzelpreis','Betrag']:['Pos.','Artikelbezeichnung','Menge / Einheit'];
 const edges=detail?[L+7,87,410,481,R-7]:[L+7,87,R-7];
 const widths=detail?[39,234,78,65,65]:[39,360,94];
 function tableHead(){
  rect(L,y,W,19,tint);rule(y+19);
  heads.forEach((label,i)=>text(label,edges[i],y+5,8,true,slate,i>=2,widths[i]));
  y+=19;
 }
 // Give long cost-centre and project-leader numbers a dedicated block on
 // every page. Keep them legible instead of scaling the entire number down.
 const headerNumber=d.number&&width(title,10,true)>237?
  wrap((d.documentType==='order'?'Auftrag':documentName(d))+' '+d.number,237,9):[];
 if(headerNumber.length>32)throw Error('Dokumentnummer ist zu lang.');
 // A4 in millimetres. Keep all contents of a parcel below the first fold.
 const pocket=d.documentType==='delivery'&&pockets[d.format]?.folds.length?pockets[d.format]:null;
 function marks(){
  for(const fold of pocket.folds){
   for(const x of [5*mm,a4[0]-11*mm])rect(x,fold*mm-.35,6*mm,.7,slate);
  }
  if(pocket.vertical)for(const top of [5*mm,a4[1]-11*mm])rect(pocket.vertical*mm-.35,top,.7,6*mm,slate);
 }
 function parcel(){
  const bottom=pocket.folds[0]*mm;
  const address=parcelAddress(recipient,pocket.address,wrap);
  if(!address)throw Error('Die Lieferadresse ist zu lang für das Sichtfenster.');
  // Turn only the C6 front panel. Once folded, the sheet turns clockwise.
  if(pocket.vertical)page.push(ctx=>{ctx.save();ctx.translate(0,bottom);ctx.rotate(-Math.PI/2);});
  let senderY=30;
  if(logo){
   const lw=logo.naturalWidth||logo.width,lh=logo.naturalHeight||logo.height,fit=Math.min(142/lw,38/lh);
   page.push(ctx=>ctx.drawImage(logo,L,30,lw*fit,lh*fit));
   senderY+=lh*fit+10;
  }
  text('ABSENDER',L,senderY,7.5,true,slate);
  text(brand.name,L,senderY+12,9.5,true,ink,false,220);
  text([brand.street,[brand.postcode,brand.city].filter(Boolean).join(' '),brand.country].filter(Boolean).join(' · '),L,senderY+26,8,false,slate,false,220);
  const {rows,x,top,step,size,w}=address;
  rows.forEach(({v,bold},i)=>text(v,x,top+i*step,size,bold,ink,false,w));
  if(pocket.vertical)page.push(ctx=>ctx.restore());
  y=bottom+20;
  rule(y);rect(L,y-1,76,2,layout.accent);y+=14;
 }
 function start(){
  if(pages.length>=(env.maxPages||160))throw Error('Das Dokument hat zu viele Seiten. Bitte die Positionen aufteilen.');
  page=[];pages.push(page);
  const first=pages.length===1;
  if(pocket){
   marks();
   if(first){parcel();return;}
  }
  const right=layout.logoSide==='right',top=first?25:19;
  const h=first?layout.logoSize:30;
  let brandX=right?R:L;
  if(logo){
   const w=logo.naturalWidth||logo.width,height=logo.naturalHeight||logo.height,fit=Math.min(195/w,h/height);
   const dw=w*fit,dh=height*fit;
   page.push(ctx=>ctx.drawImage(logo,right?R-dw:L,top+(h-dh)/2,dw,dh));
   brandX+=(right?-1:1)*(dw+11);
  }
  if(!logo||Math.abs(brandX-(right?R:L))<100)text(brand.name,brandX,top+h/2-10,first?16:13,true,ink,right,170);
  const x=right?L:R;
  let headerBottom=top+h+12;
  if(headerNumber.length){
   headerNumber.forEach((s,i)=>text(s,right?L:320,Math.min(18,top)+i*11,9,false,ink,false,237));
   headerBottom=Math.max(headerBottom,top+headerNumber.length*11+10);
  }else if(first){
   const lines=[brand.email,[brand.phone,brand.website].filter(Boolean).join('   ·   ')].filter(Boolean);
   lines.forEach((s,i)=>text(s,x,top+h/2-lines.length*6+13*i,9,i===0,slate,!right,236));
  }else{
   text(title,x,20,10,true,ink,!right,238);
   text(d.project||d.customer,x,34,8.5,false,slate,!right,238);
  }
  y=headerBottom;rule(y);rect(right?R-76:L,y-1,76,2,layout.accent);y+=first?16:16;
  if(columns)tableHead();
  if(repeat)repeat();
 }
 function ensure(h){if(y+h>limit)start();}
 function paragraph(value,size=10,bold=false,color=ink,after=6){
  if(!value)return;
  const step=size*1.4;
  for(const s of wrap(value,W,size,bold)){ensure(step);text(s,L,y,size,bold,color);y+=step;}
  y+=after;
 }
 function amount(label,value,grand=false,summary=false){
  const x=summary?238:L;
  const lines=wrap(label,R-x-151,grand?10.5:9,true);
  const count=lines.length;
  for(let i=0;i<count;){
   const h=grand?26:18;
   ensure(Math.min(count-i,2)*13+h-13);
   const take=Math.min(count-i,Math.max(1,Math.floor((limit-y-h)/13)+1));
   const height=h+(take-1)*13;
   if(grand){rect(x,y,R-x,1.2,layout.accent);rect(x,y+height,R-x,.6,line);}
   else if(!summary)rect(x,y+height-.5,R-x,.5,line);
   const top=y+(grand?6:3);
   lines.slice(i,i+take).forEach((s,j)=>text(s,x+8,top+13*j,grand?10.5:9,grand||!summary,grand?blue:ink));
   if(i+take===count){
    text('CHF',R-103,top+1,8,false,slate);
    text(money(value),R-8,top,grand?11:9.5,true,grand?blue:ink,true,92);
   }
   i+=take;y+=height;
  }
 }
 function row(values,strong=false){
  const lines=values.map((s,i)=>wrap(s,widths[i],9,strong));
  const count=Math.max(...lines.map(c=>c.length));
  if(count*12+8<=600)ensure(count*12+8);
  for(let offset=0;offset<count;){
   ensure(20);
   const take=Math.min(count-offset,Math.max(1,Math.floor((limit-y-8)/12)));
   lines.forEach((col,i)=>col.slice(offset,offset+take).forEach((s,j)=>text(s,edges[i],y+4+12*j,9,strong,i===0?slate:ink,i>=2,widths[i])));
   y+=take*12+8;rule(y);offset+=take;
  }
 }
 start();
 // Recipient on the left. Dates and identifiers are kept separate from the object address.
 if(pocket){
  paragraph(title,18,true,ink,4);
  for(const [key,value] of facts)paragraph(key+'  ·  '+value,9,false,slate,2);
 }else{
 if(brand.street){
  text([brand.name,brand.street,[brand.postcode,brand.city].filter(Boolean).join(' ')].filter(Boolean).join('  ·  '),L,y,7.2,false,slate,false,258);
  y+=14;
 }
 const address=recipient.flatMap((s,i)=>wrap(s,260,i===0?11:10,i===0).map(v=>({v,bold:i===0})));
 const meta=facts.flatMap(([k,v])=>wrap(v,138,9,true).map((s,i)=>({label:i?'':k,s})));
 for(let i=0;i<Math.max(address.length,meta.length);i++){
  ensure(14);
  const a=address[i],m=meta[i];
  if(a)text(a.v,L,y,a.bold?11:10,a.bold);
  if(m){text(m.label,325,y,9,false,slate);text(m.s,R,y,9,true,ink,true,138);}
  y+=14;
 }
 y+=18;ensure(78);paragraph(headerNumber.length?documentName(d):title,20,true,ink,2);
 }
 if(env.archive&&(d.draft||d.documentType!=='order'&&d.status!=='approved'))
  paragraph(d.status==='cancelled'?'STORNIERT':'ENTWURF',10,true,slate,5);
 paragraph(d.project,12,true,blue,3);
 if(d.address)paragraph('Objektadresse: '+d.address,9,false,slate,3);
 y+=10;paragraph(d.intro,10,false,ink,10);
 if(report){
  const {drawReport}=await import('../platform/report-pages.mjs');
  drawReport(d,{L,R,W,ink,slate,line,blue,tint,layout,limit,signature,stamp,env,
   text,rect,rule,wrap,ensure,paragraph,draw:fn=>page.push(fn),
   get y(){return y;},set y(v){y=v;},set repeat(fn){repeat=fn;}});
 }else if(data.incomplete){
  const empty=!d.plants.some(p=>p.parts.some(s=>s.items.length));
  paragraph(empty?'Noch keine Positionen erfasst.':'Kalkulation unvollständig. Preise und Summen sind noch offen.',10,true,slate);
  if(!empty)for(const p of d.plants){
   paragraph(p.name,11,true,ink);
   for(const s of p.parts)for(const item of s.items)paragraph([item.qty,item.unit,item.name||'Position ohne Bezeichnung'].join(' '),9,false,ink);
  }
 }
 else{
 d.plants.forEach((plant,pi)=>{
  const totals=pricing.totals.plants[pi];
  const lineCount=plant.parts.reduce((sum,p)=>sum+p.items.length,0);
  // Keep compact assemblies intact if there is room on a fresh sheet.
  ensure(Math.min(390,94+lineCount*20+plant.parts.length*38));y+=5;
  rule(y);rect(L,y,28,1.6,layout.accent);y+=8;
  paragraph(`${pi+1}. ${plant.name}`,13,true,ink,4);
  paragraph(description(plant),9,false,slate);
  if(mode!=='totals'){ensure(64);columns=true;tableHead();}
  plant.parts.forEach((part,si)=>{
   ensure(45);
   y+=5;paragraph(`${pi+1}.${si+1}  ${part.name}`,10,true,blue,3);
   paragraph(part.notes,9,false,slate,3);
   part.items.forEach((item,ii)=>{
    if(mode==='totals'&&!visibleInTotals(item))return;
    const priced=pricing.line(item);
    row([`${pi+1}.${si+1}.${ii+1}`,offerItemName(item),`${item.qty} ${item.unit||'Stk.'}`,...(detail?[money(priced.unit),money(priced.total)]:[])]);
   });
   if((detail||mode==='summary')&&plant.parts.length>1)amount('Total '+part.name,totals.parts[si].total);
  });
  columns=false;ensure(26);y+=4;rect(L,y,2.4,17,layout.accent);
  amount('Total '+plant.name,totals.total);y+=11;
 });
 const plants=pricing.totals.plants;
 const summaryH=18*data.totals.length+8;
 const closingLines=d.closing?wrap(d.closing,W):[];
 const closingH=Math.min(10,closingLines.length)*14+(signature?90:0);
 // Keep the recap, the total and a short closing together, allowing for
 // wrapped plant names as well as the title and spacing of the recap.
 const recapH=plants.length>1?29+plants.reduce((height,_,i)=>
  height+18+13*(wrap(`${i+1}. ${d.plants[i].name}`,W-151,9,true).length-1),0):0;
 const supplied=(d.customerMaterials||[]).map(r=>[r.qty+' '+r.unit,r.article,r.name,r.notes].filter(Boolean).join(' · '));
 const materialsH=supplied.length?42+supplied.reduce((h,v)=>h+wrap(v,W,9).length*12.6+6,0):0;
 const endH=summaryH+12+(materialsH+closingH<=420?Math.max(materialsH,supplied.length?64:0)+closingH:64);
 ensure(Math.min(650,15+recapH+endH));
 y+=6;rule(y);y+=9;
 if(plants.length>1){
  paragraph('Zusammenstellung',12,true);
  plants.forEach((p,i)=>amount(`${i+1}. ${d.plants[i].name}`,p.total));
  y+=6;
 }
 ensure(endH);
 text('Alle Preise in CHF',L,y+3,9,true,slate);
 text('Positionspreise exkl. MWST',L,y+17,8.5,false,slate);
 data.totals.forEach(([k,v],i)=>amount(k,v,i===data.totals.length-1,true));
 y+=12;
 if(supplied.length){
  ensure(64);paragraph('Angeliefertes Material',12,true);
  paragraph('Vom Kunden bereitzustellen. Nicht im Angebotspreis enthalten.',9,false,slate);
  supplied.forEach((v,i)=>{
   if(i===supplied.length-1)ensure(Math.min(300,wrap(v,W,9).length*12.6+6+closingH));
   paragraph(v,9);
  });
 }
 if(closingLines.length){
  ensure(closingH);
  closingLines.forEach((s,i)=>{
   if(closingLines.length-i===3)ensure(42+(signature?90:0));
   ensure(14);text(s,L,y);y+=14;
  });
 }
 if(signature){
  ensure(89);y+=11;
  text('Freundliche Grüsse',L,y,10);
  for(const [img,x] of [[signature,L],[stamp,L+186]]){
   if(!img)continue;
   const k=Math.min(165/img.width,43/img.height),top=y+17;
   page.push(ctx=>ctx.drawImage(img,x,top,img.width*k,img.height*k));
  }
  text(env.signedBy,L,y+64,10,true,ink,false,246);
  if(env.leader)text('Projektleitung',L,y+77,8,false,slate);
 }
 }
 const footer=[addressLines(brand).join('  ·  '),[brand.email,brand.phone,brand.website].filter(Boolean).join('  ·  '),brand.vat?'MWST-Nr. '+brand.vat:'',layout.footer].filter(Boolean);
 pages.forEach((commands,i)=>{
  page=commands;rule(786);rect(L,785,38,1.5,layout.accent);
  footer.forEach((s,j)=>text(s,L,793+j*9.5,7.6,j===0,slate,false,424));
  text(`Seite ${i+1} / ${pages.length}`,R,797,8,true,slate,true,86);
 });
 if(env.render)return env.render(pages);
 return pages.map(commands=>{
  const c=create();c.width=1786;c.height=2526;
  const ctx=c.getContext('2d');ctx.scale(3,3);ctx.fillStyle='white';ctx.fillRect(0,0,596,842);
  commands.forEach(draw=>draw(ctx));return c;
 });
}
export async function exportOfferPdf(doc,mode,env={}){
 const canvases=await renderOfferPages(doc,mode,env),pages=[];
 for(const c of canvases){
  const b=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.95));
  if(!b)throw Error('PDF-Seite konnte nicht erstellt werden.');
  pages.push({width:c.width,height:c.height,bytes:new Uint8Array(await b.arrayBuffer())});c.width=c.height=1;
 }
 return imagePdf(pages);
}
