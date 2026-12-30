import {layoutFor,printFont} from './document-layout.mjs';
import {safeLogo} from './branding.mjs';
import {assemblyDetails,baseStandard,checks,measurements,methods,proofKinds,proofTitles,proofsFor,proofStatus,results} from './proof-model.mjs';

const L=34,R=561,W=R-L,bottom=779;
const ink='#182d43',muted='#465d70',line='#cbd6e1',tint='#f0f4f8',red='#992d24';
const date=value=>value?value.split('-').reverse().join('.'):'';
const join=(...values)=>values.filter(Boolean).join('  ·  ');

// One layout in A4 points for the searchable server PDF, local fallback and print.
export async function renderProofPages(order,plant,selection,env={}){
 const forms=proofsFor(order,plant),state=proofStatus(forms,plant),c=forms.common;
 const brand=order.companyProfile||{},layout=layoutFor(brand),blue=layout.inkAccent,family=await printFont(layout,env);
 const create=env.createCanvas||(()=>document.createElement('canvas'));
 const measure=create().getContext('2d'),pages=[];
 const font=(size,bold)=>`${bold?'bold ':''}${size}px ${family(bold)}`;
 const src=safeLogo(order.companyProfile?.logo);
 const logo=!src?null:await (env.loadImage?env.loadImage(src):new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Firmenlogo konnte nicht geladen werden.'));img.src=src;
 }));
 const selected=selection==='all'?proofKinds:[selection],marks={};
 for(const key of selected){
  const signed=forms[key].signed;
  if(!signed)continue;
  const source=env.images?.[key];
  if(!state[key].complete||!safeLogo(source?.signature)||signed.stamped&&!safeLogo(source.stamp))
   throw Error('Unterschrift oder Firmenstempel konnte nicht geladen werden.');
  marks[key]={signature:await env.loadImage(source.signature),stamp:signed.stamped?await env.loadImage(source.stamp):null};
 }
 let page,y,kind,first;
 function wrap(input,w,size,bold=false){
  const lines=[];
  measure.font=font(size,bold);
  const fits=s=>measure.measureText(s).width<=w-1;
  for(const paragraph of String(input||'–').split(/\r?\n/)){
   let row='';
   for(const word of paragraph.trim().split(/\s+/)){
    const next=row?row+' '+word:word;
    if(fits(next)){row=next;continue;}
    if(row)lines.push(row);
    row='';
    for(const ch of word){
     if(row&&!fits(row+ch)){lines.push(row);row='';}
     row+=ch;
    }
   }
   lines.push(row);
   if(lines.length>2048)throw Error('Zu viel Text für die Druckausgabe.');
  }
  return lines;
 }
 function text(value,x,top,size=9,bold=false,color=ink){
  page.push(ctx=>{ctx.font=font(size,bold);ctx.fillStyle=color;ctx.textBaseline='top';ctx.fillText(value,x,top);});
 }
 function box(x,top,w,h,color){
  page.push(ctx=>{ctx.fillStyle=color;ctx.fillRect(x,top,w,h);});
 }
 function start(){
  if(pages.length>=80)throw Error('Zu viele Druckseiten.');
  page=[];pages.push(page);
  const right=layout.logoSide==='right',idX=right?L:R-170;
  let x=right?L+188:L,space=W-188;
  const maxH=kind==='declaration'?layout.logoSize:Math.min(52,layout.logoSize);
  if(logo){
   const w=logo.naturalWidth||logo.width,h=logo.naturalHeight||logo.height,k=Math.min(136/w,maxH/h);
   page.push(ctx=>ctx.drawImage(logo,right?R-w*k:L,23,w*k,h*k));
   if(!right)x+=w*k+12;
   space-=w*k+12;
  }
  const maker=wrap(c.maker,space,12,true),address=wrap(c.address,space,8.5);
  const type=(plant.typeNumber?'Typennr.  ':'Kennnr.  ')+(plant.typeNumber||c.identifier||'–');
  const ids=wrap('Auftrag  '+order.number,170,8.6);
  const types=wrap(type,170,10,true);
  maker.forEach((v,i)=>text(v,x,25+i*15,12,true));
  address.forEach((v,i)=>text(v,x,28+maker.length*15+i*11,8.5,false,muted));
  ids.forEach((v,i)=>text(v,idX,23+i*11,8.6,false,muted));
  types.forEach((v,i)=>text(v,idX,25+ids.length*11+i*12,10,true,blue));
  text(join('Rev. '+(forms.versions?.[kind]||1),date(forms[kind].date)),idX,27+ids.length*11+types.length*12,8.5,false,muted);
  y=Math.max(logo?31+maxH:70,34+maker.length*15+address.length*11,45+ids.length*11+types.length*12);
  if(y>310)throw Error('Die Herstellerangaben sind zu lang.');
  box(L,y,W,.7,line);box(right?R-76:L,y-.6,76,1.6,layout.accent);
  const certificate=kind==='declaration';
  if(certificate)y+=12;
  text(proofTitles[kind],L,y+9,certificate?22:18,true);
  const {complete,failed}=state[kind],status=complete?blue:red;
  box(R-124,y+12,2,14,status);
  text(complete?(marks[kind]?'UNTERSCHRIEBEN':'ZUR UNTERSCHRIFT'):failed?'NICHT ERFÜLLT':'ENTWURF',R-114,y+13,8.7,true,status);
  y+=certificate?51:36;
  if(pages.length>first+1){
   const name=wrap(plant.name,W,9,true);
   if(name.length>12)throw Error('Anlagenname zu lang.');
   name.forEach((v,i)=>text(v,L,y+i*12,9,true,muted));
   y+=name.length*12+9;
  }
 }
 function ensure(h){if(y+h>bottom)start();}
 function paragraph(value,size=9,bold=false,color=ink,after=6){
  const leading=size*1.42;
  for(const row of wrap(value,W,size,bold)){
   ensure(leading);
   text(row,L,y,size,bold,color);y+=leading;
  }
  y+=after;
 }
 function heading(title,h=30){
  ensure(29+h);y+=9;text(title,L,y,11,true,blue);y+=20;
 }
 // Rows stay whole whenever possible. Very long notes can span more than one page.
 function table(title,heads,widths,rows,size=8.5,accentLast=false){
  function head(){
   if(title){text(title,L,y+5,11,true,blue);y+=23;}
   if(!heads)return;
   box(L,y,W,19,tint);box(L,y+18.4,W,.6,line);
   let x=L;
   heads.forEach((label,i)=>{text(label,x+5,y+4.5,8,true,ink);x+=widths[i];});
   y+=19;
  }
  const leading=size*1.28,padding=kind==='declaration'?9:kind==='design'?4.6:5.6;
  rows.forEach((row,n)=>{
   const cells=row.map((v,i)=>wrap(v,widths[i]-10,size,i===0||row[0]==='Anlage'||accentLast&&i===row.length-1));
   const count=Math.max(...cells.map(c=>c.length));
   const height=count*leading+padding;
   if(!n){ensure((title?23:0)+(heads?19:0)+Math.min(height,310));head();}
   else if(y+Math.min(height,310)>bottom){start();head();}
   for(let offset=0;offset<count;){
    const lines=Math.min(count-offset,Math.floor((bottom-y-padding)/leading));
    if(lines<1){start();head();continue;}
    const h=lines*leading+padding;
    if(!heads&&row[0]==='Anlage')box(L,y,W,h,tint);
    box(L,y+h-.55,W,.55,line);
    let x=L;
    cells.forEach((values,i)=>{
     const last=accentLast&&i===cells.length-1;
     const color=last&&row[i]===results.fail?red:last&&row[i]===results.pass?blue:i===0?muted:ink;
     if(last&&row[i]===results.fail)box(x,y,2,h,red);
     values.slice(offset,offset+lines).forEach((v,j)=>text(v,x+5,y+padding/2+leading*j,size,i===0||last||row[0]==='Anlage',color));
     x+=widths[i];
    });
    y+=h;offset+=lines;
   }
  });
  y+=7;
 }
 const facts=rows=>table('',null,[114,W-114],rows,9);
 function info(){
  const ratings=join('InA  '+(c.ratedCurrent||'–')+' A','Un  '+(c.voltage||'–')+' V','fn  '+(c.frequency||'–')+' Hz',c.ip&&!/^IP/i.test(c.ip)?'IP '+c.ip:c.ip);
  facts([
   ['Projekt / Kunde',join(order.project,order.customer)],
   ['Anlage',join(plant.name,plant.type,assemblyDetails(plant))],
   ...(c.description!==[plant.name,plant.type].filter(Boolean).join(' · ')?[['Beschreibung',c.description]]:[]),
   ['Herstellungsdatum',date(c.manufactured)],
   ['Bemessungsdaten',ratings],
   ['Normen',join(baseStandard,c.productStandard||'Produktnorm offen')],
   ...(c.additional?[['Zusätzlich',c.additional]]:[])
  ]);
 }
 function sign(form){
  const mark=marks[kind],height=mark?87:57;
  const detailHeight=kind==='declaration'?102:43;
  if(form.notes){
   const noteHeight=wrap(form.notes,W,9).length*9*1.42+6;
   heading('Bemerkungen und Beilagen',noteHeight<180?noteHeight+detailHeight+height:30);
   paragraph(form.notes);
  }
  if(kind==='declaration'){
   heading('Für den Hersteller',72+height);
   facts([['Name / Funktion',join(form.person,form.role)],['Geschäftsadresse',form.signAddress||c.address],['Ort / Datum',join(form.place,date(form.date))]]);
  }else{
   ensure(detailHeight+height);facts([['Prüfperson',form.person],['Ort / Datum',join(form.place,date(form.date))]]);
  }
  ensure(height);
  if(mark){
   for(const [img,x] of [[mark.signature,L],[mark.stamp,L+275]]){
    if(!img)continue;
    const scale=Math.min(189/img.width,48/img.height),w=img.width*scale,h=img.height*scale;
    const top=y+3+(48-h)/2;
    page.push(ctx=>ctx.drawImage(img,x,top,w,h));
   }
   y+=21;
   const when=new Date(form.signed.at).toLocaleString('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});
   text('Bestätigt am '+when+' (Schweiz)',L,y+52,8,false,muted);
  }
  box(L,y+33,247,.8,muted);box(L+275,y+33,W-275,.8,muted);
  text(kind==='declaration'?'Unterschrift der berechtigten Person':'Unterschrift der Prüfperson',L,y+39,8.5,false,muted);
  text('Firmenstempel',L+275,y+39,8.5,false,muted);y+=55;
 }
 function declaration(form){
  heading('Gegenstand der Erklärung');
  paragraph('Niederspannungs-Schaltgerätekombination gemäss den vorstehenden Angaben.',10);
  heading('Anwendbare Vorschriften');
  paragraph(form.legislation||'Noch festzulegen',10);
  heading('Erklärung des Herstellers',65);
  if(state.declaration.complete){
   paragraph('Wir erklären in alleiniger Verantwortung als Hersteller, dass das oben bezeichnete Erzeugnis den aufgeführten anwendbaren Vorschriften entspricht. Die für die Beurteilung verwendeten Normen und Spezifikationen sind oben genannt.',10.5);
  }else{
   paragraph('Entwurf ohne Konformitätsbestätigung. Vor der Unterzeichnung alle Angaben und Nachweise prüfen und die Erklärung freigeben.',10,true,red);
  }
  sign(form);
 }
 for(kind of selected){
  first=pages.length;
  const form=forms[kind];
  start();info();
  if(kind==='declaration')declaration(form);
  else{
   const routine=kind==='routine';
   table(routine?'11   Prüfung der gefertigten Anlage':'10   Nachweis der Konstruktion',
    ['Abs.','Merkmal',routine?'Prüfumfang':'Methode',routine?'Vermerk / Beleg':'Bezug / Begründung','Ergebnis'],
    routine?[38,131,142,130,86]:[42,170,89,140,86],
    checks[kind].map(([section,label,hint],i)=>{
     const {result,method,reference}=form.rows[i];
     return [section,label,routine?hint:methods[method],reference,results[result]];
    }),8.1,true);
   if(routine){
    const ms=form.measurements;
    if(ms.length||!form.protocol)table('11.9   Isolation und Messwerte',['Stromkreis','Verfahren','Prüfspannung','Ergebnis / Einheit','Prüfgerät'],[108,111,82,129,97],
     ms.length?ms.map(m=>[m.circuit,measurements[m.method],m.testVoltage?m.testVoltage+' V':'',m.reading,m.instrument]):[['','','','','']]);
    if(form.protocol)facts([['Messprotokoll',form.protocol]]);
   }
   paragraph('Zugehörige Prüfberichte, Berechnungen und Messergebnisse separat beilegen.',8.4,false,muted);
   sign(form);
  }
  for(let i=first;i<pages.length;i++){
   page=pages[i];box(L,795,W,.7,line);
   box(L,794,38,1.5,layout.accent);
   text('SchaltBase Vorlage',L,802,8,true,blue);
   text(proofTitles[kind]+'   /   '+baseStandard,L+105,802,8,false,muted);
   const foot=join(brand.email,brand.phone,brand.website,brand.vat&&'MWST-Nr. '+brand.vat);
   for(const [j,v] of [foot,layout.footer].entries()){
    if(!v)continue;
    measure.font=font(7.3,false);
    text(v,L,814+j*9,Math.min(7.3,7.3*W/measure.measureText(v).width),false,muted);
   }
   text(`Seite ${i-first+1} / ${pages.length-first}`,R-56,802,8,true,muted);
  }
 }
 if(env.render)return env.render(pages);
 return pages.map(commands=>{
  const canvas=create();canvas.width=1488;canvas.height=2105;
  const ctx=canvas.getContext('2d');ctx.scale(2.5,2.5);ctx.fillStyle='#fff';ctx.fillRect(0,0,596,842);
  commands.forEach(draw=>draw(ctx));return canvas;
 });
}
