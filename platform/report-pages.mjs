import {receiptText} from './delivery-model.mjs';
// Body of a work report, in the same A4 grid as quotations and confirmations.
const day=value=>value.split('-').reverse().join('.');
const num=(value,currency=false)=>value.toLocaleString('de-CH',{minimumFractionDigits:currency?2:0,maximumFractionDigits:currency?2:4});
export function drawReport(r,g){
 const {L,R,W,ink,slate,blue,tint,layout,limit,signature,stamp,env,text,rect,rule,wrap,ensure,paragraph,draw}=g;
 function section(title){
  ensure(62);rule(g.y);rect(L,g.y,28,1.6,layout.accent);g.y+=7;
  text(title,L,g.y,12,true);g.y+=20;
 }
 function table(title,headers,rows,sizes){
  const widths=sizes.map((n,i)=>n-12),x=sizes.map((_,i)=>L+sizes.slice(0,i).reduce((a,b)=>a+b,0)+6);
  function head(){
   rect(L,g.y,W,19,tint);
   headers.forEach((s,i)=>text(s,i===headers.length-1?R-6:x[i],g.y+4,8.5,true,slate,i===headers.length-1,widths[i]));
   g.y+=19;
  }
  section(title);head();
  g.repeat=head;
  for(const row of rows){
   const cells=row.map((s,i)=>wrap(s,widths[i],9));
   const count=Math.max(...cells.map(a=>a.length));
   ensure(Math.min(90,count*12+8));
   for(let k=0;k<count;){
    ensure(20);
    const take=Math.min(count-k,Math.max(1,Math.floor((limit-g.y-8)/12)));
    cells.forEach((lines,i)=>lines.slice(k,k+take).forEach((s,j)=>{
     const last=i===row.length-1;
     text(s,last?R-6:x[i],g.y+4+j*12,9,last,i===0?slate:ink,last,widths[i]);
    }));
    g.y+=take*12+8;rule(g.y);k+=take;
   }
  }
  g.repeat=null;g.y+=15;
 }
 const delivery=r.documentType==='delivery';
 if(delivery){
  if(!r.recipientAddress&&r.location)paragraph('Lieferadresse: '+r.location,10,false,ink,10);
  if(r.plants.length)table('Gelieferte Anlagen',['Pos.','Anlage','Typennummer'],
   r.plants.map((p,i)=>[String(i+1),p.name||'Anlage',p.typeNumber||'–']),[42,312,165]);
  if(r.items?.length)table('Gelieferte Positionen',['Pos.','Bezeichnung','Menge / Einheit'],
   r.items.map((p,i)=>[String(i+1+r.plants.length),p.description,num(p.quantity)+' '+p.unit]),[42,345,132]);
  if(r.notes)paragraph(r.notes,10,false,ink,8);
  if(r.requiresSignature===false)return;
 }else{
  if(r.location)paragraph('Einsatzort: '+r.location,9,false,slate,10);
  table('Ausgeführte Arbeiten',['Datum','Mitarbeitende','Tätigkeit','Stunden'],
   r.work.map(x=>[day(x.date),x.employee,x.activity,num(x.hours)]),[72,119,264,64]);
  if(r.materials.length)table('Verwendetes Material',['Artikel-Nr.','Bezeichnung','Menge / Einheit'],
   r.materials.map(x=>[x.article,x.description,num(x.quantity)+' '+x.unit]),[112,302,105]);
  else paragraph('Kein Material erfasst.',9,false,slate,9);
  ensure(82);
  rect(L,g.y,W,42,tint);rect(L,g.y,2,42,layout.accent);
  [['Arbeitszeit',num(r.work.reduce((s,x)=>s+x.hours,0))+' h'],['Anfahrt',num(r.km)+' km'],
   ['Fahrzeit',num(r.travelHours)+' h'],['Spesen','CHF '+num(r.expenses,true)]].forEach(([name,value],i)=>{
   text(name,L+12+i*129,g.y+6,8.5,false,slate);
   text(value,L+12+i*129,g.y+18,12,true,blue,false,114);
  });
  g.y+=56;
  paragraph(r.completed?'Arbeiten abgeschlossen':'Weitere Arbeiten offen',10,true,ink,4);
  paragraph(r.notes,9,false,ink,6);
 }
 const s=r.signature;
 const customer=s?[s.name,s.place,new Date(s.signedAt).toLocaleString('de-CH',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Zurich'})].join(' · '):'Ort, Datum und Unterschrift';
 const by=r.issuedBy||env.signedBy||s?.recordedBy||r.employee||'';
 const captions=[by,customer].map(v=>wrap(v,245,8.5));
 ensure(113+Math.max(...captions.map(c=>c.length))*11);g.y+=9;rule(g.y);g.y+=9;
 text('Bestätigung',L,g.y,11,true);g.y+=17;
 text(delivery?receiptText(r):'Ich bestätige die im Rapport aufgeführten Tätigkeiten und das verwendete Material.',L,g.y,9,false,slate);
 g.y+=19;const top=g.y;
 text(signature?'Mitarbeiterunterschrift':'Erfasst von',L,top,9,true,blue);
 text('Kundenunterschrift',L+271,top,9,true,blue);
 for(const [image,x,max] of [[signature,L,stamp?131:229],[stamp,L+138,103]]){
  if(!image)continue;
  const factor=Math.min(max/image.width,43/image.height);
  draw(ctx=>ctx.drawImage(image,x,top+16,image.width*factor,image.height*factor));
 }
 if(s){
  const ratio=s.aspectRatio||700/220,w=Math.min(240,44*ratio),h=w/ratio;
  draw(ctx=>{
   ctx.save();ctx.lineWidth=1.1;ctx.strokeStyle=ink;ctx.lineCap='round';ctx.lineJoin='round';
   for(const path of s.paths){
    ctx.beginPath();
    path.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](L+273+x*w,top+16+y*h));
    ctx.stroke();
   }
   ctx.restore();
  });
 }else text(delivery?'Unterschrift ausstehend':'Entwurf · noch nicht unterschrieben',L+271,top+31,9,false,slate);
 captions.forEach((lines,i)=>{
  rect(L+271*i,top+63,246,.6,g.line);
  lines.forEach((line,j)=>text(line,L+271*i,top+69+11*j,8.5,j===0,ink,false,245));
 });
}
