import {contactTolerance,pageBus,railAt,embeddedBus} from './busbars.mjs';
import {drawingPageTitle} from './template-language.mjs';
import {extraTerminalSections} from './macro-config.mjs?v=20261119-7';
import {manualInterior} from './dispo-parts.mjs?v=20261119-7';
import {dimensionGeometry} from './drawing-tools.mjs?v=20261119-7';
import {tariffTextEdits,tariffMarkup} from './tariffs.mjs?v=20261119-7';
import {deviceColor,pageGroupColor} from './dispo-colors.mjs?v=20261119-7';
import {joinDinRails} from './frame-layout.mjs?v=20261119-7';
import {cabinetShell,cabinetPanels,cabinetSide} from './cabinet-render.mjs?v=20261222';
import {continuationCut,meterView} from './meter-view.mjs?v=20261119-7';
import {standardFrame} from './standard-render.mjs?v=20261222';
import {frameMarkup} from './frame-render.mjs?v=20261119-7';
import {connectionCandidates,connectionPoint,referenceText,linked,otherEnd} from './continuations.mjs?v=20261119-7';
import {templateLines,linePoints} from './line-edit.mjs?v=20261119-7';
import {functionKeys,functionData,functionPoint,functionBmk,findFunction,contactsFor,referenceLocation} from './references.mjs?v=20261119-7';
import {BUS,DRAW,pathAt} from './geometry.mjs?v=20261119-7';
import {templateMarkup,templateLabels} from './template.mjs?v=20261119-7';
import {W,H,symbols,size,ports,wirePoints} from './model.mjs?v=20261119-9';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Highlight the drawn geometry, never the template's (possibly padded) viewBox.
// Keep white masks, invisible hit targets and clipping paths visually unchanged.
const selectionStyle=`.cad-selected{color:#2463eb}.cad-selected :is(path,line,polyline,polygon,rect,circle,ellipse):not([stroke="none"]):not([stroke="transparent"]){stroke:#2463eb}.cad-selected path[fill]:not([fill="none"]):not([fill="transparent"]):not([fill="white"]):not([fill="#fff"]):not([fill="#ffffff"]){fill:#2463eb}.cad-selected [fill="currentColor"]{fill:#2463eb}.cad-selected text[fill],.cad-selected text:not([fill]){fill:#2463eb}`;
const pdfTarget=(d,id)=>d.pages.some(p=>p.id===id)?`data-pdf-page="${esc(id)}"`:"";
const text=(x,y,s,extra='')=>`<text x="${x}" y="${y}" ${extra}>${esc(s)}</text>`;
const path=d=>`<path d="${d}"/>`;
const line=(x1,y1,x2,y2)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
export function glyph(kind){switch(kind){
 case 'ls':return path('M20 0V22 M20 42V60 M20 42L9 20 M7 25L17 20 M6 30L16 25');
 case 'fils':return path('M20 0V22 M40 0V22 M20 42V60 M40 42V60 M20 42L9 20 M40 42L29 20 M7 25L17 20 M6 30L16 25 M14 30H34')+'<circle cx="18" cy="15" r="6"/>';
 case 'fuse':return path('M20 0V60')+'<rect x="13" y="15" width="14" height="30" fill="white"/>';
 case 'switch':return [20,40,60].map(x=>path(`M${x} 0V20 M${x} 40V60 M${x} 40L${x-12} 17`)).join('')+'<path d="M12 30H55" stroke-dasharray="3 3"/>';
 case 'contact':return path('M20 0V20 M20 40V60 M20 40L8 17');
 case 'coil':return path('M30 0V20 M30 40V60')+'<rect x="5" y="20" width="50" height="20" fill="white"/>';
 case 'timer':return path('M30 0V10 M30 50V60')+'<rect x="5" y="10" width="50" height="40" fill="white"/><circle cx="30" cy="30" r="14"/>'+path('M30 19V30L39 35');
 case 'meter':return [20,40,60,80].map(x=>path(`M${x} 0V15 M${x} 85V100`)).join('')+'<rect x="5" y="15" width="90" height="70" fill="white"/>'+text(50,45,'kWh','text-anchor="middle" font-size="18"')+text(50,68,'3L+N','text-anchor="middle"');
 case 'terminal':return path('M20 0V15 M20 25V40')+'<rect x="15" y="15" width="10" height="10" fill="white"/>';
 case 'junction':return '<circle cx="10" cy="10" r="3" fill="currentColor"/>';
 case 'reference':return path('M0 10H30')+'<path d="M30 5L40 10L30 15Z" fill="currentColor"/>';
 default:return '';
}}
export function cabinetDimensions(e,w,h,p){
 const cabinets=p.elements.filter(q=>q.kind==='cabinet'),first=!cabinets.some(q=>q.x<e.x-.01);
 const width=path(`M0 0V-25 M${w} 0V-25 M0 -20H${w} M-3 -17L3 -23 M${w-3} -17L${w+3} -23`)+text(w/2,-25,e.width,'text-anchor="middle" font-size="11"');
 const height=first?path(`M0 0H-30 M0 ${h}H-30 M-25 0V${h} M-28 3L-22 -3 M-28 ${h+3}L-22 ${h-3}`)+text(-31,h/2,e.height,`text-anchor="middle" font-size="11" transform="rotate(-90 -31 ${h/2})"`):'';
 return `<g class="cabinet-dimensions" stroke="#52677e" stroke-width=".75">${width}${height}</g>`;
}
// Keep the description a single, directly editable text element. Respect
// the existing footprint of descriptions on older drawings.
function descriptionMarkup(e,attributes){
 const rows=e.text.split('\n'),pitch=Math.min(20,Math.max(11,(e.height-8)/rows.length));
 const font=Math.min(13,pitch*.73+1);
 return rows.map((row,i)=>{
  const y=pitch*(i+1),heading=i===0||/^Feld [0-9]/.test(row);
  const size=heading?Math.min(pitch*.95,font+3):font;
  const fit=row.length*size*.56>e.width?` textLength="${e.width}" lengthAdjust="spacingAndGlyphs"`:'';
  const rule=i===2&&pitch>15?`<path d="M0 ${y-pitch+4}h${e.width}" stroke-width=".75" stroke="#8799ae"/>`:'';
  return rule+text(0,y,row,`font-size="${size}" fill="${heading?'#182c42':'#364354'}" font-weight="${heading||i===2?'bold':'normal'}"${fit} ${attributes}`);
 }).join('');
}
// Keep fine conductors visible at fit-to-page zoom. Limit the correction on
// very small screens, and retain the original line weights on export and zoom-in.
const schemaStroke=(page,zoom)=>page.type==='schema'&&zoom>0?Math.min(2.4,1.2/zoom):0;
export function elementMarkup(e,p,d,editor=false,groupSelect=false,selected=false,zoom=editor?1:0){if(p.type==='dispo')groupSelect=true;e=meterView(e,p);const cut=continuationCut(e);const [w,h]=size(e,p),s=symbols[e.kind];const editText=key=>editor?`data-element-text="${esc(key)}" pointer-events="all"`:'';let body='';
 if(manualInterior(e)){const m=manualInterior(e),f=W/420/p.scale,sockel=e.manualPart.plinth;body=`<rect width="${w}" height="${h}" fill="#f3f5f7"/><rect x="${m.left*f}" y="${m.top*f}" width="${(m.right-m.left)*f}" height="${(m.bottom-m.top)*f}" fill="white"/>`+(sockel?`<rect y="${h-sockel*f}" width="${w}" height="${sockel*f}" fill="#111111"/>`:'')+cabinetDimensions(e,w,h,p);}
 else if(e.kind==='cabinet'&&e.frameStyle?.startsWith('almatec-')){const fields=p.elements.filter(q=>q.kind==='cabinet').sort((a,b)=>a.x-b.x||a.y-b.y);
  body=cabinetShell(e,W/420/p.scale,fields.findIndex(q=>q.id===e.id)+1)+cabinetDimensions(e,w,h,p);}
 else if(frameMarkup(e,w,h)!==null){body=frameMarkup(e,w,h);}
 else if(e.dispoKind==='meter'&&e.meterState==='empty'){
  const size=Math.min(11,w/9),attrs=`text-anchor="middle" font-size="${size}"`;
  body=`<rect width="${w}" height="${h}" fill="none" stroke-dasharray="4 3"/>`+text(w/2,h/2,'Reserve',attrs)+text(w/2,h/2+size*1.4,'unausgebaut',attrs);
 }
 else if(e.kind==='template'&&e.template){const labels=templateLabels(e,p);for(const key of functionKeys(e))labels[key]=functionBmk(d,p,e,key);const hits=editor&&!groupSelect?templateLines(e.template).map((l,i)=>`<path class="template-line-hit" data-template-line="${esc(e.id)}:${i}" d="M ${l.a.x} ${l.a.y} L ${l.b.x} ${l.b.y}" fill="none" stroke="transparent" stroke-width="7" vector-effect="non-scaling-stroke" pointer-events="stroke"/>`).join(''):'';body=templateMarkup(e.template,w,h,labels,p.type==='schema'?tariffTextEdits(d,e):(e.textEdits||{}),editor,hits,e.textOffsets||{},e.terminalSide,d.drawingLanguage,Math.max(.75,schemaStroke(p,zoom)));}
 else if(s.ports.length)body=`<g transform="scale(${w/s.w} ${h/s.h})">${e.kind==='contact'&&functionData(e).contactType==='NC'?path('M20 0V20 M20 40V60 M20 40L8 17 M12 21H26'):e.kind==='contact'&&functionData(e).contactType==='CO'?path('M20 0V20 M20 40V60 M20 40L8 17 M35 0V20H28'):glyph(e.kind)}</g>`;
 else if(e.kind==='text'&&e.dispoDescription)body=descriptionMarkup(e,editText('field:text'));
 else if(e.kind==='text')body=e.text.split('\n').map((l,i)=>text(0,16+i*17,l,editText('field:text'))).join('');
 else if(e.kind==='dimension'&&e.measure){const m=dimensionGeometry(e,p);body=path(m.path)+text(m.x,m.y,e.text||m.text,`text-anchor="middle" font-size="10" ${m.vertical?`transform="rotate(-90 ${m.x} ${m.y})"`:''}`);}
 else if(e.kind==='dimension')body=path(`M0 10V30 M${w} 10V30 M0 20H${w} M-4 24L4 16 M${w-4} 24L${w+4} 16`)+text(w/2,12,e.text||`${Math.round(w*(p.type==='dispo'?p.scale:1)*420/W)} mm`,'text-anchor="middle"');
 else{body=`<rect width="${w}" height="${h}" fill="${e.kind==='duct'?'#f2f4f6':'white'}"/>`;if(e.kind==='cabinet')body+=`<rect x="5" y="5" width="${Math.max(1,w-10)}" height="${Math.max(1,h-10)}"/>` +cabinetDimensions(e,w,h,p);if(e.kind==='rail')body+=line(0,h/3,w,h/3)+line(0,2*h/3,w,2*h/3);if(e.kind==='module')body+=line(0,h*.3,w,h*.3);if(e.kind==='duct'){if(h>w){for(let y=6;y<h;y+=9)body+=line(0,y,w*.3,y)+line(w*.7,y,w,y);}else for(let x=6;x<w;x+=9)body+=line(x,0,x,h*.3)+line(x,h*.7,x,h);}if(e.text&&e.kind!=='cabinet')body+=text(w/2,h/2,e.text,'text-anchor="middle" font-size="10"');}
 if(e.kind==='cabinet'&&e.frameStyle?.startsWith('almatec-'))body+=cabinetPanels(e,W/420/p.scale);
 if(e.profile==='smissline'&&e.drawingLabel)body+=text(w/2,-5,e.drawingLabel,'font-size="7" fill="#364354" text-anchor="middle"');
 if(e.kind==='cabinet'&&p.type==='dispo'&&e.dispoStructure){const f=W/420/p.scale;body+=e.dispoStructure.filter(r=>r.plateType&&r.frameStyle?.startsWith('measurement:')).map(r=>`<rect x="${r.x*f}" y="${r.y*f}" width="${r.width*f}" height="${r.height*f}" fill="white" stroke="#182c42" stroke-width=".6"/>`).join('');body+=dispoDrawingRails(e).map(r=>(r.profile==='wire-basket'||r.profile==='wiring-duct'||['smissline-auxiliary','smissline-carrier'].includes(r.frameStyle)||r.profile==='smissline-stop')?`<g transform="translate(${r.x*f} ${r.y*f})" stroke="#899198" stroke-width=".45">${frameMarkup(r,r.width*f,r.height*f)}</g>`:`<g transform="translate(${r.x*f} ${r.y*f})" fill="none" stroke="#899198" stroke-width=".45"><rect width="${r.width*f}" height="${r.height*f}" fill="${r.profile==='copper'?'#d69c70':'#e2ebee'}"/><path d="M0 ${r.height*f*.2}H${r.width*f}M0 ${r.height*f*.8}H${r.width*f}" stroke="#94a6b9"/>${text(3,r.height*f/2+2,r.drawingLabel||(r.profile==='AS35'?'DIN 35':r.profile==='copper'?'Cu':'Kamm'),'font-size="6" fill="#364354" stroke="none"')}</g>`).join('');}
 if(cut!==null){const id='meter-cut-'+e.id.replace(/[^a-zA-Z0-9_-]/g,'');body=`<defs><clipPath id="${id}"><rect x="-20" y="-20" width="${w+40}" height="${cut*h/e.template.viewHeight+20}"/></clipPath></defs><g clip-path="url(#${id})">${body}</g>`;}
 if(e.dispoKind==='smissline-accessory'&&e.tag!=='Füllstück')body+=text(w/2,h/2,e.tag,`text-anchor="middle" dominant-baseline="middle" font-size="${Math.min(w*.6,8)}" transform="rotate(-90 ${w/2} ${h/2})"`);
 if(e.kind==='template'&&e.text)body+=text(w/2,h+18,e.text,'text-anchor="middle" '+editText('field:text'));
 if(e.kind==='contact'){const f=functionData(e),pins=f.terminals.split(/[\s,;–—-]+/),labels=f.contactType==='CO'?[pins[1],pins[0],pins[2]]:pins;body+=text(24,8,labels[0]||'','font-size="8"')+text(24,h-2,labels[1]||'','font-size="8"');if(f.contactType==='CO')body+=text(39,8,labels[2]||'','font-size="8"');}
 if(e.terminalStrip){const t=e.terminalStrip;body+=text(27,20,t.number,'font-size="9"')+text(20,h+14,t.label,'font-size="9" text-anchor="middle"');if(t.first)body+=text(-8,20,t.name,'text-anchor="end" font-weight="bold"');}
 const tagEdit=editText(e.template?'field:tag':'bmk:$');const tag=e.template?(e.dispoSource?'':e.tag):functionBmk(d,p,e);if(tag)body+=e.kind==='module'?text(w/2,-3,tag,`text-anchor="start" font-size="7" transform="rotate(-90 ${w/2} -3)" ${tagEdit}`):text(-8,18,tag,'text-anchor="end" font-weight="bold" '+tagEdit);if(e.value)body+=text(-8,33,e.value,'text-anchor="end" '+editText('field:value'));if(s.ports.length&&e.kind!=='reference'&&e.text)body+=text(w/2,h+18,e.text,'text-anchor="middle" '+editText('field:text'));
 if(e.kind==='reference'){const target=d.pages.find(p=>p.id===e.targetPage);body+=text(42,14,target?`${target.number}.${e.targetPath}`:'?',`fill="#1d5bb5" ${pdfTarget(d,e.targetPage)}`);}
 let connections='';
 if(e.autoConnect&&p.type==='schema'&&e.rotation===0&&!embeddedBus(e)){const bus=pageBus(p);for(const [i,pt] of ports(e,p).entries()){const phase=e.autoPhases?.[i]||e.template?.ports?.[i]?.phase,y=railAt(bus,phase,pt.x)?.y;if(y===undefined||pt.x<DRAW.left||pt.x>DRAW.right||pt.y<y-contactTolerance)continue;connections+=`<g fill="none" stroke="#182c42" stroke-width="${Math.max(1.1,schemaStroke(p,zoom))}"><path d="M${pt.x} ${y}V${pt.y}" ${phase==='N'?'stroke-dasharray="8 5"':''}/><circle cx="${pt.x}" cy="${y}" r="2.4" fill="#182c42"/>${editor?`<circle data-auto-port="${esc(e.id)}:${i}" cx="${pt.x}" cy="${y}" r="7" fill="transparent" stroke="none" pointer-events="all" style="cursor:ns-resize"/>`:""}</g>`;}}
 if(p.type==='schema'&&e.template&&!e.template.ports?.length)for(const pt of ports(e,p))connections+=`<circle cx="${pt.x}" cy="${pt.y}" r="2.4" fill="#182c42" stroke="none"/>`;
 for(const key of functionKeys(e)){const data=functionData(e,key),label=e.template?.labels?.find(l=>l.key===key),caption=data.description||(label?.letter==='P'?data.circuitName||e.circuitName:'');if(caption&&!data.descriptionTextKey){const terminals=(e.template?.labels||[]).filter(l=>l.letter==='X').sort((a,b)=>b.matrix[5]-a.matrix[5]);const terminal=terminals.find(l=>!label||Math.abs(l.anchor.x-label.anchor.x)<e.template.viewWidth*.3)||terminals[0];const x=terminal?terminal.matrix[4]*w/e.template.viewWidth:label?label.matrix[4]*w/e.template.viewWidth:w/2,y=cut!==null?cut*h/e.template.viewHeight+20:terminal?Math.min(h-32,terminal.matrix[5]*h/e.template.viewHeight+52):h+(!e.template&&e.text?32:18);body+=text(x,y,caption,'font-size="10" fill="#000" stroke="none"');}}
 if(e.template&&cut===null)for(const a of extraTerminalSections(e))body+=text(a.x*w/e.template.viewWidth,a.y*h/e.template.viewHeight,a.section+' mm²',`font-size="${a.fontSize*h/e.template.viewHeight}" fill="#000" stroke="none"`);
 const color=deviceColor(d,p,e);if(color)body=`<g class="dispo-colored" style="color:${color}" stroke="${color}">${body}</g>`;
 if(editor&&selected)body=`<g class="cad-selected">${body}</g>`;
 const source=p.type==='dispo'&&e.dispoSource&&d.pages.find(q=>q.id===e.dispoSource.page)?.elements.some(q=>q.id===e.dispoSource.element)?pdfTarget(d,e.dispoSource.page):'';
 return connections+`<g ${source} data-element="${esc(e.id)}" ${editor&&e.template&&!groupSelect?'pointer-events="none"':''} transform="translate(${e.x} ${e.y}) rotate(${e.rotation} ${w/2} ${h/2})" ${e.dashed?'stroke-dasharray="5 4"':''}>${!e.template||editor&&groupSelect?`<rect x="-4" y="-4" width="${w+8}" height="${(cut!==null?cut*h/e.template.viewHeight+24:h)+8}" fill="transparent" stroke="none"/>`:''}${body}</g>`;
}
export function svgPage(d,p,{editor=false,selected=null,selection=[],grid=true,lineMode=true,frame=true,zoom=1,brand}={}){
 const screenZoom=editor?zoom:0,stroke=schemaStroke(p,screenZoom);
 const chosenIds=new Set(editor?[selected,...selection.filter(s=>s.kind==='element'||s.kind==='wire').map(s=>s.id)]:[]);
 let body='';if(editor&&grid&&p.grid)body+='<defs><pattern id="grid" x="-5" y="-5" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r=".8" fill="#b6c5d5" stroke="none"/></pattern></defs><rect x="40" y="40" width="1120" height="750" fill="url(#grid)" stroke="none"/>';
 if(frame)body+=standardFrame(d,p,brand);
 if(frame&&p.type==='dispo')body+=cabinetSide(p,d.drawingLanguage,size);
 if(p.type==='schema'&&p.bus&&!p.elements.some(embeddedBus))for(let n=0;n<4;n++){const by=Object.values(BUS)[n];body+=`<g ${n===3?'stroke-dasharray="8 5"':''}>${line(60,by,1140,by)}</g>`+text(45,by-4,['L1','L2','L3','N'][n],'font-size="10"');}
 const wireMarkup=w=>{const pts=wirePoints(p,w);return `<g data-wire="${esc(w.id)}"><polyline points="${pts.map(pt=>pt.x+','+pt.y).join(' ')}" stroke="transparent" stroke-width="12" fill="none"/><polyline points="${pts.map(pt=>pt.x+','+pt.y).join(' ')}" fill="none" stroke="${chosenIds.has(w.id)?'#2463eb':w.stroke||'#182c42'}" stroke-width="${Math.max(w.strokeWidth||1.4,stroke)}" ${w.dashed?'stroke-dasharray="7 5"':''}/>${w.label?text(pts[0].x+5,pts[0].y-7,w.label):''}</g>`;};
 body+=p.wires.filter(w=>!w.direct).map(wireMarkup).join('');
 body+=p.elements.map(e=>elementMarkup(e,p,d,editor,!lineMode,chosenIds.has(e.id),screenZoom)).join('');
 body+=p.wires.filter(w=>w.direct).map(wireMarkup).join('');
 body+=p.elements.map(e=>referenceMarkup(d,p,e)+tariffMarkup(d,p,e)).join('');
 if(p.type==='dispo')for(const g of dispoCaptionGroups(p))body+=text((g.left+g.right)/2,g.top-10,g.name,`font-size="7" paint-order="stroke" stroke-width="2" style="stroke:var(--sheet-bg,white)" fill="${p.dispoConfig?.groupColors===false?'#182c42':pageGroupColor(d,p,g.name)||'#182c42'}" stroke="none" text-anchor="middle"`);
 if(editor)for(const w of p.wires){const pts=wirePoints(p,w);body+=`<polyline data-wire="${esc(w.id)}" points="${pts.map(pt=>pt.x+','+pt.y).join(' ')}" fill="none" stroke="transparent" stroke-width="10" vector-effect="non-scaling-stroke" pointer-events="stroke"/>`;}
 const connections=connectionCandidates(d,p),embedded=pageBus(p)?.source;
 for(const a of connections){const pt=connectionPoint(d,a),ref=referenceText(d,a),left=a.kind==='bus'&&a.side==='left',right=a.kind==='bus'&&a.side==='right'||pt.x>950,x=pt.x+(right?-5:left?3:5)-(embedded&&a.kind==='bus'&&right?20:0),y=pt.y-3;
 if(a.kind==='point')body+=line(pt.x,pt.y,pt.x+25,pt.y)+text(pt.x+28,pt.y+3,a.phase,'font-size="9"');
 if(ref)body+=text(x,y,ref,`${pdfTarget(d,linked(d,a)&&otherEnd(linked(d,a),a).page)} font-size="10" font-weight="500" fill="#1767aa" stroke="#fff" stroke-width="2" paint-order="stroke" stroke-linejoin="round" text-anchor="${right?'end':'start'}" ${editor?`data-connection="${esc(JSON.stringify(a))}" cursor="pointer"`:''}`);
 if(editor)body+=`<circle data-connection="${esc(JSON.stringify(a))}" cx="${pt.x}" cy="${pt.y}" r="${a.kind==='bus'?3:4}" fill="${ref?'#e4f3ff':'#fff4d7'}" stroke="${ref?'#1877b9':'#c58a13'}" stroke-width="1" cursor="pointer"><title>${esc(ref?'Verweis '+ref:'Offener Anschluss '+a.phase+' – Ziel wählen')}</title></circle>`;
 }
 if(editor){

 const chosen=p.wires.find(w=>w.id===selected);if(chosen){const pts=wirePoints(p,chosen);for(const [index,pt] of [[0,pts[0]],[1,pts.at(-1)]])body+=`<circle data-wire-handle="${esc(chosen.id)}:${index}" cx="${pt.x}" cy="${pt.y}" r="5" fill="white" stroke="#2463eb" stroke-width="2"/>`;}
 for(const e of p.elements){for(const pt of ports(e,p))body+=`<circle class="port" data-port="${esc(e.id)}:${pt.index}" cx="${pt.x}" cy="${pt.y}" r="4" fill="#fff" stroke="#4090da"/>`;}}
 return `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(drawingPageTitle(p,d.drawingLanguage))}" style="background:white;color:#182c42;font-family:Arial,sans-serif;font-size:12px"><g fill="none" stroke="currentColor" stroke-width="${Math.max(1.4,stroke)}" stroke-linecap="round" stroke-linejoin="round"><style>.dispo-colored path[stroke="#000000"]{stroke:currentColor;stroke-width:.75;vector-effect:non-scaling-stroke}.dispo-colored path[fill="#000000"]{fill:currentColor}.dispo-colored text{fill:#000;stroke:none}.dispo-colored text[data-dispo-group]{fill:currentColor}text{stroke:none} text:not([fill]){fill:#182c42} .template-line-hit:hover{stroke:#2463eb;stroke-opacity:.6}[data-template-text]{cursor:text}[data-template-text]:hover{fill:#2487d333;stroke:#2487d3;stroke-width:1}.port{opacity:.4}.port:hover{opacity:1;stroke-width:3}${editor?selectionStyle:''}</style>${body}</g></svg>`;
}

function referenceMarkup(d,p,e){let out='';for(const key of functionKeys(e)){const f=functionData(e,key);if(f.role==='none')continue;const anchor=functionPoint(e,p,key),x=e.template?anchor.x+15:e.x+e.width+12,y=e.template?anchor.y:e.y+e.height+12;
 if(f.role==='contact'){const owner=findFunction(d,f.owner),ref=f.referenceOverride||(owner?.data.role==='coil'?referenceLocation(owner.element,owner.page,owner.key):f.owner?'Zuordnung fehlt':'nicht zugeordnet');out+=text(x,y,`→ ${ref}`,`font-size="10" fill="#1d5bb5" ${pdfTarget(d,owner?.page.id)}`);}
 if(f.role==='coil'){const contacts=contactsFor(d,p,e,key);if(!contacts.length)continue;const mx=x+(f.mirrorX||0),my=y+(f.mirrorY||0);out+=`<g data-contact-mirror="${esc(e.id)}" fill="none" stroke="#52677e" stroke-width=".7"><rect x="${mx-4}" y="${my-12}" width="160" height="${20+contacts.length*18}" fill="white"/>${text(mx,my,'Kontaktspiegel · '+functionBmk(d,p,e,key),'font-size="9"')}`;contacts.forEach((c,i)=>{const yy=my+18*(i+1),type=c.data.contactType||'NO';out+=path(`M${mx+3} ${yy-5}h6 M${mx+18} ${yy-5}h7 M${mx+9} ${yy-5}l8 -5`);if(type==='NC')out+=path(`M${mx+14} ${yy-10}v10`);if(type==='CO')out+=path(`M${mx+18} ${yy-12}h7`);out+=text(mx+31,yy,`${type} ${c.data.terminals||''}`,'font-size="9"')+text(mx+107,yy,c.data.mirrorReferenceOverride||referenceLocation(c.element,c.page,c.key),`font-size="9" fill="#1d5bb5" ${pdfTarget(d,c.page.id)}`);});out+='</g>';}
 }return out;}

export function dispoCaptionGroups(p){const groups=[],factor=W/420/p.scale;for(const e of p.elements){if((!e.circuitName&&!e.meterFed)||!['ls','fils','coil','switch','timer'].includes(e.dispoKind))continue;let g={name:e.meterFed?'Zählerabgänge':e.circuitName,left:e.x,right:e.x+e.width*factor,top:e.y};for(let i=groups.length-1;i>=0;i--){const other=groups[i];if(other.name===g.name&&other.right>=g.left-54*factor-.01&&g.right>=other.left-54*factor-.01){g.left=Math.min(g.left,other.left);g.right=Math.max(g.right,other.right);g.top=Math.min(g.top,other.top);groups.splice(i,1);}}groups.push(g);}return groups;}

// Drawing-only rail presentation: the assembly structure remains available in 3D.
export function dispoDrawingRails(c){
 const parts=c.dispoStructure||[],slots=parts.filter(s=>s.plateType==='slots'),rails=[];
 for(const r of parts){
  if(r.kind==='duct'){rails.push({...r,drawingLabel:r.drawingLabel||'Kanal'});continue;}
  if(r.profile==='smissline-stop'){rails.push(r);continue;}
  if(r.profile==='AS35'&&['smissline-auxiliary','smissline-input','smissline-carrier'].includes(r.frameStyle)){rails.push(r);continue;}
  if(r.frameStyle==='cabinet-terminal'||r.frameStyle?.startsWith('incoming:')||r.frameStyle?.startsWith('incoming-spd:')){rails.push(r);continue;}
  if(r.profile==='AS50'){rails.push({...r,drawingLabel:'Galip'});continue;}
  if(r.kind!=='rail'||r.width<=r.height||r.frameStyle?.startsWith('incoming:'))continue;
  // Cabinet front panels show their apertures; concealed mounting rails must
  // not paint across the solid plate bridges. The full rails remain in 3D.
  if(c.frameStyle?.startsWith('almatec-')&&slots.some(s=>r.y+r.height/2>=s.y&&r.y+r.height/2<=s.y+s.height&&r.x<s.x+s.width&&r.x+r.width>s.x))continue;
  if(['copper','comb'].includes(r.profile)){rails.push(r);continue;}
  if(r.profile!=='AS35')continue;
  if(r.frameStyle?.startsWith('measurement:')){rails.push(r);continue;}
  const rows=slots.filter(s=>r.x<s.x+s.width&&r.x+r.width>s.x).flatMap(s=>(s.height>=400?[60,185,310]:[60]).map(y=>s.y+y+25));
  const center=rows.sort((a,b)=>Math.abs(a-r.y-r.height/2)-Math.abs(b-r.y-r.height/2))[0];
  if(center===undefined||Math.abs(center-r.y-r.height/2)>30){const channel=parts.find(p=>p.kind==='duct'&&Math.abs(p.x-r.x)<.01&&Math.abs(p.width-r.width)<.01&&Math.abs(p.y-r.y-70)<.01);if(channel)rails.push({...r,drawingLabel:'Klemmen'});continue;}
  rails.push({...r,y:center-r.height/2});
 }
 return joinDinRails(rails,parts);
}
