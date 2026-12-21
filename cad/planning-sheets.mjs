import {fieldSettings,fieldSystems} from './field-plan.mjs';
import {planTables} from './plan-data.mjs';
import {specFields,sheetNames} from './plan-settings.mjs';
import {builtFields,checkCuts,fieldCuts} from './door-layout.mjs';
import {meterTotals} from './dispo-description.mjs?v=20261221';
import {companyProfile} from '../platform/client.mjs';
import {W,H,MM} from './geometry.mjs?v=20261119-7';

const ink='#142d46',blue='#155784',edge='#9dafbc',sub='#456278',soft='#e9f0f5',tint='#f6f9fb';
const escape=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const rect=(x,y,w,h,fill='none',stroke='none',weight=.7)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`;
const line=(x,y,u,v,color=edge,weight=.65)=>`<path d="M${x} ${y}L${u} ${v}" stroke="${color}" stroke-width="${weight}" fill="none"/>`;
function text(x,y,s,size=12,bold=false,color=ink,align='start',max=0){
 const w=String(s??'').length*size*.6;
 const fit=max&&w>max?` textLength="${max}" lengthAdjust="spacingAndGlyphs"`:'';
 return `<text x="${x}" y="${y}" text-anchor="${align}" fill="${color}" font-weight="${bold?700:400}" font-size="${size}"${fit}>${escape(s)}</text>`;
}
const mm=v=>String(+Number(v).toFixed(1));
function wrap(value,width){
 const limit=Math.max(5,Math.floor((width-16)/6.6));
 const lines=[];
 for(let s of String(value??'').split('\n')){
  s=s.trim().replace(/\s+/g,' ');
  while(s.length>limit){
   let i=s.lastIndexOf(' ',limit);if(i<limit/2)i=limit;
   lines.push(s.slice(0,i));s=s.slice(i).trimStart();
  }
  lines.push(s);
 }
 return lines;
}

export function specification(doc,fields=builtFields(doc)){
 const spec=doc.planning?.spec||{},rows=[];
 const add=(area,label,value)=>rows.push([area,label,value||'–']);
 add('Anlage','Verteilung',doc.distribution?.name||doc.name);
 add('Anlage','Standort',doc.address);
 add('Anlage','Zugänglichkeit',spec.access);
 add('Ausführung','Material',spec.material||(fields.length&&fields.every(f=>f.element.cabinetOptions)?'Aluminium':''));
 for(const [key,label] of Object.entries(specFields))if(!['access','material','notes','shortCircuit'].includes(key))add('Ausführung',label,spec[key]||(key==='protection'&&fields.length&&fields.every(f=>f.element.cabinetOptions?.ip54)?'IP54 angefordert':''));
 add('Elektrische Daten','Bemessungsstrom',doc.ratedCurrent);
 add('Elektrische Daten','Kurzschlussdaten',spec.shortCircuit);
 for(const p of doc.pages.filter(p=>p.type==='dispo')){
  const group=fields.filter(f=>f.page===p),c=p.appliedConfig||p.dispoConfig;
  if(!group.length)continue;
  const label=`Dispo · Blatt ${p.number}`;
  if(c){
   const systems={standard:'Konventionell',smissline:'Smissline',silas60:'Silas 60 mm',vertigroup185:'Vertigroup 185 mm'};
   add(label,'Aufbausystem / Platzreserve',`${systems[c.buildSystem]||'Standard'} · ${c.reserve} % Geräte-Platzreserve`);
  }
  const t=meterTotals(p.elements);
  if(t.total)add(label,'Zählerplätze',`${t.total} insgesamt · ${t.reserve} Reserve · davon ${t.empty} unausgebaut`);
  for(const {element:e,f,base,body,number} of group){
   const o=e.cabinetOptions,field=`Blatt ${p.number} · Feld ${number}`;
   add(field,o||e.manualPart?.type==='cabinet'?'Schrank B × H × T':'Rahmen B × H × T',`${mm(e.width)} × ${mm(e.height)} × ${e.depth?mm(e.depth):'–'} mm`+(base?` · Korpus ${mm(body)} mm + Sockel ${base} mm`:''));
   if(c?.fieldPlan?.length){
    const cfg=fieldSettings(c,number),ids=c.fieldPlan.find(r=>r.field===number)?.pages||[];
    const numbers=doc.pages.filter(q=>ids.includes(q.id)).map(q=>q.number);
    add(field,'Aufbau / Platzreserve',`${fieldSystems[cfg.buildSystem]} · ${cfg.reserve} %${numbers.length?' · Schemablatt '+numbers.join(', '):''}`);
   }
   if(!o)continue;
   add(field,'Oberfläche und Rückwand',`RAL ${o.ral} · Rückwand ${o.back} · Seitenwände links / rechts ${o.sideLeft} / ${o.sideRight}`);
   add(field,'Türe',f.door?`${f.wings} · ${f.wings==='2-flüglig'?'beidseitig':'Bandung '+f.hinge} · ${f.angle}° · ${f.lock} · ${f.insert}`:'Ohne Türe');
   add(field,'Kabeleinführung',`Oben ${f.roof} · unten ${f.floor==='Kein'?'offen':f.floor+' '+f.floorMaterial}`);
   add(field,'Montageplatte / Schematasche',f.mount+' / '+(f.door?f.pocket:'–'));
  }
 }
 if(spec.notes)add('Hinweise','Ausführung',spec.notes);
 return {headers:['Bereich','Merkmal','Festlegung'],widths:[196,248,608],rows};
}

// Wrap before paginating. A very long list of BMKs can itself span several pages.
function tableSheets(kind,table){
 const sheets=[];let height=0,rows=[];
 function flush(){if(rows.length)sheets.push({kind,table:{...table,rows}});rows=[];height=0;}
 table.rows.forEach((row,index)=>{
  const lines=row.map((v,i)=>wrap(v,table.widths[i])),n=Math.max(...lines.map(a=>a.length));
  for(let start=0;start<n;){
   if(height+Math.min(40,n-start)*14+13>598)flush();
   const count=Math.min(40,n-start);
   const cells=lines.map(a=>a.slice(start,start+count));
   if(start&&!cells[0].length)cells[0]=[lines[0][0]+' …'];
   rows.push({cells,index,height:count*14+13,target:['legend','terminals','cables'].includes(kind)?String(row.at(-1)).split(/[. /]/)[0]:''});
   height+=count*14+13;start+=count;
  }
 });
 flush();return sheets;
}
export function planSections(doc,tables=planTables(doc)){
 const fields=builtFields(doc),cuts=doc.planning?.cuts||[],invalid=checkCuts(fields,cuts);
 const sections={spec:[],door:[],terminals:[],cables:[],parts:[],legend:[]};
 if(fields.length||Object.values(doc.planning?.spec||{}).some(Boolean)||doc.planning?.enabled?.spec===true)
  sections.spec=tableSheets('spec',specification(doc,fields));
 for(const field of fields.filter(f=>f.leaves.length)){
  const list=fieldCuts(field,cuts);
  for(let start=0;start<Math.max(1,list.length);start+=10){
   sections.door.push({kind:'door',field,cuts:list.slice(start,start+10),start,invalid:invalid.filter(e=>list.includes(e.cut))});
  }
 }
 for(const [kind,table] of Object.entries(tables))sections[kind]=tableSheets(kind,table);
 for(const [kind,sheets] of Object.entries(sections))sheets.forEach((s,i)=>{
  s.title=sheetNames[kind]+(s.field?` · Blatt ${s.field.page.number}, Feld ${s.field.number}`:'')+(sheets.length>1?` (${i+1}/${sheets.length})`:'');
 });
 return sections;
}
export function printBook(doc,sections=planSections(doc)){
 const pages=doc.pages.filter(p=>p.type!=='report');
 let number=Math.max(...pages.map(p=>p.number),0);
 const ids=new Set(pages.map(p=>p.id));
 for(const [kind,sheets] of Object.entries(sections)){
  if(doc.planning?.enabled?.[kind]===false)continue;
  for(const sheet of sheets){
   let id=`appendix-${kind}-${++number}`;while(ids.has(id))id+='_';
   pages.push({number,id,title:sheet.title,type:'report',sheet,elements:[],wires:[]});
  }
 }
 return {...doc,pages};
}
const hints={
 spec:'Planungsangaben gemäss gewähltem Aufbau. Offene Werte vor der Ausführung ergänzen.',
 parts:'Planungsstückliste aus Schema und Aufbau. Artikel, Zubehör und Zuschnitt vor Bestellung prüfen.',
 cables:'Kabelangaben aus Makros und erfassten Leitungen. Fehlende Werte sind offen.',
 legend:'Die letzte Spalte verweist auf Blatt und Strompfad des Geräts im Schema.',
 terminals:'Verknüpfte Klemmen und Makroanschlüsse. Leere Felder haben keine eindeutige Zuordnung.'
};
function tableDrawing(doc,sheet){
 const {headers,widths,rows}=sheet.table;
 let x=74,y=129,s=rect(74,y,1052,32,ink);
 headers.forEach((label,i)=>{s+=text(x+8,y+21,label,11,true,'white','start',widths[i]-14);x+=widths[i];});
 y+=32;
 for(const row of rows){
  const {cells,height:h,index}=row;
  x=74;
  const target=row.target&&doc.pages.find(p=>String(p.number)===row.target&&p.type==='schema');
  if(target)s+=`<g data-pdf-page="${escape(target.id)}">`;
  s+=rect(x,y,1052,h,index%2?tint:'#fff');
  cells.forEach((values,i)=>{
   if(sheet.kind==='spec'&&i===0)s+=rect(x,y,widths[i],h,soft);
   s+=line(x,y,x,y+h);
   values.forEach((v,j)=>s+=text(x+8,y+17+14*j,v||'–',11.5,i===0||i===1&&sheet.kind==='spec',i===0||target&&i===cells.length-1?blue:ink,'start',widths[i]-16));
   x+=widths[i];
  });
  s+=line(x,y,x,y+h)+line(74,y+h,x,y+h);
  if(target)s+='</g>';
  y+=h;
 }
 return s+text(74,779,hints[sheet.kind],10.5,false,sub);
}
function dimension(x,y,w,label){
 let s=line(x,y,x+w,y,ink);
 for(const a of [x,x+w])s+=line(a,y-6,a,y+10,ink)+line(a-3,y+3,a+3,y-3,ink,1.3);
 return s+text(x+w/2,y-6,label,11,true,ink,'middle');
}
const cutType={hole:'Bohrung',window:'Sichtfenster',opening:'Ausschnitt'};
function doorDrawing(sheet){
 const {field,cuts,start}=sheet,{element:e,body,base,leaves,f}=field;
 const scale=[1,2,5,7.5,10,15,20,25,50,100].find(v=>e.width*MM/v<=465&&e.height*MM/v<=536);
 const k=MM/scale,w=e.width*k,h=e.height*k,x=333-w/2,y=473-h/2;
 let s=text(74,145,`Front · M 1:${scale} · Masse in mm`,12,true,blue)+text(610,145,'Tür und Bearbeitung',14,true,blue);
 s+=dimension(x,y-19,w,mm(e.width))+`<g transform="translate(${x-21} ${y+h}) rotate(-90)">${dimension(0,0,h,mm(e.height))}</g>`;
 s+=rect(x,y,w,body*k,'#f3f6f9',ink,1.1);
 if(base)s+=rect(x,y+body*k,w,base*k,ink,ink)+text(x+w/2,y+h-base*k/2+3,base,9,true,'white','middle');
 for(const l of leaves){
  const a=x+l.x*k,b=y+l.y*k,hinge=a+(l.left?0:l.w*k),opposite=a+(l.left?l.w*k:0);
  s+=rect(a,b,l.w*k,l.h*k,'white',sub);
  s+=`<path d="M${hinge} ${b} L${opposite} ${b+l.h*k/2} L${hinge} ${b+l.h*k}" fill="none" stroke="#a7b8c7" stroke-dasharray="5 4"/>`;
  for(const pos of [.12,.5,.88])s+=rect(hinge-1.4,b+l.h*k*pos-7,2.8,14,ink);
  if(l.pocket){const a=l.pocket;s+=rect(x+a.x*k,y+a.y*k,a.w*k,a.h*k,soft,sub)+text(x+(a.x+a.w/2)*k,y+(a.y+a.h/2)*k+3,'Tasche',9,false,sub,'middle',a.w*k-2);}
  const r=l.handle;s+=rect(x+r.x*k,y+r.y*k,r.w*k,r.h*k,ink);
 }
 const info=[['Flügel / Bandung',f.wings+' · '+(leaves.length===2?'beidseitig':f.hinge)+' · '+f.angle+'°'],['Verschluss',f.lock+' · '+f.insert],['Schrank',`RAL ${e.cabinetOptions.ral} · Korpus ${body} mm · Sockel ${base} mm`]];
 info.forEach(([label,value],i)=>{s+=text(610,172+i*21,label,11,true,sub)+text(750,172+i*21,value,11,false,ink,'start',376);});
 s+=rect(610,241,516,28,ink);
 ['Pos.','Bezeichnung','X','Y','B × H / Ø'].forEach((a,i)=>s+=text([619,660,894,954,1012][i],259,a,11,true,'white'));
 cuts.forEach((c,i)=>{
  const n=i+start+1,cx=x+c.x*k,cy=y+c.y*k,bad=sheet.invalid.some(b=>b.cut===c),color=bad?'#a32524':blue;
  if(!bad){
   if(c.type==='hole')s+=`<circle cx="${cx}" cy="${cy}" r="${c.width*k/2}" fill="${soft}" stroke="${blue}"/>`;
   else s+=rect(cx-c.width*k/2,cy-c.height*k/2,c.width*k,c.height*k,c.type==='window'?'#dbeaf6':'#fff',blue,1.1);
   s+=line(cx-4,cy,cx+4,cy,blue)+line(cx,cy-4,cx,cy+4,blue)+text(cx+5,cy-5,n,10,true,blue);
  }
  const top=269+i*34;s+=rect(610,top,516,34,i%2?tint:'white')+line(610,top+34,1126,top+34);
  s+=text(619,top+20,n,11,true,color)+text(660,top+14,c.label||cutType[c.type],11,true,color,'start',220)+text(660,top+27,bad?'Position prüfen':cutType[c.type],10,false,color);
  [mm(c.x),mm(c.y),c.type==='hole'?'Ø '+mm(c.width):mm(c.width)+' × '+mm(c.height)].forEach((a,j)=>s+=text([894,954,1012][j],top+20,a,11,false,ink));
 });
 if(!cuts.length)s+=text(620,298,'Keine Ausschnitte erfasst',12,false,sub);
 s+=text(610,651,'Bezugspunkt und Masse',12,true,blue)+text(610,674,'X nach rechts, Y nach unten ab Feldoberkante links.',11)+text(610,693,'Die Koordinaten bezeichnen den Mittelpunkt jeder Bearbeitung.',11);
 s+=text(610,730,sheet.invalid.length?'Positionen prüfen. Ungültige Ausschnitte sind nicht gezeichnet.':'Türkontur, Scharniere und Verschluss als Planungsdarstellung.',11,true,sheet.invalid.length?'#a32524':ink);
 s+=text(610,750,'Herstellermasse und Freiräume vor der Bearbeitung prüfen.',11,false,sub);
 return s;
}
export function sheetSvg(doc,p){
 const {sheet}=p,company=companyProfile();
 let s=rect(0,0,W,H,'white')+rect(30,28,1140,H-56,'white',ink,1.2)+rect(30,28,8,79,blue);
 s+=text(58,55,[...new Set([company.name||'SchaltBase',doc.name].filter(Boolean))].join('  /  '),12,true,sub,'start',662);
 s+=text(58,88,p.title,23,true,ink,'start',665)+line(30,107,1170,107,ink,1.1);
 s+=text(760,55,'VERTEILUNG',10,true,blue)+text(760,84,doc.distribution?.name||'–',18,true,ink,'start',275);
 s+=text(1090,55,'BLATT',10,true,blue)+text(1090,84,p.number,18,true);
 s+=sheet.kind==='door'?doorDrawing(sheet):tableDrawing(doc,sheet);
 s+=line(30,789,1170,789,ink,1)+text(50,808,'Auftrag  '+(doc.order||'–'),11,true,ink,'start',260)+text(335,808,'Schema  '+(doc.schema||'–'),11,true,ink,'start',245);
 s+=text(615,808,doc.author||'',11,false,sub,'start',280)+text(940,808,doc.date||'',11,false,sub);
 return `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif" aria-label="${escape(p.title)}">${s}</svg>`;
}
